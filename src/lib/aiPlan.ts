// AI 추천 실행기. 브라우저가 Edge Function 단계(ai-select → ai-plan×2 → ai-explain×학기)를 순서대로 부르고, 결과를 상태에 쌓는다.
//  - Supabase 가 설정된 라이브 모드에서만 쓴다. 데모 모드(LIVE=false)는 기존 규칙 엔진(SeniorLoading)을 그대로 쓴다.
//  - 모델 출력이 검증에 실패하면 해당 단계만 한 번 더 요청한다. 해결되지 않은 오류는 ai.error 에 남긴다.
//  - 단계 결과는 서버 DB 에도 있으므로 재시도하면 끝난 단계는 다시 계산하지 않는다.
import { ACTIVITY_BY_ID, COURSE_BY_ID, finishedReqs } from '../data/catalog';
import { SCENES } from '../data/survey';
import { TYPES, type Persona } from '../data/profiles';
import { buildAiSeniorPlan, dropActs, extendPath, fillPath, finishActs, finishPath, mergeAiPlan, type AiStageViews, type ExplainView, type PlanView, type SelectView } from '../logic/aiPlan';
import { applyLikes, recommendationTerms, samePlan, type Profile } from '../logic/plan';
import { isComplete } from '../logic/scoring';
import { getState, setState, type AiRunState, type AppState } from '../state/store';
import { callFunction, exportPlan, flushUserState, requireAccessToken, LIVE } from './supabase';

export const AI_ENABLED = LIVE;
const PERSONAS: Persona[] = ['industry', 'grad'];
const DEFAULT_PROFILE: Profile = { entryYear: 24, grade: 3, semester: 1 };

export function buildAiInput(s: Pick<AppState, 'profile' | 'result' | 'answers' | 'taken' | 'doneActs' | 'participantCode' | 'takenPreference'> & { taking?: string[] }) {
  const r = s.result;
  if (!r) return null;
  const t = TYPES[r.type];
  return {
    profile: s.profile ?? DEFAULT_PROFILE,
    result: { appSum: r.appSum, carSum: r.carSum, app: r.app, car: r.car, appLevel: r.appLevel, carLevel: r.carLevel, type: r.type, field: r.field, tags: r.tags, role1: r.role1, role2: r.role2, code: r.code },
    scenes: s.answers.scenes.map((id) => {
      const k = SCENES.find((x) => x.id === id);
      return k ? { id: k.aiId ?? id, text: `${k.text} (예: ${k.examples.join(', ')})` } : { id, text: id };
    }),
    taken: s.taken,
    taking: [...new Set(s.taking ?? [])].filter(id => !s.taken.includes(id)),
    takenPreference: Object.fromEntries(Object.entries(s.takenPreference ?? {}).filter(([id, value]) => s.taken.includes(id) && COURSE_BY_ID[id] && ['like', 'neutral', 'dislike'].includes(value))),
    // 비교과 추천과 같은 완료 판정. 일반 활동 경험은 제외 대상에 넣지 않는다.
    completedRequirements: [...new Set(finishedReqs(s.taken, s.doneActs).map((id) => ACTIVITY_BY_ID[id].cat === 'intern' ? 'req_intern' as const : 'req_sanhak' as const))].sort(),
    typeInfo: { name: t.name, axis: t.axis, description: t.description, strength: t.strength, activities: t.activities, tip: t.tip },
    participant_code: s.participantCode || null,
  };
}
/** 입력이 같은지 비교하는 키 (참가자 코드는 제외) */
const keyOf = (input: NonNullable<ReturnType<typeof buildAiInput>>) => JSON.stringify({ v: 4, p: input.profile, r: input.result, s: input.scenes.map((x) => x.id), t: [...input.taken].sort(), taking: [...input.taking].sort(), takenPreference: Object.entries(input.takenPreference).sort(([a], [b]) => a.localeCompare(b)), completedRequirements: input.completedRequirements });

export class AiStageError extends Error {
  constructor(public stage: string, message: string, public retryable: boolean) {
    super(message);
  }
}

function assertRun(owner: string, key: string, stage: string) {
  const s = getState();
  const input = buildAiInput(s);
  if (s.user?.id !== owner || !input || keyOf(input) !== key || s.ai?.key !== key) {
    throw new AiStageError(stage, '계정 또는 추천 입력이 변경됐어요. 다시 시도해 주세요.', true);
  }
}

async function call(fn: 'ai-select' | 'ai-plan' | 'ai-explain', stage: string, body: Record<string, unknown>, owner: string, key: string) {
  assertRun(owner, key, stage);
  await requireAccessToken().catch((e: Error) => { throw new AiStageError(stage, e.message, true); });
  assertRun(owner, key, stage);
  const t0 = performance.now();
  setStage(stage);
  let payload = body;
  for (let attempt = 0; ; attempt++) {
    assertRun(owner, key, stage);
    let res: Response;
    try {
      res = await callFunction(fn, {
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(150000),
      });
    } catch (e) {
      if ((e as Error)?.name === 'TimeoutError') throw new AiStageError(stage, `서버 응답이 2분 넘게 없어요 (${stage}). 다시 시도해 주세요.`, true);
      throw new AiStageError(stage, '서버에 연결하지 못했어요. 네트워크를 확인하고 다시 시도해 주세요.', true);
    }
    const json = await res.json().catch(() => null);
    const ms = Math.round(performance.now() - t0);
    console.info(`[ai] ${stage} ${res.status} ${ms}ms (attempt ${attempt + 1})`);
    assertRun(owner, key, stage);
    const error = json?.error;
    if (attempt === 0 && error?.code === 'AI_CONTRACT_ERROR' && error.retryable !== false) {
      // 이미 만든 실행을 같은 입력으로 찾아 이어 간다. fresh 를 다시 보내면 새 실행이 생긴다.
      if (fn === 'ai-select' && body.fresh === true) payload = { ...body, fresh: false };
      continue;
    }
    if (!res.ok || !json || error) throw new AiStageError(stage, error?.message ?? `서버 오류 (${res.status})`, error?.retryable ?? res.status >= 500);
    return { json, ms };
  }
}

const patchAi = (fn: (a: AiRunState) => Partial<AiRunState>) => setState((s) => ({ ai: s.ai ? { ...s.ai, ...fn(s.ai) } : s.ai }));
const setStage = (stage: string) => patchAi(() => ({ stage, stageAt: Date.now() }));
const views = (a: AiRunState): AiStageViews | null =>
  a.select && a.paths.industry && a.paths.grad ? { select: a.select, paths: { industry: a.paths.industry, grad: a.paths.grad }, details: a.details } : null;

const correctTerms = (terms: unknown, profile: Profile) => Array.isArray(terms) && terms.length > 0 && JSON.stringify(terms) === JSON.stringify(recommendationTerms(profile));
function assertFutureTerms(terms: unknown, profile: Profile, stage: string) {
  if (!correctTerms(terms, profile)) throw new AiStageError(stage, '추천 서버의 학기 기준이 최신 버전과 맞지 않아요. 서버 업데이트 후 추천을 다시 받아 주세요.', true);
}

function refreshPlan(first: boolean) {
  const s = getState();
  const v = s.ai && views(s.ai);
  if (!v || !s.result) return;
  for (const persona of PERSONAS) assertFutureTerms(v.paths[persona].semesters.map(x => x.term), s.profile ?? DEFAULT_PROFILE, `plan:${persona}`);
  const react = (to: string) => Object.keys(s.courseReact).filter((id) => s.courseReact[id] === to);
  const input = buildAiInput(s)!;
  const background = [...new Set([...s.taken, ...input.taking])];
  const opts = { entryYear: (s.profile ?? DEFAULT_PROFILE).entryYear, taken: background, liked: react('like'), passed: react('pass'), futurePlan: true };
  const main = s.result.car === 'J' ? 'industry' : 'grad';
  const other = main === 'industry' ? 'grad' : 'industry';
  const terms = recommendationTerms(s.profile ?? DEFAULT_PROFILE, 8);
  const ready = (p: Persona) => finishPath(extendPath(v.paths[p], terms), opts);
  const base = ready(main);
  const path = fillPath(base, { ...opts, field: s.result.field, subs: s.result.tags });
  const paths = { [main]: path, [other]: ready(other) } as Record<Persona, PlanView>;
  const built = buildAiSeniorPlan(s.result, background, { ...v, paths }, true);
  const chosen = new Set(base.semesters.flatMap((x) => x.courses));
  const planned = new Set(path.semesters.flatMap((x) => x.courses));
  for (const sem of built.semesters) {
    const more = [...(sem.otherOnly ?? [])];
    for (const i of sem.items) {
      if (i.kind !== 'course') continue;
      if (!chosen.has(i.id) && COURSE_BY_ID[i.id]?.cat !== '교양') i.fills = COURSE_BY_ID[i.id]?.cat;
      // 요건을 채우는 과목은 '대신' 들을 과목을 권하지 않는다
      if (i.alt && (i.fills || planned.has(i.alt.id))) {
        more.push(i.alt);
        delete i.alt;
      }
    }
    sem.otherOnly = more.filter((x) => !planned.has(x.id));
  }
  const kept = dropActs(built, finishedReqs(s.taken, s.doneActs), s.passedActs);
  const next = finishActs(applyLikes(kept, s.likedActs), s.result, { ...opts, doneActs: s.doneActs });
  if (first || !s.plan || s.plan.source !== 'ai') setState({ plan: next, changes: [] });
  else {
    const plan = mergeAiPlan(s.plan, next, new Set(s.changes.map((c) => c.term)));
    // 저장한 뒤에 도착한 이유 글은 저장한 플랜에도 넣는다
    const late = s.saved && samePlan(s.saved.plan, s.plan) && samePlan(s.plan, plan);
    setState({ plan, ...(late ? { saved: { ...s.saved!, plan } } : {}) });
  }
}

/** 하트를 바꾼 뒤 선배 화면에 들어올 때, 이미 만든 AI 플랜에 다시 반영한다 */
export const refreshLikes = () => refreshPlan(false);

let running: { id: string; promise: Promise<void> } | null = null;

/** 이미 이 입력의 AI 플랜이 화면에 있는지 */
export function hasAiPlan(): boolean {
  const s = getState();
  const input = buildAiInput(s);
  return !!(s.plan?.source === 'ai' && s.ai && input && s.ai.key === keyOf(input) && views(s.ai) && correctTerms(s.ai.terms, input.profile) && PERSONAS.every(p => correctTerms(s.ai!.paths[p]?.semesters.map(x => x.term), input.profile)));
}

/**
 * AI 추천을 이어서 실행한다. 두 선배 경로가 준비되면 plan 을 만들고(화면은 hasAiPlan 으로 안다), 상세 설명은 뒤에서 계속 채운다.
 * 실패하면 ai.error 에 남기고 reject 한다. 같은 계정·같은 입력이 이미 돌고 있으면 그 Promise 를 돌려주고, 입력이 바뀌었으면 새로 시작한다(앞 실행은 assertRun 에서 멈춘다).
 */
export function runAiPlan(opts: { fresh?: boolean } = {}): Promise<void> {
  const s0 = getState();
  const input = buildAiInput(s0);
  const id = `${s0.user?.id ?? ''}|${input ? keyOf(input) : ''}`;
  if (running?.id === id) return running.promise;
  const promise = (async () => {
    if (!input) throw new AiStageError('input', '검사 결과가 없어요.', false);
    const key = keyOf(input);
    const owner = s0.user?.id ?? '';
    if (opts.fresh || !s0.ai || s0.ai.key !== key || (s0.ai.terms.length > 0 && !correctTerms(s0.ai.terms, input.profile))) setState({ ai: { key, runId: null, terms: [], paths: {}, details: {}, error: null, timings: {} } });
    patchAi(() => ({ error: null }));
    const wasReady = !opts.fresh && hasAiPlan();
    const fail = (e: unknown) => {
      const err = e instanceof AiStageError ? e : new AiStageError('unknown', (e as Error).message, true);
      if (getState().user?.id === owner && getState().ai?.key === key) patchAi(() => ({ error: { stage: err.stage, message: err.message, retryable: err.retryable } }));
      throw err;
    };
    const time = (stage: string, ms: number) => patchAi((a) => ({ timings: { ...a.timings, [stage]: ms } }));
    try {
      // AI 실행 직전 인증과 입력 완전성을 확인하고, 답을 먼저 저장해 둔다.
      setStage('save');
      if (!owner || s0.user?.demo) throw new AiStageError('auth', '로그인한 뒤 추천을 받아 주세요.', true);
      if (!s0.profile || !isComplete(s0.answers)) throw new AiStageError('input', '학적 정보와 설문 응답을 모두 완료해 주세요.', false);
      await requireAccessToken().catch((e: Error) => { throw new AiStageError('auth', e.message, true); });
      // 추천에 쓸 답은 요청에 같이 보내므로 저장이 안 돼도 추천은 막지 않는다 (저장 실패는 위쪽 띠로 알리고 다시 시도한다).
      await Promise.race([flushUserState().catch(() => undefined), new Promise((ok) => window.setTimeout(ok, 5000))]);
      assertRun(owner, key, 'input');
      // 1차 후보
      if (!getState().ai!.select || !getState().ai!.runId) {
        const { json, ms } = await call('ai-select', 'select', { input, fresh: opts.fresh === true }, owner, key);
        assertFutureTerms(json.terms, input.profile, 'select');
        patchAi(() => ({ runId: json.run_id, terms: json.terms, select: json.view as SelectView }));
        time('select', ms);
      }
      // 두 선배 경로 (병렬)
      const need = PERSONAS.filter((p) => !getState().ai!.paths[p]);
      if (need.length) {
        const out = await Promise.allSettled(
          need.map(async (persona) => {
            const { json, ms } = await call('ai-plan', `plan:${persona}`, { run_id: getState().ai!.runId, persona }, owner, key);
            assertFutureTerms(json.view?.semesters?.map((x: { term: string }) => x.term), input.profile, `plan:${persona}`);
            patchAi((a) => ({ paths: { ...a.paths, [persona]: json.view as PlanView } }));
            time(`plan:${persona}`, ms);
          }),
        );
        const bad = out.find((o) => o.status === 'rejected') as PromiseRejectedResult | undefined;
        if (bad) throw bad.reason;
      }
      assertRun(owner, key, 'paths');
      refreshPlan(!wasReady);
      // 학기별 상세 설명 (2개씩 병렬). 한 학기가 실패해도 나머지는 계속하고, 마지막에 오류로 알린다.
      const terms = getState().ai!.terms;
      let next = 0;
      let firstErr: unknown = null;
      const waiting = missingDetails(getState().ai).length > 0;
      await Promise.all(
        Array.from({ length: Math.min(2, terms.length) }, async () => {
          while (next < terms.length) {
            const term = terms[next++];
            assertRun(owner, key, `explain:${term}`);
            if (getState().ai!.details[term]) continue;
            try {
              const { json, ms } = await call('ai-explain', `explain:${term}`, { run_id: getState().ai!.runId, term }, owner, key);
              patchAi((a) => ({ details: { ...a.details, [term]: json.view as ExplainView } }));
              time(`explain:${term}`, ms);
              refreshPlan(false);
            } catch (e) {
              firstErr ??= e;
            }
          }
        }),
      );
      const end = getState();
      if (waiting && end.saved && end.plan === end.saved.plan) void exportPlan();
      if (firstErr) throw firstErr;
    } catch (e) {
      fail(e);
    }
  })().finally(() => {
    if (running?.promise === promise) running = null;
  });
  running = { id, promise };
  return promise;
}

/** 상세 설명이 아직 덜 끝났는지 (개요 화면의 안내용) */
export const missingDetails = (a: AiRunState | null) => (a ? a.terms.filter((t) => !a.details[t]) : []);
