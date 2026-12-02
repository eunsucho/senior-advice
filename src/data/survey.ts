// SW-MBTI 검사 v6 문항 — 한 문장에 동의하는 정도(5점)로 묻는다.
// 원칙: ① 대가(포기할 것)를 문장에 넣는다 ② 반대 선택지를 문장 안에 같이 적는다
//       ③ 능력이 아니라 선호·경험을 묻는다 ④ 모두 아는 장면(팀플·산학협력·인턴십)만 쓴다

export type Field = 'A' | 'S' | 'W' | 'X';
export type Role = 'P' | 'U' | 'K';
export type Pole = 'M' | 'S' | 'J' | 'G';

/** 동의 5점 문항. 동의할수록 pole 쪽. 답은 0(전혀 아니다) … 2(보통) … 4(매우 그렇다). */
export interface LikertItem {
  id: string;
  /** 화면에 그대로 보이는 문장 */
  text: string;
  /** 문장에서 굵게 보일 핵심 구절 (text 안에 있는 그대로) */
  key: string;
  /** 동의할수록 가리키는 쪽 */
  pole: Pole;
}
/** 예전 이름 호환 */
export type BipolarItem = LikertItem;

export const MS_ITEMS: LikertItem[] = [
  { id: 'Q1', text: '주제를 정하는 데 오래 걸리더라도, 내가 고른 주제로 하는 팀플이 더 좋다', key: '내가 고른 주제로 하는 팀플', pole: 'M' },
  { id: 'Q2', text: '아이디어 회의는 짧게 끝내고, 빨리 코드부터 짜고 싶다', key: '빨리 코드부터 짜고 싶다', pole: 'S' },
  { id: 'Q3', text: '불편한 걸 보면 "이거 앱으로 만들면 되겠다" 하고 메모해 둔 적이 있다', key: '메모해 둔 적이 있다', pole: 'M' },
  { id: 'Q4', text: '산학협력프로젝트를 한다면, 우리가 주제를 제안하기보다 기업이 정해 준 과제를 받고 싶다', key: '기업이 정해 준 과제', pole: 'S' },
  { id: 'Q5', text: '기능을 하나 더 만드는 것보다, 이 기능이 왜 필요한지 팀과 이야기하는 게 더 재밌다', key: '왜 필요한지 팀과 이야기하는 게', pole: 'M' },
];

export const JG_ITEMS: LikertItem[] = [
  { id: 'Q7', text: '5년 뒤에는 연구원보다 개발자로 일하고 싶다', key: '개발자로 일하고 싶다', pole: 'J' },
  { id: 'Q8', text: '졸업 요건 인턴십은 기업 4주보다 교내 연구실 6개월이 더 끌린다', key: '교내 연구실 6개월', pole: 'G' },
  { id: 'Q9', text: '내 코드가 실제 사용자에게 쓰이는 게, 새 방법을 처음 찾아내는 것보다 더 설렌다', key: '실제 사용자에게 쓰이는 게', pole: 'J' },
  { id: 'Q10', text: '졸업 후 2년을 석사 과정에 쓰는 건 충분히 가치 있다', key: '석사 과정', pole: 'G' },
  { id: 'Q11', text: '관심 있는 기술이 생기면 튜토리얼보다 논문을 먼저 찾아본 적이 있다', key: '논문을 먼저 찾아본 적이 있다', pole: 'G' },
];

/**
 * 화면에 보이는 순서. 문제 접근(M·S)과 진로(J·G) 문항을 섞고, 짝으로 확인하는 문항(Q1·Q4, Q7·Q10)은 떨어뜨린다.
 * 채점은 문항 id 로 하므로 순서와 관계없다.
 */
const byId = (ids: string[]) => ids.map((id) => [...MS_ITEMS, ...JG_ITEMS].find((i) => i.id === id)!);
export const SCALE_PAGES = [byId(['Q3', 'Q8', 'Q2', 'Q9', 'Q1']), byId(['Q11', 'Q4', 'Q7', 'Q5', 'Q10'])];

/** 진로 합계가 경계(−2~+2)일 때만 끝에 붙는 문항 */
export const TIEBREAK: LikertItem = { id: 'Q11-1', text: '지금 당장 정해야 한다면, 대학원보다 취업을 고르겠다', key: '취업', pole: 'J' };

/** 일관성 검사 쌍: 같은 걸 반대 방향으로 묻는 문항 (주제를 누가 정하나 · 현업 vs 석사) */
export const CONSISTENCY_PAIRS = { app: ['Q1', 'Q4'], car: ['Q7', 'Q10'] } as const;

export interface Scene {
  id: string;
  text: string;
  field: Field;
  tag: string;
  /** 결과 분야가 웹·앱(W)이면 같이 붙는 보조 태그 */
  aux?: string;
}

/** 팀 분야 매핑표 기준 장면 12개. 분야를 섞어 둔 순서 그대로 보여 준다. */
export const SCENES: Scene[] = [
  { id: 'SC01', text: '자율주행차가 보행자를 알아보게 하기', field: 'A', tag: '비전' },
  { id: 'SC02', text: '드론·로봇을 움직이는 칩과 코드 만들기', field: 'S', tag: '임베디드·하드웨어' },
  { id: 'SC03', text: '매일 쓰는 배달·쇼핑 앱 만들기', field: 'W', tag: '서비스 개발' },
  { id: 'SC04', text: '해킹 대회 문제 풀기', field: 'X', tag: 'SW보안' },
  { id: 'SC06', text: '유튜브 영상을 자동으로 요약하기', field: 'A', tag: '언어·생성' },
  { id: 'SC07', text: '티켓팅 때 수만 명이 몰려도 서버가 버티게 하기', field: 'S', tag: '네트워크·분산', aux: '데이터·백엔드' },
  { id: 'SC08', text: '직접 해 보고 싶은 게임 만들기', field: 'W', tag: '인터랙션·그래픽스' },
  { id: 'SC09', text: '악성 앱·보이스피싱 잡아내기', field: 'X', tag: '시스템·네트워크보안' },
  { id: 'SC11', text: '쌓인 결제 기록에서 수상한 거래 패턴 찾아내기', field: 'A', tag: '데이터·추천' },
  { id: 'SC12', text: '컴퓨터가 더 빨리 켜지는 운영체제 만들기', field: 'S', tag: '시스템SW·언어' },
  { id: 'SC13', text: '데이터를 한눈에 보는 대시보드 만들기', field: 'W', tag: '인터랙션·그래픽스' },
  { id: 'SC14', text: 'AI를 속이는 사진 막기', field: 'X', tag: 'AI·데이터보안' },
];

export const MAX_SCENES = 3;

export interface RoleQuestion {
  id: 'Q12' | 'Q13';
  title: string;
  weight: number;
  /** 선택지를 보여 주는 순서 (답은 options 의 번호로 저장한다) */
  order: number[];
  options: { text: string; role: Role }[];
}

export const ROLE_QUESTIONS: RoleQuestion[] = [
  {
    id: 'Q12',
    title: '친구들과 배달앱을 만든다.\n하나만 맡는다면?',
    weight: 2,
    order: [2, 0, 1],
    options: [
      { text: '어떤 기능을 넣고 뺄지 정하기', role: 'P' },
      { text: '메뉴 화면과 버튼을 만들고 다듬기', role: 'U' },
      { text: '주문이 저장되고 가게로 전달되는 부분 만들기', role: 'K' },
    ],
  },
  {
    id: 'Q13',
    title: '더 뿌듯한 순간은?',
    weight: 1,
    order: [1, 2, 0],
    options: [
      { text: '"이 앱을 왜 써야 하는지 알겠다"는 말을 들을 때', role: 'P' },
      { text: '내가 만든 화면이 손에서 매끄럽게 움직일 때', role: 'U' },
      { text: '버튼을 누르면 데이터가 빠짐없이 저장되고 불러와질 때', role: 'K' },
    ],
  },
];

/** 진행 표시에 쓰는 전체 문항 수 (조건부 문항 제외) */
export const TOTAL_QUESTIONS = 13;
