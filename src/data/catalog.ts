// 과목·비교과 카탈로그.
// 과목(COURSES)은 백엔드가 수집한 2026 로드맵 76과목이다 (catalog.generated.json).
// 비교과(ACTIVITIES)는 아직 예시 데이터예요.
import type { Field } from './survey';
import generated from './catalog.generated.json';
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
export type ActCat = 'contest' | 'project' | 'intern' | 'industry' | 'club' | 'research';
export const ACT_CATS: { id: ActCat; name: string }[] = [
  { id: 'contest', name: '대회' },
  { id: 'project', name: '프로젝트' },
  { id: 'intern', name: '인턴십' },
  { id: 'industry', name: '산학협력' },
  { id: 'club', name: '동아리·스터디' },
  { id: 'research', name: '논문·연구' },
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

export const ACTIVITIES: Activity[] = [
  { id: 'intern_co', name: '방학 현장실습', cat: 'intern', tags: ['방학', '졸업 요건'], kind: '인턴십 · 졸업 요건', jg: 'J', when: '방학 · 4주 이상', why: '현업을 겪고 졸업 요건인 인턴십도 채울 수 있어요.', vacation: true },
  { id: 'intern_lab', name: '학부연구생', cat: 'intern', tags: ['졸업 요건'], kind: '인턴십 · 졸업 요건', jg: 'G', when: '학기 중 · 6개월', why: '논문이 만들어지는 과정을 옆에서 볼 수 있어요. 교내 연구실 6개월도 인턴십으로 인정돼요.' },
  { id: 'sanhak_free', name: '산학협력프로젝트 (자유 주제)', cat: 'industry', tags: ['팀', '졸업 요건'], kind: '산학협력 · 졸업 요건', ms: 'M', when: '4학년 · 한 학기', why: '내가 찾은 문제를 기업과 함께 풀어 볼 수 있어요.' },
  { id: 'sanhak_co', name: '산학협력프로젝트 (기업 과제)', cat: 'industry', tags: ['팀', '졸업 요건'], kind: '산학협력 · 졸업 요건', ms: 'S', when: '4학년 · 한 학기', why: '기업이 낸 요구사항을 실제로 구현해 볼 수 있어요.' },
  { id: 'hackathon', name: 'SKKU 해커톤', cat: 'contest', tags: ['정기 행사', '팀', '첫 도전'], kind: '대회 · 주말 2일 · 팀', ms: 'M', jg: 'J', when: '학기 중', why: '짧게 끝까지 만들어 보는 경험을 할 수 있어요.' },
  { id: 'sw_contest', name: '교내 SW 공모전', cat: 'contest', tags: ['정기 행사', '팀'], kind: '공모전 · 학기 중 · 팀', ms: 'M', jg: 'J', when: '학기 중', why: '주제를 내가 정해서 기간을 길게 두고 만들 수 있어요.' },
  { id: 'startup', name: '창업 동아리 데모데이', cat: 'club', tags: ['정기 행사', '팀'], kind: '창업 · 학기 · 팀', ms: 'M', jg: 'J', when: '12월', why: '만든 걸 실제 사용자에게 보여 줄 수 있어요.' },
  { id: 'toy', name: '토이 프로젝트', cat: 'project', tags: ['상시', '혼자 가능', '첫 도전'], kind: '프로젝트 · 혼자 가능', jg: 'J', when: '상시', why: '배운 걸 작은 서비스로 묶어 포트폴리오를 시작할 수 있어요.' },
  { id: 'oss_contrib', name: '오픈소스 기여', cat: 'project', tags: ['상시', '혼자 가능', '온라인'], kind: '프로젝트 · 혼자 가능', ms: 'S', jg: 'J', when: '상시', why: '현업 코드에 내 기여를 남길 수 있어요. 협업 경험을 증명하는 확실한 기록이 돼요.', url: 'https://goodfirstissue.dev' },
  { id: 'ai_comp', name: 'AI 경진대회 (데이콘·캐글)', cat: 'contest', tags: ['상시', '온라인', '혼자 가능'], kind: '대회 · 온라인', ms: 'S', field: 'A', when: '상시', why: '정해진 데이터로 모델 성능을 끝까지 올려 볼 수 있어요.', url: 'https://dacon.io' },
  { id: 'ai_intro_comp', name: 'AI 입문 대회', cat: 'contest', tags: ['팀', '첫 도전'], kind: '대회 · 학기 중 · 팀', field: 'A', when: '학기 중', why: '부담 없는 규모로 첫 팀 작업을 해 볼 수 있어요.' },
  { id: 'ctf', name: 'CTF · 버그바운티', cat: 'contest', tags: ['상시', '온라인'], kind: '대회 · 온라인', ms: 'S', field: 'X', when: '상시', why: '실제 취약점을 찾아 보며 실력을 증명할 수 있어요.', url: 'https://dreamhack.io' },
  { id: 'icpc', name: '알고리즘 대회 (ICPC)', cat: 'contest', tags: ['정기 행사', '팀'], kind: '대회 · 팀', ms: 'S', when: '하반기', why: '어려운 문제를 버티는 집중력을 기를 수 있어요.', url: 'https://icpckorea.org' },
  { id: 'research_club', name: '연구 동아리', cat: 'club', tags: ['팀', '첫 도전'], kind: '동아리 · 학기', ms: 'M', jg: 'G', when: '학기 중', why: '궁금한 질문을 연구 주제로 다듬어 볼 수 있어요.' },
  { id: 'paper_repro', name: '논문 재현 스터디', cat: 'club', tags: ['팀'], kind: '스터디 · 학기', ms: 'S', jg: 'G', when: '학기 중', why: '논문 결과를 직접 재현하며 연구 방법을 익힐 수 있어요.' },
  { id: 'paper_contest', name: '학부 논문 공모', cat: 'research', tags: ['정기 행사'], kind: '공모 · 학기', jg: 'G', when: '하반기', why: '내 연구를 글로 정리해 밖에 보여 줄 수 있어요.' },
  { id: 'maker', name: '메이커톤 · IoT 작품', cat: 'contest', tags: ['팀', '첫 도전'], kind: '대회 · 팀', ms: 'M', field: 'S', when: '학기 중', why: '센서와 보드로 작품 하나를 완성해 볼 수 있어요.' },
];

/** 졸업 요건 비교과 — 이미 들은 과목 화면에서 함께 묻고, 비교과 화면에는 안 한 것만 보여 준다 */
export const REQ_ACTS = [
  { id: 'req_intern', name: '인턴십', desc: '기업에서 4주(160시간) 이상 일하거나 교내 연구실에서 6개월 동안 연구에 참여하는 졸업 요건이에요.' },
  { id: 'req_sanhak', name: '산학협력프로젝트', desc: '지원하면 학과가 기업 과제에 배정해 주고, 한 학기 동안 팀으로 기업과 함께 결과물을 만드는 졸업 요건이에요.' },
];

export const ACTIVITY_BY_ID: Record<string, Activity> = Object.fromEntries(ACTIVITIES.map((a) => [a.id, a]));

/** 추천에서 뺄 활동: 이미 끝낸 졸업 요건만. 다른 활동은 해 봤어도 다시 추천한다 */
export const finishedReqs = (taken: string[], doneActs: string[]): string[] =>
  ACTIVITIES.filter(
    (a) =>
      a.tags.includes('졸업 요건') &&
      (doneActs.includes(a.id) || (a.cat === 'intern' && taken.includes('req_intern')) || (a.cat === 'industry' && taken.includes('req_sanhak'))),
  ).map((a) => a.id);

/** 화면에 보일 태그. 마감일이 남은 공고는 '모집 중'이 맨 앞에 온다 */
export const actTags = (a: Activity, now = new Date()): ActTag[] => (a.deadline && a.deadline >= now.toISOString().slice(0, 10) ? ['모집 중', ...a.tags] : a.tags);

/** 마감일이 있으면 마감일, 없으면 보통 하는 때 */
export const actDue = (a: Activity) => (a.deadline ? `${Number(a.deadline.slice(5, 7))}월 ${Number(a.deadline.slice(8))}일까지` : a.when);
