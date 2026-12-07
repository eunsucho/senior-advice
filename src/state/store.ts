// 앱 전체 상태. 브라우저(localStorage)에 저장하고, Supabase가 연결돼 있으면 계정에도 저장한다.
import { useMemo, useSyncExternalStore } from 'react';
import type { Persona } from '../data/profiles';
import { takenAll } from '../logic/taking';
import { SCENES, type Field } from '../data/survey';
import type { PlanItem, Profile, Ref, SeniorPlan } from '../logic/plan';
import type { ExplainView, PlanView, SelectView } from '../logic/aiPlan';
import { emptyAnswers, type Answers, type Result } from '../logic/scoring';

export interface Proposal {
  id: string;
  term: string;
  fromKey: string;
  from: Ref;
  to: Ref;
}
export interface Change extends Proposal {
  at: string;
  /** 되돌리기용 원래 항목 */
  fromItem: PlanItem;
}
export interface ChatMsg {
  id: string;
  role: 'user' | 'senior' | 'system';
  text: string;
  ref?: { key: string; name: string };
  proposal?: Proposal;
  proposalState?: 'open' | 'applied' | 'dismissed';
  changeId?: string;
}

/** AI 추천 진행 상태 (새로고침해도 이어서 하도록 저장한다. 단계 결과의 원본은 서버 DB) */
export interface AiRunState {
  /** 입력이 같은지 비교하는 키. 달라지면 새로 시작한다 */
  key: string;
  runId: string | null;
  terms: string[];
  select?: SelectView;
  paths: Partial<Record<Persona, PlanView>>;
  details: Record<string, ExplainView>;
  error: { stage: string; message: string; retryable: boolean } | null;
  /** 단계별 걸린 시간(ms, 브라우저에서 잰 값) — 리허설용 */
  timings: Record<string, number>;
  /** 지금 기다리는 단계와 시작 시각(ms) — 기다리는 화면 안내용 */
  stage?: string;
  stageAt?: number;
}

export type CourseReaction = 'like' | 'pass';
/** 이수 과목 학습 선호. 추천 결과에 대한 CourseReaction과 별개. */
export type TakenReaction = 'like' | 'neutral' | 'dislike';
export type TakenPreference = Record<string, TakenReaction>;

export interface AppState {
  profile: Profile | null;
  /** 이수를 끝낸 과목 (COURSES id). 끝낸 졸업 요건(req_*)도 아직 여기에 함께 둔다 */
  taken: string[];
  /** 구버전 저장 상태에 없어도 동작하며, 미입력은 빈 객체로 취급한다. */
  takenPreference?: TakenPreference;
  /** 지금 듣고 있는 과목 (COURSES id). 계산할 때는 takenAll 로 taken 과 합쳐 쓴다 (src/logic/taking.ts) */
  taking: string[];
  answers: Answers;
  result: Result | null;
  plan: SeniorPlan | null;
  changes: Change[];
  chats: Record<Persona, ChatMsg[]>;
  saved: { at: string; persona: Persona; plan: SeniorPlan; changes: number } | null;
  checks: Record<string, boolean>;
  user: { id: string; email?: string; name?: string; demo?: boolean } | null;
  loginAsked: boolean;
  /** UT 참가자 코드 (선택 입력, 예: P01). 채팅·추천 로그에 같이 남긴다 */
  participantCode: string;
  ai: AiRunState | null;
  /** A/B 테스트: 추천 과목에 남긴 반응 (마음에 들어요 · 넘기기 · 담기) */
  courseReact: Record<string, CourseReaction>;
  /** 이미 해 본 비교과 (ACTIVITIES id). 추천에서는 끝낸 졸업 요건만 뺀다 (catalog 의 finishedReqs) */
  doneActs: string[];
  /** 하트를 누른 비교과 (ACTIVITIES id). 학기 플랜에 먼저 넣는다 */
  likedActs: string[];
  /** 별로라고 넘긴 비교과 */
  passedActs: string[];
  /** 되짚어 보기에서 '기억나요'를 고른 개념 ('os:가상 메모리') */
  concepts: Record<string, boolean>;
  /** 마지막으로 새 학기 점검을 끝냈거나 닫은 학기 ('2027-1') */
  checkin: string;
  /** 이미 본 첫 안내 ('roadmap' 로드맵, 'deck' 비교과) */
  guided: string[];
}

// 같은 주소(github.io)를 쓰는 이전 버전과 저장한 답이 섞이지 않게 이름을 따로 둔다
const KEY = 'seonbae:v1';

export const initialState = (): AppState => ({
  profile: null,
  taken: [],
  takenPreference: {},
  taking: [],
  answers: emptyAnswers(),
  result: null,
  plan: null,
  changes: [],
  chats: { industry: [], grad: [] },
  saved: null,
  checks: {},
  user: null,
  loginAsked: false,
  participantCode: '',
  ai: null,
  courseReact: {},
  doneActs: [],
  likedActs: [],
  passedActs: [],
  concepts: {},
  checkin: '',
  guided: [],
});

const LEGACY_FIELD: Record<string, string> = { E: 'S', C: 'X' };

/** 예전 분야 코드(E·C)로 저장된 상태를 새 코드(S·X)로 바꾼다. 분야 값(field·fieldPick)과 결과 코드(JM-EK 등)만 건드린다. */
export function migrateLegacyFields<T>(v: T): T {
  if (Array.isArray(v)) return v.map(migrateLegacyFields) as unknown as T;
  if (v && typeof v === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
      if ((k === 'field' || k === 'fieldPick') && typeof x === 'string' && x in LEGACY_FIELD) out[k] = LEGACY_FIELD[x];
      else if (k === 'code' && typeof x === 'string') out[k] = x.replace(/^([JG][MS]-)([EC])([PUK])$/, (_m, a, f, r) => a + LEGACY_FIELD[f] + r);
      else out[k] = migrateLegacyFields(x);
    }
    return out as T;
  }
  return v;
}

function load(): AppState {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return { ...initialState(), ...migrateLegacyFields(JSON.parse(raw)) };
  } catch {
    /* 저장소를 못 쓰면 새로 시작 */
  }
  return initialState();
}

let state: AppState = load();
const listeners = new Set<() => void>();
const persistHooks = new Set<(s: AppState) => void>();

export function getState() {
  return state;
}

export function setState(patch: Partial<AppState> | ((s: AppState) => Partial<AppState>)) {
  const p = typeof patch === 'function' ? patch(state) : patch;
  state = { ...state, ...p };
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* 사생활 보호 모드 등 */
  }
  listeners.forEach((l) => l());
  persistHooks.forEach((h) => h(state));
}

export function onPersist(h: (s: AppState) => void) {
  persistHooks.add(h);
  return () => persistHooks.delete(h);
}

export function useApp<T>(sel: (s: AppState) => T): T {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => sel(state),
  );
}

/** 이수 완료 + 수강 중. 계산하는 화면에서 쓴다 (새 배열을 매번 만들지 않게 두 목록이 바뀔 때만 다시 만든다) */
export function useTakenAll(): string[] {
  const taken = useApp((s) => s.taken);
  const taking = useApp((s) => s.taking);
  return useMemo(() => takenAll({ taken, taking }), [taken, taking]);
}

// ── 자주 쓰는 갱신 ──
export const setBip = (id: string, v: number) => setState((s) => ({ answers: { ...s.answers, bip: { ...s.answers.bip, [id]: v } } }));
export const setScenes = (scenes: string[]) => setState((s) => ({ answers: { ...s.answers, scenes } }));
/** 관심 분야(첫 번째)와 부관심 분야(두 번째). 빠진 분야에서 고른 장면은 지운다 */
export const setFields = (fields: Field[]) =>
  setState((s) => ({ answers: { ...s.answers, fields, fieldPick: fields[0], scenes: s.answers.scenes.filter((id) => fields.includes(SCENES.find((x) => x.id === id)!.field)) } }));
/** 비교과 반응: 좋아요 · 별로 · 지우기 */
export const reactAct = (id: string, to: 'like' | 'pass' | null) =>
  setState((s) => ({
    likedActs: [...s.likedActs.filter((x) => x !== id), ...(to === 'like' ? [id] : [])],
    passedActs: [...s.passedActs.filter((x) => x !== id), ...(to === 'pass' ? [id] : [])],
  }));
/** 첫 안내를 봤다고 남긴다 */
export const markGuided = (id: string) => setState((s) => ({ guided: [...new Set([...s.guided, id])] }));
export const setRole = (id: 'Q12' | 'Q13', i: number) => setState((s) => ({ answers: { ...s.answers, roles: { ...s.answers.roles, [id]: i } } }));

export function resetSurvey() {
  setState({ answers: emptyAnswers(), result: null, plan: null, ai: null, changes: [], chats: { industry: [], grad: [] }, loginAsked: false });
}

export function resetAll() {
  const user = state.user;
  const participantCode = state.participantCode;
  state = initialState();
  setState({ user, participantCode });
}

/** 화면에서 부르는 이름: 가입 이름 → 이메일 앞부분 → '회원' */
export const displayName = (u: AppState['user']) => u?.name?.trim() || u?.email?.split('@')[0] || '회원';

export const uid = () => Math.random().toString(36).slice(2, 10);

/** 추천 과목 반응 남기기. 같은 반응을 다시 누르면 지운다 */
export const toggleReact = (id: string, r: CourseReaction) =>
  setState((s) => {
    const next = { ...s.courseReact };
    if (next[id] === r) delete next[id];
    else next[id] = r;
    return { courseReact: next };
  });
export const setReact = (id: string, r: CourseReaction) => setState((s) => ({ courseReact: { ...s.courseReact, [id]: r } }));
