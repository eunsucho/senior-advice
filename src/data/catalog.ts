// 과목·비교과 카탈로그.
// 과목(COURSES)은 백엔드가 수집한 2026 로드맵 76과목이다 (catalog.generated.json).
// 비교과(ACTIVITIES)는 Supabase 기반 실제 프로그램 사례다.
import type { Field } from './survey';
import generated from './catalog.generated.json';
import { ACTIVITY_PROGRAMS } from './activityCatalog';
import { getGraduationRequirement } from './graduation';

export type Category = '전공코어 기초필수' | '전공코어' | '전공심화' | '전공실험' | '학석공통' | '프로젝트' | '창업' | '교양';
export type Offered = 'confirmed' | 'unconfirmed' | 'not_offered';
export type Term = '1-1' | '1-2' | '2-1' | '2-2' | '3-1' | '3-2' | '4-1' | '4-2';

export interface Course {
  id: string;
  name: string;
  cat: Category;
  /** 보통 듣는 학기 */
  term: Term;
  field?: Field;
  /** 팀 분야 매핑표의 하위 태그 ('공통'이면 분야 공통) */
  subs?: string[];
  /** 매핑표의 (+이론) 과목 */
  theory?: boolean;
  /** 1만라인프로젝트 지정 과목 */
  tenK?: boolean;
  pre?: string[];
  /** J(현업)·G(연구) 어느 쪽에 더 가까운 과목인지 */
  lean?: 'J' | 'G';
  /** 추천 이유 한 문장 (무엇을 얻는지) */
  why: string;
  /** 12번 교과 가이드의 짧은 한 줄 */
  short: string;
  /** 학과 홈페이지 개설여부 (Yes/No/빈칸 -> confirmed/not_offered/unconfirmed). 추천 로직에는 아직 쓰지 않는다 */
  offered?: Offered;
  /** GLS 학수번호 (없는 과목 있음) */
  courseCode?: string;
  /** DB에 기록된 공식 학점 */
  credits?: number;
  /** 교과목 개요 (학과 홈페이지) */
  description?: string;
  /** 학부생 추천 제외 과목 표시 (석박사 과정 과목). 아직 plan.ts 에서 쓰지 않는다 */
  excludeFromRec?: boolean;
  /** 로드맵에 학년·학기가 없어 임시로 4-1 을 넣은 과목 */
  termUnknown?: boolean;
  /** 웹 전용 정보(why·short)가 없어 자동 문구를 넣은 과목 */
  webInfo?: false;
}

/** 실제 교과 데이터(백엔드 수집 76과목). `npm run build:catalog`(scripts/build-catalog.mjs)가 만든다. 직접 고치지 않는다. */
export const COURSES: Course[] = generated as unknown as Course[];

/** 좁은 칸에 쓰는 이름. 정식 이름이 너무 길어 잘리는 과목만 줄인다 */
const TILE_NAME: Record<string, string> = {
  소프트웨어개발자를위한기술작문및프리젠테이션: '기술작문및프리젠테이션',
  소프트웨어보안을위한프로그램분석및컴파일러기술: '프로그램분석및컴파일러기술',
};
export const tileName = (name: string) => TILE_NAME[name] ?? name;

export const COURSE_BY_ID: Record<string, Course> = Object.fromEntries(COURSES.map((c) => [c.id, c]));

/** 이미 들은 과목 화면에 보여 줄 분류 순서 */
export const CATEGORY_ORDER: Category[] = ['전공코어 기초필수', '전공코어', '전공심화', '전공실험', '학석공통', '프로젝트', '창업', '교양'];

/** 학번별 졸업 요건 (화면·규칙 엔진용). 값은 data/graduation.ts(Supabase graduation_summary)에서 읽는다 */
const REQ24 = getGraduationRequirement(24)!;
export interface GradReq {
  /** 따로 세는 기초필수 과목 id (24학번 이후만. 그 전 학번은 빈 배열) */
  basics: string[];
  /** 코어로 세는 과목 수: 24학번 이후는 기초필수를 뺀 자유 선택 코어, 그 전은 기초필수 4과목을 포함한 전공코어 전체 */
  coreNeed: number;
  /** coreNeed 로 셀 과목 분류 */
  coreCats: string[];
  tenKNeed: number;
  advNeed: number;
}
export function gradReqFor(entryYear: number): GradReq {
  const req = getGraduationRequirement(entryYear) ?? REQ24;
  return {
    basics: req.foundationIncluded ? COURSES.filter((c) => c.cat === '전공코어 기초필수').map((c) => c.id) : [],
    coreNeed: req.coreFreeRequired,
    coreCats: req.foundationIncluded ? ['전공코어'] : ['전공코어', '전공코어 기초필수'],
    tenKNeed: req.tenKRequired,
    advNeed: req.advancedRequired,
  };
}
/** 24학번 이후 기본값 */
export const GRAD_REQ: GradReq = gradReqFor(24);

/** 비교과 종류. 하나만 고른다 (필터 · 썸네일 기준) */
export type ActCat = 'project' | 'intern' | 'industry' | 'jobfair' | 'research';
export const ACT_CATS: { id: ActCat; name: string }[] = [
  { id: 'project', name: '학생 프로젝트·대회' },
  { id: 'industry', name: '기업 연계 프로젝트·대회' },
  { id: 'intern', name: '기업 인턴십' },
  { id: 'jobfair', name: '잡페어·취업 행사' },
  { id: 'research', name: '연구 활동' },
];
/** 비교과 태그. 한 활동에 여러 개 달 수 있다. '모집 중'은 마감일로 계산하므로 손으로 달지 않는다 */
export const ACT_TAGS = ['정기 행사', '상시', '방학', '팀', '혼자 가능', '온라인', '첫 도전', '졸업 요건'] as const;
export type ActTag = (typeof ACT_TAGS)[number] | '모집 중';

export interface Activity {
  id: string;
  name: string;
  cat: ActCat;
  tags: ActTag[];
  kind: string;
  /** 정의형(M)·해결형(S) 어느 쪽에 맞는지. 없으면 둘 다 */
  ms?: 'M' | 'S';
  /** 현업(J)·연구(G) 어느 쪽에 맞는지 */
  jg?: 'J' | 'G';
  field?: string;
  when: string;
  why: string;
  /** 학기 중이 아니라 방학에 하는 활동 */
  vacation?: boolean;
  /** 모집 공고 원문 링크 (챌린지스퀘어 등에서 크롤링). 있으면 비교과 화면에서 눌러서 연다 */
  url?: string;
  /** 모집 마감일 (YYYY-MM-DD, 크롤링 값) */
  deadline?: string;
}

const CATEGORY_MAP: Record<string, ActCat> = {
  ACT_ACADEMIC_PROJECT: 'project',
  ACT_INDUSTRY_PROJECT: 'industry',
  ACT_INTERN: 'intern',
  ACT_JOB_FAIR: 'jobfair',
  ACT_RESEARCH: 'research',
};

export const ACTIVITIES: Activity[] = ACTIVITY_PROGRAMS.map(p => {
  const tags: ActTag[] = [];

  if (['team', 'both'].includes(p.participation_mode)) {
    tags.push('팀');
  }
  if (['individual', 'both'].includes(p.participation_mode)) {
    tags.push('혼자 가능');
  }

  return {
    id: p.program_id,
    name: p.name,
    cat: CATEGORY_MAP[p.activity_type_id],
    tags,
    kind: p.description,
    when: '과거 공고 사례',
    why: p.description,
    url: p.source_url ?? undefined,
  };
});

/** 졸업 요건 비교과 — 이미 들은 과목 화면에서 함께 묻고, 비교과 화면에는 안 한 것만 보여 준다 */
export const REQ_ACTS = [
  { id: 'req_intern', name: '인턴십', desc: '기업에서 4주(160시간) 이상 일하거나 교내 연구실에서 6개월 동안 연구에 참여하는 졸업 요건이에요.' },
  { id: 'req_sanhak', name: '산학협력프로젝트', desc: '지원하면 학과가 기업 과제에 배정해 주고, 한 학기 동안 팀으로 기업과 함께 결과물을 만드는 졸업 요건이에요.' },
] as const;

export type ActivityRequirementId = (typeof REQ_ACTS)[number]['id'];
export const ACTIVITY_BY_ID: Record<string, Activity> = Object.fromEntries(ACTIVITIES.map((a) => [a.id, a]));

// 기존 버전에서는 졸업 요건으로 표시한 활동 ID를 완료 기록으로 저장했다.
const LEGACY_REQUIREMENT_ACTIVITIES: Record<ActivityRequirementId, readonly string[]> = {
  req_intern: ['intern_co', 'intern_lab'],
  req_sanhak: ['sanhak_free', 'sanhak_co'],
};

const requirementOf = (a?: Activity): ActivityRequirementId | undefined =>
  a?.tags.includes('졸업 요건') ? (a.cat === 'intern' ? 'req_intern' : a.cat === 'industry' ? 'req_sanhak' : undefined) : undefined;

/** 사용자가 직접 끝냈다고 표시한 졸업 요건을 현재·이전 입력에서 읽는다. */
export function completedActivityRequirements(taken: string[], doneActs: string[]): ActivityRequirementId[] {
  return REQ_ACTS.map((a) => a.id).filter((id) =>
    taken.includes(id) || doneActs.some((act) =>
      LEGACY_REQUIREMENT_ACTIVITIES[id].includes(act) || requirementOf(ACTIVITY_BY_ID[act]) === id,
    ),
  );
}

/** 완료된 졸업 요건에 연결된 카탈로그 활동만 추천에서 제외한다. */
export function finishedReqs(taken: string[], doneActs: string[]): string[] {
  const completed = completedActivityRequirements(taken, doneActs);
  return ACTIVITIES.filter((a) => {
    const requirement = requirementOf(a);
    return requirement !== undefined && completed.includes(requirement);
  }).map((a) => a.id);
}

/** 화면에 보일 태그. 마감일이 남은 공고는 '모집 중'이 맨 앞에 온다 */
export const actTags = (a: Activity, now = new Date()): ActTag[] => (a.deadline && a.deadline >= now.toISOString().slice(0, 10) ? ['모집 중', ...a.tags] : a.tags);

/** 마감일이 있으면 마감일, 없으면 보통 하는 때 */
export const actDue = (a: Activity) => (a.deadline ? `${Number(a.deadline.slice(5, 7))}월 ${Number(a.deadline.slice(8))}일까지` : a.when);
