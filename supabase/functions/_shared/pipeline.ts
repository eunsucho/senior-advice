// AI 추천 단계 실행: select -> plan(두 선배) -> explain(학기별). 단계마다 결과를 저장하고, 실패는 실패로 기록한다(가짜 결과로 채우지 않는다).
// 런타임 중립 모듈이다 (AI provider·저장소·시계는 deps 로 주입).
import { ACTIVITIES, prepareStudent, type AiProvider } from './ai/index.mjs';
import { AI_DEFINITION, AI_INTERESTS } from './data/ai-data.generated.ts';
import { toAiRecord } from './adapter.ts';
import { AI_BY_ID, CATALOG, aiToSlug } from './catalog.ts';
import { enforcePath, filterCandidates, graduationContext, MAX_COURSES_PER_SEMESTER, placementRules } from './rules.ts';
import type { RunRecord, RunStore, StepRecord } from './store.ts';
import { GRADUATION_REQUIREMENTS, PERSONAS, StageError, type AiInput, type DroppedItem, type PathOut, type Persona } from './types.ts';

export const ADAPTER_VERSION = 'ai-int-4';

/** 구버전 taken의 요건 ID도 보존한다. 과목·일반 활동으로 요건 완료를 추정하지 않는다. */
function completedGraduationRequirements(input: AiInput) {
  const completed = new Set<string>([...(input.completedRequirements ?? []), ...input.taken]);
  return Object.entries(GRADUATION_REQUIREMENTS)
    .filter(([id]) => completed.has(id))
    .map(([id, name]) => ({ id, name, status: 'completed' as const, source: 'student_reported' as const }));
}

export interface Deps {
  store: RunStore;
  makeProvider(onUsage: (u: unknown) => void): AiProvider;
  now(): number;
  newId(): string;
  config: { model: string; effort: string };
}
export type StageSpec = { kind: 'select' } | { kind: 'plan'; persona: Persona } | { kind: 'explain'; term: string };
export const stageKey = (s: StageSpec) => (s.kind === 'select' ? 'select' : s.kind === 'plan' ? `plan:${s.persona}` : `explain:${s.term}`);

async function sha256Hex(text: string) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
export async function inputHash(input: AiInput) {
  const { profile, result, scenes, taken } = input;
  // 순서가 다른 동일 선호는 같은 입력. 미입력과 빈 객체는 기존 해시를 유지한다.
  const takenPreference = Object.entries(input.takenPreference ?? {}).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0);
  return sha256Hex(JSON.stringify({ v: ADAPTER_VERSION, profile, result, scenes: scenes.map((s) => s.id), taken: [...taken].sort(), taking: [...new Set(input.taking ?? [])].sort(), completedRequirements: completedGraduationRequirements(input).map((r) => r.id), ...(takenPreference.length ? { takenPreference } : {}) }));
}

/** 같은 입력(해시)의 가장 최근 실행을 다시 쓴다. fresh 면 새로 만든다. */
export async function startRun(deps: Deps, userId: string, input: AiInput, fresh = false): Promise<RunRecord> {
  const hash = await inputHash(input);
  if (!fresh) {
    const found = await deps.store.findRun(userId, hash);
    if (found) return found;
  }
  const run: RunRecord = {
    id: deps.newId(), user_id: userId, participant_code: input.participant_code ?? null, input_hash: hash, input,
    model: deps.config.model, effort: deps.config.effort, created_at: new Date(deps.now()).toISOString(),
  };
  await deps.store.createRun(run);
  return run;
}

/** 입력 -> 모델 입력. 학기 규칙으로 후보를 거르고, 규칙·졸업요건을 맥락에 넣는다. 결정적이라 단계마다 다시 계산해도 같다. */
export function prepareRun(input: AiInput) {
  let base;
  try {
    const { record } = toAiRecord(input);
    base = prepareStudent({ record, catalog: CATALOG, definition: AI_DEFINITION, interests: AI_INTERESTS, fewShot: true, planFewShot: false });
  } catch (e) {
    throw new StageError('BAD_INPUT', `입력을 AI 형식으로 바꾸지 못했습니다: ${(e as Error).message}`, 422, false);
  }
  const terms: string[] = base.semesters;
  const candidates = filterCandidates(base.candidates, terms, true);
  if (!candidates.length) throw new StageError('NO_CANDIDATES', '배치할 수 있는 후보 과목이 없습니다.', 422, false);
  const h = terms.length;
  const count = Math.min(candidates.length, Math.max(10, Math.min(24, h * 4 + 2)));
  const minimum = Math.min(count, Math.max(1, h * 2));
  const completedRequirements = completedGraduationRequirements(input);
  const context = {
    ...base.context,
    evidence: [...base.context.evidence, ...completedRequirements.map((r) => ({ id: `graduation.${r.id}`, text: `사용자 입력: ${r.name} 졸업요건 완료` }))],
    constraints: {
      ...base.context.constraints,
      placement_rules: placementRules(terms, true),
      max_courses_per_semester: MAX_COURSES_PER_SEMESTER,
      graduation: graduationContext(input.profile.entryYear, [...input.taken, ...(input.taking ?? [])]),
      graduation_basis: '다음 학기 시작 시점 기준 예상이다. 현재 수강 중 과목의 실제 이수 완료를 보장하지 않는다.',
      completed_graduation_requirements: completedRequirements,
    },
  };
  return { ...base, context, candidates, count, minimum, terms, takenAiIds: new Set<string>([...base.context.student.completed_courses, ...(base.context.student.taking_courses ?? [])]) };
}

// ───────── 단계 결과 -> 웹으로 보내는 view (웹 slug 사용) ─────────
const slugOf = (id: string) => aiToSlug(id) ?? id;
export function selectView(out: any) {
  return { courses: out.courses.map((c: any) => ({ id: slugOf(c.course_id), fit_reason: c.fit_reason, priority: c.priority })) };
}
export function planView(persona: Persona, out: { path: PathOut; dropped: DroppedItem[] }) {
  return {
    persona,
    goal: out.path.goal,
    semesters: out.path.semesters.map((s) => ({ term: s.semester, intent: s.intent, note: s.note, courses: s.course_ids.map(slugOf) })),
    dropped: out.dropped.map((d) => ({ term: d.semester, id: slugOf(d.course_id), reason: d.reason })),
  };
}
export function explainView(term: string, out: any) {
  const act = (a: any) => ({ id: a.activity_id, name: ACTIVITIES.find((x) => x.activity_id === a.activity_id)?.name ?? a.activity_id, priority: a.priority, purpose: a.purpose });
  return {
    term,
    summary: out.summary,
    difference: out.difference_summary,
    courses: out.course_reasons.map((r: any) => ({ persona: r.persona, id: slugOf(r.course_id), why_course: r.why_course, why_you: r.why_you, why_now: r.why_now })),
    activities: { industry: out.activities.industry.map(act), grad: out.activities.grad.map(act) },
  };
}
export function viewOf(stage: string, output: any) {
  if (stage === 'select') return selectView(output);
  if (stage.startsWith('plan:')) return planView(stage.slice(5) as Persona, output);
  return explainView(stage.slice(8), output);
}

// ───────── 진행 상태·재개 ─────────
export type Progress = { select: string; plan: Record<Persona, string>; explain: Record<string, string> };
const stat = (steps: StepRecord[], k: string) => steps.find((s) => s.stage === k)?.status ?? 'pending';
export function progressOf(steps: StepRecord[], terms: string[]): Progress {
  return {
    select: stat(steps, 'select'),
    plan: { industry: stat(steps, 'plan:industry'), grad: stat(steps, 'plan:grad') },
    explain: Object.fromEntries(terms.map((t) => [t, stat(steps, `explain:${t}`)])),
  };
}
/** 아직 ok 가 아닌 첫 단계 (다음에 호출할 것). 모두 끝났으면 null. 프론트도 같은 순서로 이어 간다. */
export function nextStep(steps: StepRecord[], terms: string[]): StageSpec | null {
  if (stat(steps, 'select') !== 'ok') return { kind: 'select' };
  for (const p of PERSONAS) if (stat(steps, `plan:${p}`) !== 'ok') return { kind: 'plan', persona: p };
  for (const t of terms) if (stat(steps, `explain:${t}`) !== 'ok') return { kind: 'explain', term: t };
  return null;
}

export type StageResult =
  | { ok: true; cached: boolean; step: StepRecord; view: unknown; progress: Progress }
  | { ok: false; step: StepRecord; error: { code: string; message: string; retryable: boolean; status: number }; progress: Progress };

const needOk = (steps: StepRecord[], key: string) => {
  const s = steps.find((x) => x.stage === key);
  if (!s || s.status !== 'ok') throw new StageError('PREVIOUS_STAGE_MISSING', `먼저 ${key} 단계가 끝나야 합니다.`, 409, false);
  return s.output as any;
};

export async function runStage(deps: Deps, run: RunRecord, spec: StageSpec): Promise<StageResult> {
  const key = stageKey(spec);
  const prepared = (() => {
    try { return prepareRun(run.input); } catch (e) { return e as StageError; }
  })();
  const terms: string[] = prepared instanceof Error ? [] : prepared.terms;
  const steps = await deps.store.getSteps(run.id);
  const existing = steps.find((s) => s.stage === key);
  if (existing?.status === 'ok') return { ok: true, cached: true, step: existing, view: viewOf(key, existing.output), progress: progressOf(steps, terms) };

  const started = deps.now();
  const usage: unknown[] = [];
  const base = { run_id: run.id, user_id: run.user_id, participant_code: run.participant_code, stage: key, usage, model: deps.config.model, effort: deps.config.effort };
  try {
    if (prepared instanceof Error) throw prepared;
    if (spec.kind === 'explain' && !terms.includes(spec.term)) throw new StageError('BAD_REQUEST', '계획 학기가 아닙니다.', 400, false);
    const provider = deps.makeProvider((u) => usage.push(u));
    let output: unknown;
    if (spec.kind === 'select') {
      output = await provider.selectCourses(prepared);
    } else {
      const pool = needOk(steps, 'select');
      const metadata = pool.courses.map((c: any) => AI_BY_ID[c.course_id]);
      if (spec.kind === 'plan') {
        const raw = await provider.planPath({ ...prepared, pool, metadata, persona: spec.persona });
        const fixed = enforcePath(raw, terms, prepared.takenAiIds, true);
        if (!fixed.path.semesters.some((s) => s.course_ids.length)) throw new StageError('RULES_EMPTY', '학기 규칙을 적용하니 남는 과목이 없습니다. 다시 시도해 주세요.');
        output = fixed;
      } else {
        const paths = { industry: needOk(steps, 'plan:industry').path, grad: needOk(steps, 'plan:grad').path };
        output = await provider.explainSemester({ ...prepared, pool, metadata, paths, semester: spec.term });
      }
    }
    const step = await deps.store.saveStep({ ...base, status: 'ok', output, error: null, latency_ms: deps.now() - started, updated_at: new Date(deps.now()).toISOString() });
    const all = await deps.store.getSteps(run.id);
    return { ok: true, cached: false, step, view: viewOf(key, output), progress: progressOf(all, terms) };
  } catch (e) {
    const err = e as StageError & { code?: string; status?: number };
    const error = { code: err.code ?? 'INTERNAL', message: err.message || '알 수 없는 오류', retryable: (err as StageError).retryable ?? true, status: err.status ?? 502 };
    const step = await deps.store.saveStep({ ...base, status: 'failed', output: null, error: { code: error.code, message: error.message }, latency_ms: deps.now() - started, updated_at: new Date(deps.now()).toISOString() });
    return { ok: false, step, error, progress: progressOf(await deps.store.getSteps(run.id), terms) };
  }
}
