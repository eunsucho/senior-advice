// 비교과 AI baseline: 기준 커밋 코드 그대로 실제 OpenAI 호출. 결과는 OUT 디렉터리에 JSON으로 남긴다.
import { it } from 'vitest';
import fs from 'node:fs';
import { execSync } from 'node:child_process';
import { createProvider } from '../../supabase/functions/_shared/ai/index.mjs';
import { MemoryStore } from '../../supabase/functions/_shared/store.ts';
import { prepareRun, runStage, startRun, viewOf, type Deps } from '../../supabase/functions/_shared/pipeline.ts';
import { PERSONAS } from '../../supabase/functions/_shared/types.ts';
import { buildChatRequest, parseChatResponse, resolveProposal, type ChatBody } from '../../supabase/functions/_shared/chat-core.ts';
import { computeResult, emptyAnswers } from '../../src/logic/scoring';
import { SCENES } from '../../src/data/survey';
import { TYPES, FIELDS } from '../../src/data/profiles';
import { COURSE_BY_ID, ACTIVITY_BY_ID } from '../../src/data/catalog';
import { buildAiSeniorPlan } from '../../src/logic/aiPlan';
import { swapCandidates } from '../../src/logic/plan';
import { mentioned, seniorFacts } from '../../src/lib/seniorFacts';

const env = process.env;
const KEY = env.OPENAI_API_KEY!;
const MODEL = env.OPENAI_MODEL || 'gpt-6.1-terra';
const PLAN_EFFORT = env.PLAN_EFFORT || 'high';
const CHAT_EFFORT = env.CHAT_EFFORT || 'medium';
const OUT = env.OUT!;
const ONLY = env.ONLY ? env.ONLY.split(',') : null;
const TAKEN = ['ds', 'sysprog', 'algo', 'arch', 'intro', 'ps', 'logic', 'java', 'oss'];

const STUDENTS = [
  { id: 'S1', note: '인공지능·취업(J)·실무형', ms: [4, 0, 4, 0, 4], jg: [4, 0, 4, 0, 0], scenes: ['SC01', 'SC06'], roles: [0, 0] as [number, number] },
  { id: 'S2', note: '보안·대학원(G)·탐구형', ms: [0, 4, 0, 4, 0], jg: [0, 4, 0, 4, 4], scenes: ['SC04', 'SC09'], roles: [1, 1] as [number, number] },
  { id: 'S3', note: '웹앱·취업(J)·탐구형', ms: [0, 4, 0, 4, 0], jg: [4, 0, 4, 0, 0], scenes: ['SC03', 'SC13'], roles: [2, 2] as [number, number] },
  { id: 'S4', note: '시스템·대학원(G)·실무형', ms: [4, 0, 4, 0, 4], jg: [0, 4, 0, 4, 4], scenes: ['SC07', 'SC12'], roles: [0, 1] as [number, number] },
];

function make(st: (typeof STUDENTS)[number]) {
  const a = emptyAnswers();
  st.ms.forEach((v, i) => (a.bip[`Q${i + 1}`] = v));
  ['Q7', 'Q8', 'Q9', 'Q10', 'Q11'].forEach((q, i) => (a.bip[q] = st.jg[i]));
  a.scenes = st.scenes;
  a.roles = { Q12: st.roles[0], Q13: st.roles[1] };
  const r = computeResult(a);
  const t = TYPES[r.type];
  const input = {
    profile: { entryYear: 24, grade: 3, semester: 1 as const },
    result: { appSum: r.appSum, carSum: r.carSum, app: r.app, car: r.car, appLevel: r.appLevel, carLevel: r.carLevel, type: r.type, field: r.field, tags: r.tags, role1: r.role1, role2: r.role2, code: r.code },
    scenes: a.scenes.map((id) => ({ id, text: SCENES.find((s) => s.id === id)!.text })),
    taken: TAKEN, completedRequirements: [],
    typeInfo: { name: t.name, axis: t.axis, description: t.description, strength: t.strength, activities: t.activities, tip: t.tip },
    participant_code: `BASE-${st.id}`,
  };
  return { a, r, input };
}

// src/lib/chat.ts candidates() 와 같은 규칙 (그 파일은 브라우저 상태를 import 해서 직접 못 부른다)
function candidates(plan: any, r: any, text: string, taken: string[]) {
  const asked = new Set(mentioned(text).map((c) => c.id));
  const first = (x: any) => Number(asked.has(x.id)) * 2 + Number(COURSE_BY_ID[x.id]?.cat === '전공코어 기초필수');
  const out: Record<string, any[]> = {};
  const max = plan.semesters.flatMap((s: any) => s.items).length > 18 ? 4 : 8;
  for (const s of plan.semesters) for (const it of s.items) {
    const all = swapCandidates(r, plan, s.term, it.kind, asked).filter((x: any) => !taken.includes(x.id) && x.id !== it.alt?.id);
    out[it.key] = [...(it.alt ? [it.alt] : []), ...all.sort((a: any, b: any) => first(b) - first(a)).slice(0, max)];
  }
  return out;
}

async function chatOnce(body: ChatBody) {
  const req = buildChatRequest(body, { model: MODEL, effort: CHAT_EFFORT, budget: 3500, syllabus: { status: 'ok', hits: [] } as any });
  const t0 = Date.now();
  try {
    const res = await fetch('https://api.openai.com/v1/responses', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${KEY}` }, body: JSON.stringify(req), signal: AbortSignal.timeout(120000) });
    const json: any = await res.json();
    if (!res.ok) return { ok: false, error: `API ${res.status} ${json?.error?.code ?? ''}`, latency_ms: Date.now() - t0 };
    const out = parseChatResponse(json);
    const r = resolveProposal(body, out.proposal);
    return { ok: true, answer: out.answer, proposal: r.proposal, proposal_rejected: r.rejected, usage: json.usage, model: json.model, latency_ms: Date.now() - t0, system_prompt_chars: req.input[0].content.length };
  } catch (e) { return { ok: false, error: String((e as Error).message), latency_ms: Date.now() - t0 }; }
}

it('baseline', async () => {
  if (!KEY || !OUT) throw new Error('OPENAI_API_KEY / OUT 필요');
  fs.mkdirSync(OUT, { recursive: true });
  const sha = execSync('git rev-parse HEAD').toString().trim();
  fs.writeFileSync(`${OUT}/meta.json`, JSON.stringify({ commit: sha, model: MODEL, plan_effort: PLAN_EFFORT, chat_effort: CHAT_EFFORT, started: new Date().toISOString(), syllabus_rag: 'hits 없음으로 고정 (Supabase 미연결)' }, null, 2));
  await Promise.all(STUDENTS.filter((s) => !ONLY || ONLY.includes(s.id)).map(async (st) => {
    const { a, r, input } = make(st);
    const log = (m: string) => fs.appendFileSync(`${OUT}/progress.log`, `${new Date().toISOString()} ${st.id} ${m}\n`);
    const store = new MemoryStore();
    let n = 0;
    const deps: Deps = { store, makeProvider: (onUsage) => createProvider({ apiKey: KEY, model: MODEL, effort: PLAN_EFFORT, onUsage }), now: () => Date.now(), newId: () => `${st.id}-${++n}`, config: { model: MODEL, effort: PLAN_EFFORT } };
    const run = await startRun(deps, st.id, input as any, true);
    const terms = prepareRun(input as any).terms;
    const stages: any[] = [];
    const specs: any[] = [{ kind: 'select' }, ...PERSONAS.map((p) => ({ kind: 'plan', persona: p })), ...terms.map((t) => ({ kind: 'explain', term: t }))];
    for (const spec of specs) {
      let res: any;
      for (let attempt = 1; attempt <= 3; attempt++) {
        res = await runStage(deps, run, spec);
        log(`${JSON.stringify(spec)} try${attempt} ${res.ok ? 'ok' : 'FAIL ' + res.error.code + ' ' + res.error.message} ${res.step.latency_ms}ms`);
        stages.push({ spec, attempt, ok: res.ok, error: res.ok ? null : res.error, latency_ms: res.step.latency_ms, usage: res.step.usage });
        if (res.ok) break;
      }
      if (!res.ok) { fs.writeFileSync(`${OUT}/${st.id}.json`, JSON.stringify({ student: st, result_code: r.code, stages }, null, 2)); return; }
    }
    const steps = await store.getSteps(run.id);
    const view = (k: string) => viewOf(k, steps.find((s) => s.stage === k)!.output) as any;
    const views = { select: view('select'), paths: { industry: view('plan:industry'), grad: view('plan:grad') }, details: Object.fromEntries(terms.map((t) => [t, view(`explain:${t}`)])) };
    const plan = buildAiSeniorPlan(r, TAKEN, views as any);
    const activitiesByTerm = Object.fromEntries(terms.map((t) => [t, steps.find((s) => s.stage === `explain:${t}`)!.output.activities]));

    // 비교과 채팅 시나리오
    const firstAct = plan.semesters.flatMap((s: any) => s.items).find((i: any) => i.kind === 'activity');
    const actIds = Object.keys(ACTIVITY_BY_ID);
    const liked = [actIds.find((x) => x === 'paper_repro') ?? actIds[0]];
    const passed = [actIds.find((x) => x === 'hackathon') ?? actIds[1]];
    const scenarios = [
      { id: 'C1_no_pref', text: '이번 학기에 어떤 비교과 활동부터 시작하면 좋을까요?', prefs: { liked: [], passed: [], done: [] } },
      { id: 'C2_ref_activity', text: '이 활동은 구체적으로 어떻게 시작하면 돼요?', ref: firstAct ? { key: firstAct.key, name: firstAct.name } : undefined, prefs: { liked: [], passed: [], done: [] } },
      { id: 'C3_with_pref', text: '제가 관심 있다고 표시한 활동 위주로 남은 학기 비교과 계획을 말해 주세요.', prefs: { liked, passed, done: [] } },
      { id: 'C4_compare', text: '해커톤이랑 학부연구생 중에 저한테 뭐가 더 맞아요?', prefs: { liked: [], passed: [], done: [] } },
    ];
    const chats: any[] = [];
    for (const sc of scenarios) for (const persona of PERSONAS) {
      const factState: any = { profile: input.profile, taken: TAKEN, doneActs: sc.prefs.done, likedActs: sc.prefs.liked, passedActs: sc.prefs.passed, courseReact: {}, answers: { ...a, fieldPick: r.field } };
      const refId = sc.ref && plan.semesters.flatMap((s: any) => s.items).find((i: any) => i.key === sc.ref!.key)?.id;
      const body: ChatBody = {
        persona, participant_code: `BASE-${st.id}`,
        taken: TAKEN.map((id) => COURSE_BY_ID[id]?.name).filter(Boolean) as string[],
        term: seniorFacts(factState, plan as any, sc.text, refId),
        text: sc.text, ref: sc.ref,
        result: { code: r.code, type: TYPES[r.type].name, field: FIELDS[r.field].name, tags: r.tags, levels: { app: r.appLevel, car: r.carLevel } },
        plan: plan as any, candidates: candidates(plan, r, sc.text, TAKEN), history: [],
      };
      const out = await chatOnce(body);
      log(`chat ${sc.id} ${persona} ${out.ok ? 'ok' : 'FAIL ' + out.error} ${out.latency_ms}ms`);
      chats.push({ scenario: sc.id, persona, question: sc.text, ref: sc.ref ?? null, prefs: { liked: sc.prefs.liked.map((x) => ACTIVITY_BY_ID[x]?.name ?? x), passed: sc.prefs.passed.map((x) => ACTIVITY_BY_ID[x]?.name ?? x) }, ...out });
    }
    fs.writeFileSync(`${OUT}/${st.id}.json`, JSON.stringify({ student: st, result_code: r.code, result: input.result, terms, stages, activities_by_term: activitiesByTerm, plan, chats }, null, 2));
    log('done');
  }));
});
