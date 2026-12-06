// Edge 쪽 공용 타입 (웹·Deno 어느 쪽도 의존하지 않는 순수 모듈).
export type Persona = 'industry' | 'grad';
export const PERSONAS: Persona[] = ['industry', 'grad'];
export const TERMS = ['1-1', '1-2', '2-1', '2-2', '3-1', '3-2', '4-1', '4-2'] as const;
export const termIndex = (t: string) => (TERMS as readonly string[]).indexOf(t);

export interface WebProfile {
  entryYear: number;
  grade: number;
  semester: 1 | 2;
}
export interface WebResult {
  appSum: number;
  carSum: number;
  app: 'M' | 'S';
  car: 'J' | 'G';
  appLevel: 1 | 2 | 3;
  carLevel: 1 | 2 | 3;
  type: 'JM' | 'JS' | 'GM' | 'GS';
  field: 'A' | 'S' | 'W' | 'X';
  tags: string[];
  role1: 'P' | 'U' | 'K';
  role2: 'P' | 'U' | 'K' | null;
  code: string;
}
export interface WebScene {
  id: string;
  text: string;
}
export interface WebTypeInfo {
  name: string;
  axis: string;
  description: string;
  strength: string;
  activities: string;
  tip: string;
}
/** 완료 상태를 전달하는 졸업요건 ID */
export const GRADUATION_REQUIREMENTS = { req_intern: '인턴십', req_sanhak: '산학협력프로젝트' } as const;
export type GraduationRequirementId = keyof typeof GRADUATION_REQUIREMENTS;

/** 이수 교과에 대한 실제 학습 선호. 미입력은 해당 slug 키 없음. */
export type TakenReaction = 'like' | 'neutral' | 'dislike';
export type TakenPreference = Record<string, TakenReaction>;

/** 브라우저가 Edge 에 보내는 추천 입력 */
export interface AiInput {
  profile: WebProfile;
  result: WebResult;
  scenes: WebScene[];
  taken: string[];
  /** 이수 여부와 별개의 선호. 구버전 입력에는 없을 수 있다. */
  takenPreference?: TakenPreference;
  /** 현재 수강 중인 과목. taken과 달리 아직 이수 완료로 단정하지 않는다. */
  taking?: string[];
  /** 사용자가 완료했다고 입력한 졸업요건. 이전 클라이언트·저장 실행에는 없을 수 있다. */
  completedRequirements?: GraduationRequirementId[];
  typeInfo: WebTypeInfo;
  participant_code?: string | null;
}

export class StageError extends Error {
  constructor(
    public code: string,
    message: string,
    public status = 502,
    public retryable = true,
  ) {
    super(message);
  }
}

export interface AiCourse {
  course_id: string;
  course_name: string;
  [k: string]: unknown;
}
export interface WebCourse {
  id: string;
  name: string;
  cat: string;
  term: string;
  field: string | null;
  subs: string[];
  theory: boolean;
  tenK: boolean;
  pre: string[];
  lean: string | null;
  offered: 'confirmed' | 'unconfirmed' | 'not_offered';
  courseCode: string | null;
  excludeFromRec: boolean;
  termUnknown: boolean;
}
export interface PathSemester {
  semester: string;
  intent: string;
  course_ids: string[];
  note: string;
}
export interface PathOut {
  goal: string;
  semesters: PathSemester[];
}
export interface DroppedItem {
  semester: string;
  course_id: string;
  reason: 'taken' | 'excluded' | 'too_early' | 'not_confirmed_now' | 'over_cap' | 'unknown_course';
}
