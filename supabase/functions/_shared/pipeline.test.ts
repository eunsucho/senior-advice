import { describe, expect, it } from 'vitest';
import { createProvider } from './ai/index.mjs';
import { makeFakeFetch, type FakeOpts } from './fake-openai.ts';
import { handleStage, parseInput } from './handler.ts';
import { nextStep, prepareRun, runStage, startRun, type Deps } from './pipeline.ts';
import { MemoryStore } from './store.ts';
import { BY_SLUG, slugToAi } from './catalog.ts';
import { PERSONAS, type Persona } from './types.ts';
import { sampleInput } from './testkit.ts';

let n = 0;
function setup(opts: FakeOpts = {}, store = new MemoryStore()) {
  const fetchImpl = makeFakeFetch(opts);
  const deps: Deps = {
    store,
    makeProvider: (onUsage) => createProvider({ apiKey: 'test-key-not-real', model: 'gpt-6.1-terra', effort: 'medium', fetchImpl, onUsage }),
    now: () => Date.now(),
    newId: () => `run-${++n}`,
    config: { model: 'gpt-6.1-terra', effort: 'medium' },
  };
  return { deps, fetchImpl, store };
}
async function runAll(deps: Deps, input = sampleInput()) {
  const run = await startRun(deps, 'u1', input);
  const terms = prepareRun(input).terms;
  const results = [await runStage(deps, run, { kind: 'select' })];
  for (const p of PERSONAS) results.push(await runStage(deps, run, { kind: 'plan', persona: p }));
  for (const t of terms) results.push(await runStage(deps, run, { kind: 'explain', term: t }));
  return { run, terms, results };
}
const meta = (input: any, id: string) => input.course_metadata.find((c: any) => c.course_id === id);

describe('정상 흐름 (가짜 OpenAI, 지원 님 검증 코드 그대로)', () => {
  it('교과 선별 이유·개요 근거가 두 선배와 해당 학기의 비교과 생성 요청까지 보존된다', async () => {
    const { deps, store, fetchImpl } = setup({ mutate: {
      select: (out) => ({ ...out, courses: out.courses.map((c: any) => ({ ...c, fit_reason: `${c.course_id}: 학생 선택과 연결한 교과 추천 이유` })) }),
      explain: (out, input) => ({ ...out, activities: { ...out.activities, industry: out.activities.industry.map((a: any) => ({ ...a, purpose: `${input.selected_course_metadata[0]?.course_name ?? '관심 분야'}에서 배운 개념을 활동에서 적용합니다.` })) } }),
    } });
    const { run, results } = await runAll(deps);
    expect(results.every((r) => r.ok)).toBe(true);
    const pool = (await store.getSteps(run.id)).find((s) => s.stage === 'select')!.output as any;
    const plans = fetchImpl.calls.filter((c) => c.stage === 'plan');
    expect(plans).toHaveLength(2);
    for (const request of plans) expect(request.input.pool).toEqual(pool);
    for (const { input } of fetchImpl.calls.filter((c) => c.stage === 'explain')) {
      const ids = [...new Set(PERSONAS.flatMap((p) => input.neighborhood[p].current.course_ids))];
      expect(input.stage1_reasons).toEqual(pool.courses.filter((c: any) => ids.includes(c.course_id)));
      expect(input.selected_course_metadata.map((c: any) => c.course_id).sort()).toEqual([...ids].sort());
    }
    for (const result of results.slice(3)) {
      if (!result.ok) throw new Error('학기 설명 실패');
      const output = result.step.output as any;
      expect((result.view as any).activities.industry[0].purpose).toBe(output.activities.industry[0].purpose);
    }
  });
  it('완료 요건이 저장 입력에서 두 선배 계획·학기 설명의 실제 요청까지 전달된다', async () => {
    const { deps, store, fetchImpl } = setup();
    const input = parseInput({ ...sampleInput(), completedRequirements: ['req_sanhak', 'req_intern'] });
    const { run, results } = await runAll(deps, input);
    expect(results.every((r) => r.ok)).toBe(true);
    expect((await store.getRun(run.id))!.input.completedRequirements).toEqual(['req_intern', 'req_sanhak']);
    for (const { input: request } of fetchImpl.calls) {
      expect(request.student_context.constraints.completed_graduation_requirements).toEqual([
        { id: 'req_intern', name: '인턴십', status: 'completed', source: 'student_reported' },
        { id: 'req_sanhak', name: '산학협력프로젝트', status: 'completed', source: 'student_reported' },
      ]);
      expect(request.student_context.evidence).toEqual(expect.arrayContaining([
        { id: 'graduation.req_intern', text: '사용자 입력: 인턴십 졸업요건 완료' },
        { id: 'graduation.req_sanhak', text: '사용자 입력: 산학협력프로젝트 졸업요건 완료' },
      ]));
    }
  });
  it('이전 taken의 요건 ID도 읽지만 과목·일반 활동으로 완료를 추정하지 않는다', () => {
    expect(prepareRun(sampleInput({ taken: ['ds', 'req_intern', 'req_sanhak'] })).context.constraints.completed_graduation_requirements).toEqual([
      expect.objectContaining({ id: 'req_intern', status: 'completed' }),
      expect.objectContaining({ id: 'req_sanhak', status: 'completed' }),
    ]);
    expect(prepareRun(sampleInput({ taken: ['ds', 'hackathon', 'intern_lab'] })).context.constraints.completed_graduation_requirements).toEqual([]);
  });
  it('select → plan×2 → 다음 학기부터 explain×3 가 모두 ok 이고 view 는 웹 slug 를 쓴다', async () => {
    const { deps, store, fetchImpl } = setup();
    const { run, terms, results } = await runAll(deps);
    expect(results.every((r) => r.ok)).toBe(true);
    expect(terms).toEqual(['3-2', '4-1', '4-2']);
    expect(fetchImpl.calls.map((c) => c.stage)).toEqual(['select', 'plan', 'plan', 'explain', 'explain', 'explain']);
    const sel = (results[0] as any).view;
    for (const c of sel.courses) expect(BY_SLUG[c.id]).toBeTruthy();
    const plan = (results[1] as any).view;
    for (const s of plan.semesters) for (const id of s.courses) expect(BY_SLUG[id]).toBeTruthy();
    expect((await store.getSteps(run.id)).map((s) => s.stage).sort()).toEqual(['explain:3-2', 'explain:4-1', 'explain:4-2', 'plan:grad', 'plan:industry', 'select']);
    // 요청에 우리 규칙·졸업요건·개설 정보가 실제로 실렸는지
    const selReq = fetchImpl.calls[0];
    expect(selReq.request.model).toBe('gpt-6.1-terra');
    expect(selReq.request.reasoning.effort).toBe('medium');
    expect(selReq.input.student_context.constraints.placement_rules.length).toBeGreaterThan(3);
    expect(selReq.input.student_context.constraints.graduation.source).toBe('supabase');
    expect(selReq.input.candidates.every((c: any) => c.offered_terms && Array.isArray(c.prerequisites))).toBe(true);
    // 이수 과목·석박사 전용은 후보에 없다
    const ids = selReq.input.candidates.map((c: any) => c.course_id);
    expect(ids).not.toContain(slugToAi('ds'));
    for (const c of Object.values(BY_SLUG).filter((x) => x.excludeFromRec)) expect(ids).not.toContain(slugToAi(c.id));
    // 프롬프트가 번들 문자열에서 읽혔다 (readFile 없음)
    expect(selReq.request.input[0].content.length).toBeGreaterThan(200);
  });
  it('이미 ok 인 단계는 모델을 다시 부르지 않는다 (재호출 시 cached)', async () => {
    const { deps, fetchImpl } = setup();
    const { run } = await runAll(deps);
    const before = fetchImpl.calls.length;
    const again = await runStage(deps, run, { kind: 'select' });
    expect(again.ok && again.cached).toBe(true);
    expect(fetchImpl.calls.length).toBe(before);
  });
});

describe('계약 위반은 실패로 기록하고 가짜 결과로 채우지 않는다', () => {
  async function selectWith(mutate: (out: any, input: any) => any) {
    const { deps, store } = setup({ mutate: { select: mutate } });
    const run = await startRun(deps, 'u1', sampleInput());
    const r = await runStage(deps, run, { kind: 'select' });
    const steps = await store.getSteps(run.id);
    return { r, steps };
  }
  const expectFailed = ({ r, steps }: any) => {
    expect(r.ok).toBe(false);
    expect(r.error.code).toBe('AI_CONTRACT_ERROR');
    expect(steps).toHaveLength(1);
    expect(steps[0]).toMatchObject({ status: 'failed', output: null });
  };
  it('후보 밖 ID', async () => expectFailed(await selectWith((o) => ({ courses: [...o.courses.slice(1), { ...o.courses[0], course_id: 'SWE9999' }] }))));
  it('이수 과목을 고르면', async () =>
    expectFailed(await selectWith((o) => ({ courses: [...o.courses.slice(1), { ...o.courses[0], course_id: slugToAi('ds') }] }))));
  it('중복', async () => expectFailed(await selectWith((o) => ({ courses: [...o.courses.slice(1), o.courses[1]] }))));
  it('개수 초과', async () =>
    expectFailed(await selectWith((o, input) => ({ courses: input.candidates.slice(0, input.candidate_count.maximum + 1).map((c: any, i: number) => ({ ...o.courses[0], course_id: c.course_id, description_evidence: (o.courses[i] ?? o.courses[0]).description_evidence })) }))));
  it('근거 인용이 개요 원문과 다르면', async () =>
    expectFailed(await selectWith((o) => ({ courses: o.courses.map((c: any) => ({ ...c, description_evidence: ['개요에 없는 문장입니다 확인'] })) }))));

  async function planWith(mutate: (out: any, input: any) => any) {
    const { deps, store } = setup({ mutate: { plan: mutate } });
    const run = await startRun(deps, 'u1', sampleInput());
    await runStage(deps, run, { kind: 'select' });
    const r = await runStage(deps, run, { kind: 'plan', persona: 'industry' });
    return { r, store, run };
  }
  it('잘못된 학기', async () => {
    const { r } = await planWith((o) => ({ ...o, semesters: o.semesters.map((s: any) => ({ ...s, semester: '1-1' })) }));
    expect(r.ok).toBe(false);
    expect((r as any).error.code).toBe('AI_CONTRACT_ERROR');
  });
  it('후보(풀) 밖 과목·같은 경로 중복', async () => {
    expect((await planWith((o) => ({ ...o, semesters: o.semesters.map((s: any, i: number) => (i ? s : { ...s, course_ids: ['SWE9999'] })) }))).r.ok).toBe(false);
    expect((await planWith((o) => ({ ...o, semesters: o.semesters.map((s: any) => ({ ...s, course_ids: [o.semesters[0].course_ids[0]] })) }))).r.ok).toBe(false);
  });
  it('한 학기 5개 이상', async () => {
    const { r } = await planWith((o, input) => ({ ...o, semesters: o.semesters.map((s: any, i: number) => (i ? s : { ...s, course_ids: input.pool.courses.slice(0, 5).map((c: any) => c.course_id) })) }));
    expect(r.ok).toBe(false);
  });
  it('네트워크 오류·API 오류·미완료 응답도 실패 단계로 남는다', async () => {
    for (const [status, code] of [['throw', 'AI_NETWORK_ERROR'], [429, 'AI_API_ERROR'], ['incomplete', 'AI_CONTRACT_ERROR']] as const) {
      const { deps, store } = setup({ status: { select: status } });
      const run = await startRun(deps, 'u1', sampleInput());
      const r = await runStage(deps, run, { kind: 'select' });
      expect(r.ok).toBe(false);
      expect((r as any).error.code).toBe(code);
      expect((await store.getSteps(run.id))[0].status).toBe('failed');
    }
  });
});

describe('우리 학기 규칙 강제 (모델이 어겨도 코드가 걸러 낸다)', () => {
  /** 풀에 미개설·늦은 권장 학기 과목이 들어가도록 select 를 조작하고, plan 에서 일부러 규칙을 어긴다 */
  async function rulesRun(planMutate?: (o: any, input: any) => any) {
    let notConf = '', notConf2 = '', late = '', late2 = '', early: string[] = [];
    const { deps, store } = setup({
      mutate: {
        select: (_o, input) => {
          const cs = input.candidates as any[];
          const ncs = cs.filter((c) => c.offered_terms.status !== 'confirmed' && c.offered_terms.recommended_term && c.offered_terms.recommended_term <= '3-1');
          notConf = ncs[0].course_id;
          notConf2 = ncs[1].course_id;
          const lates = cs.filter((c) => c.offered_terms.recommended_term === '4-2' && c.offered_terms.status === 'confirmed');
          late = lates[0].course_id;
          late2 = lates[1].course_id;
          early = cs.filter((c) => c.offered_terms.status === 'confirmed' && c.offered_terms.recommended_term && c.offered_terms.recommended_term <= '3-1').map((c) => c.course_id);
          const pick = [notConf, notConf2, late, late2, ...early.slice(0, 6)];
          return { courses: pick.map((id) => { const c = cs.find((x) => x.course_id === id); const flat = (c.description ?? '').replace(/\s+/g, ''); return { course_id: id, fit_reason: `${c.course_name} 이유가 충분합니다`, priority: 'core', description_evidence: flat.length >= 8 ? [flat.slice(0, 14)] : [] }; }) };
        },
        plan: (o, input) =>
          planMutate
            ? planMutate(o, input)
            : { ...o, semesters: o.semesters.map((s: any, i: number) => ({ ...s, course_ids: i === 0 ? [notConf, late, early[0], early[1]] : i === 1 ? [notConf2, early[2]] : i === 2 ? [late2] : [] })) },
      },
    });
    const run = await startRun(deps, 'u1', sampleInput({ grade: 2, semester: 2 }));
    await runStage(deps, run, { kind: 'select' });
    const r = await runStage(deps, run, { kind: 'plan', persona: 'industry' });
    return { r: r as any, notConf, notConf2, late, early, store, run };
  }
  it('미래 개설을 현재 자료로 단정하지 않고 권장 학기보다 이른 배치를 제거한다', async () => {
    const { r, notConf, notConf2, early } = await rulesRun();
    expect(r.ok).toBe(true);
    const sems = r.step.output.path.semesters;
    expect(sems[0].course_ids).toEqual([notConf, early[0], early[1]]); // 현재 자료의 미개설은 미래 추천을 막지 않음
    expect(sems[1].course_ids).toEqual([notConf2, early[2]]); // 규칙3: 다음 학기는 미개설 허용
    expect(sems[2].course_ids).toEqual([]); // late 는 4-2 권장 → 4-1 에는 불가
    const reasons = r.step.output.dropped.map((d: any) => `${d.semester}:${d.reason}`);
    expect(reasons).not.toContain('3-1:not_confirmed_now');
    expect(reasons).toContain('3-1:too_early');
    expect(reasons).toContain('4-1:too_early');
    expect(r.view.dropped.length).toBe(r.step.output.dropped.length);
    expect(BY_SLUG[r.view.dropped[0].id]).toBeTruthy();
  });
  it('규칙을 적용하니 하나도 안 남으면 실패로 기록한다(빈 계획을 성공으로 내지 않는다)', async () => {
    const { r, store, run } = await rulesRun((o) => o);
    // 기본 fake 출력(풀 앞쪽)이 규칙을 통과하지 못하도록 모두 미개설·이른 배치로 만든다
    expect(r.ok === true || r.error.code === 'RULES_EMPTY').toBe(true);
    const bad = await rulesRun((o, input) => ({ ...o, semesters: o.semesters.map((s: any, i: number) => ({ ...s, course_ids: i === 0 ? [input.pool.courses.find((c: any) => meta(input, c.course_id).offered_terms.recommended_term === '4-2').course_id] : [] })) }));
    expect(bad.r.ok).toBe(false);
    expect(bad.r.error.code).toBe('RULES_EMPTY');
    expect((await bad.store.getSteps(bad.run.id)).find((s) => s.stage === 'plan:industry')).toMatchObject({ status: 'failed', output: null });
    void store; void run;
  });
  it('explain 은 보정된 경로만 설명한다 (expectedPairs 일치)', async () => {
    const { deps, store } = setup();
    const { run, terms } = await runAll(deps);
    const steps = await store.getSteps(run.id);
    const ind = (steps.find((s) => s.stage === 'plan:industry')!.output as any).path;
    const ex = steps.find((s) => s.stage === `explain:${terms[0]}`)!.output as any;
    const ids = ex.course_reasons.filter((r: any) => r.persona === 'industry').map((r: any) => r.course_id).sort();
    expect(ids).toEqual([...ind.semesters[0].course_ids].sort());
  });
});

describe('단계 저장·재개', () => {
  it('완료 상태가 다르면 새 실행이며 요건 순서·중복은 캐시에 영향을 주지 않는다', async () => {
    const { deps } = setup();
    const input = sampleInput();
    const original = await startRun(deps, 'u1', input);
    expect((await startRun(deps, 'u1', { ...input, completedRequirements: [] })).id).toBe(original.id);
    const internship = await startRun(deps, 'u1', { ...input, completedRequirements: ['req_intern'] });
    expect(internship.id).not.toBe(original.id);
    const both = await startRun(deps, 'u1', { ...input, completedRequirements: ['req_sanhak', 'req_intern'] });
    expect(both.id).not.toBe(internship.id);
    expect((await startRun(deps, 'u1', { ...input, completedRequirements: ['req_intern', 'req_sanhak', 'req_intern'] })).id).toBe(both.id);
  });
  it('실패한 단계만 다시 하고 앞 단계는 재호출하지 않는다 (attempt 증가)', async () => {
    const store = new MemoryStore();
    const bad = setup({ status: { plan: 'throw' } }, store);
    const input = sampleInput();
    const run = await startRun(bad.deps, 'u1', input);
    const terms = prepareRun(input).terms;
    expect((await runStage(bad.deps, run, { kind: 'select' })).ok).toBe(true);
    expect((await runStage(bad.deps, run, { kind: 'plan', persona: 'industry' })).ok).toBe(false);
    expect(nextStep(await store.getSteps(run.id), terms)).toEqual({ kind: 'plan', persona: 'industry' });

    const good = setup({}, store); // 같은 저장소, 정상 provider
    const run2 = await startRun(good.deps, 'u1', input);
    expect(run2.id).toBe(run.id); // 같은 입력이면 같은 실행을 이어 간다
    expect((await runStage(good.deps, run2, { kind: 'select' })).ok).toBe(true);
    expect(good.fetchImpl.calls).toHaveLength(0); // select 는 저장된 결과 사용
    expect((await runStage(good.deps, run2, { kind: 'plan', persona: 'industry' })).ok).toBe(true);
    expect((await store.getSteps(run.id)).find((s) => s.stage === 'plan:industry')!.attempt).toBe(2);
    expect(nextStep(await store.getSteps(run.id), terms)).toEqual({ kind: 'plan', persona: 'grad' });
  });
  it('모든 단계가 끝나면 nextStep 은 null', async () => {
    const { deps, store } = setup();
    const { run, terms } = await runAll(deps);
    expect(nextStep(await store.getSteps(run.id), terms)).toBeNull();
  });
  it('이전 단계 없이 다음 단계를 부르면 실패로 막는다', async () => {
    const { deps } = setup();
    const run = await startRun(deps, 'u1', sampleInput());
    const r = await runStage(deps, run, { kind: 'plan', persona: 'grad' });
    expect(r.ok).toBe(false);
    expect((r as any).error.code).toBe('PREVIOUS_STAGE_MISSING');
  });
  it('입력이 바뀌면 새 실행, fresh 면 같은 입력도 새 실행', async () => {
    const { deps } = setup();
    const a = await startRun(deps, 'u1', sampleInput());
    expect((await startRun(deps, 'u1', sampleInput({ taken: ['ds'] }))).id).not.toBe(a.id);
    expect((await startRun(deps, 'u1', sampleInput(), true)).id).not.toBe(a.id);
    expect((await startRun(deps, 'u2', sampleInput())).id).not.toBe(a.id);
  });
});

describe('handler (HTTP 경계)', () => {
  it('졸업요건 입력은 선택적이며 허용된 ID만 받고 중복을 제거한다', () => {
    expect(parseInput(sampleInput()).completedRequirements).toEqual([]);
    expect(parseInput({ ...sampleInput(), completedRequirements: ['req_intern', 'req_intern'] }).completedRequirements).toEqual(['req_intern']);
    for (const completedRequirements of [null, {}, 'req_intern', ['hackathon'], ['__proto__'], [1], ['req_intern', 'req_sanhak', 'req_intern']]) {
      expect(() => parseInput({ ...sampleInput(), completedRequirements })).toThrow('completedRequirements');
    }
  });
  const body = (extra = {}) => ({ input: sampleInput(), ...extra });
  it('select → plan → explain 요청과 상태 조회, 참가자 코드가 run·step 에 남는다', async () => {
    const { deps, store } = setup();
    const s = await handleStage(deps, 'u1', 'select', body());
    expect(s.status).toBe(200);
    const runId = (s.json as any).run_id;
    const st = await handleStage(deps, 'u1', 'select', body({ action: 'status' }));
    expect((st.json as any).next).toEqual({ kind: 'plan', persona: 'industry' });
    for (const persona of ['industry', 'grad'] as Persona[]) expect((await handleStage(deps, 'u1', 'plan', { run_id: runId, persona })).status).toBe(200);
    const e = await handleStage(deps, 'u1', 'explain', { run_id: runId, term: '3-2' });
    expect(e.status).toBe(200);
    expect((e.json as any).view.term).toBe('3-2');
    expect((e.json as any).view.activities.industry.length).toBe(1);
    expect((await store.getRun(runId))!.participant_code).toBe('P01');
    expect((await store.getSteps(runId)).every((x) => x.participant_code === 'P01' && x.latency_ms >= 0)).toBe(true);
  });
  it('다른 사용자의 run 은 읽을 수 없다', async () => {
    const { deps } = setup();
    const runId = ((await handleStage(deps, 'u1', 'select', body())).json as any).run_id;
    const r = await handleStage(deps, 'u2', 'plan', { run_id: runId, persona: 'grad' });
    expect(r.status).toBe(404);
  });
  it('실패 응답은 오류 코드·재시도 가능 여부를 담는다', async () => {
    const { deps } = setup({ status: { select: 429 } });
    const r = await handleStage(deps, 'u1', 'select', body());
    expect(r.status).toBe(502);
    expect((r.json as any).error).toMatchObject({ code: 'AI_API_ERROR', retryable: true });
  });
  it('잘못된 입력은 400, 계획 학기가 아닌 term 도 거절', async () => {
    const { deps } = setup();
    expect((await handleStage(deps, 'u1', 'select', { input: { profile: {} } })).status).toBe(400);
    const runId = ((await handleStage(deps, 'u1', 'select', body())).json as any).run_id;
    expect((await handleStage(deps, 'u1', 'explain', { run_id: runId, term: '1-1' })).status).toBe(400);
    expect(() => parseInput({ ...body().input, scenes: [] })).toThrow();
  });
});
