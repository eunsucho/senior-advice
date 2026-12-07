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

/** Q6 관심 키워드 하나 */
export interface Scene {
  /** 저장된 답과 서버(adapter.ts SCENE_TO_AI)가 쓰는 번호. 뜻을 바꾸거나 다시 쓰지 않는다 */
  id: string;
  /** 화면에 보이는 키워드 */
  text: string;
  field: Field;
  /** 과목 매핑표의 하위 태그 (catalog 의 subs) */
  tag: string;
  /** 결과 화면의 한 줄 설명 */
  guide: string;
  examples: [string, string];
  /** 서버가 아직 모르는 번호일 때 AI 추천에 대신 보내는 번호 */
  aiId?: string;
}

/** 화면에 보이는 순서대로. UX·화면 설계는 매핑표에 따로 없어서 HCI·정보시각화가 든 '인터랙션·그래픽스'를 쓴다 */
export const SCENES: Scene[] = [
  { id: 'SC03', text: '앱·웹', field: 'W', tag: '서비스 개발', guide: '필요한 서비스를 정하고 직접 출시해요', examples: ['매일 쓰는 배달·쇼핑 앱 만들기', '동아리 모집 사이트 만들기'] },
  { id: 'SC08', text: '게임·그래픽', field: 'W', tag: '인터랙션·그래픽스', guide: '움직이고 반응하는 화면을 만들어요', examples: ['직접 해 보고 싶은 게임 만들기', '가상현실 속 공간 만들기'] },
  { id: 'SC13', text: 'UX·화면 설계', field: 'W', tag: '인터랙션·그래픽스', guide: '누구나 쉽게 쓰는 화면을 설계해요', examples: ['처음 쓰는 사람도 헤매지 않는 화면 만들기', '데이터를 한눈에 보는 대시보드 만들기'] },
  { id: 'SC15', text: '데이터베이스', field: 'W', tag: '데이터·백엔드', guide: '주문이나 글을 저장하고 꺼내 줘요', examples: ['주문 수백만 건에서 내 주문 바로 찾기', '수강신청이 몰려도 남은 자리 정확히 세기'], aiId: 'SC03' },
  { id: 'SC01', text: '이미지 인식', field: 'A', tag: '비전', guide: '사진 속 사람과 사물을 알아보게 해요', examples: ['자율주행차가 보행자를 알아보게 하기', '엑스레이 사진에서 이상한 곳 찾기'] },
  { id: 'SC06', text: '챗봇·생성 AI', field: 'A', tag: '언어·생성', guide: '글을 이해하고 글과 그림을 만들어요', examples: ['유튜브 영상을 자동으로 요약하기', '학사 규정을 물어보면 답하는 챗봇 만들기'] },
  { id: 'SC11', text: '데이터 분석·추천', field: 'A', tag: '데이터·추천', guide: '쌓인 기록으로 다음 행동을 예측해요', examples: ['내 취향에 맞는 노래 추천하기', '쌓인 결제 기록에서 수상한 거래 찾기'] },
  { id: 'SC07', text: '서버·네트워크', field: 'S', tag: '네트워크·분산', guide: '많은 사람이 몰려도 안 끊기게 해요', examples: ['티켓팅에 수만 명이 몰려도 버티는 서버 만들기', '영상 통화가 끊기지 않게 하기'] },
  { id: 'SC12', text: '운영체제·컴파일러', field: 'S', tag: '시스템SW·언어', guide: '모든 프로그램이 돌아갈 바탕을 만들어요', examples: ['컴퓨터가 더 빨리 켜지는 운영체제 만들기', '내가 쓴 코드를 컴퓨터가 알아듣게 바꾸기'] },
  { id: 'SC02', text: '임베디드·반도체', field: 'S', tag: '임베디드·하드웨어', guide: '로봇과 가전을 움직이고 칩을 설계해요', examples: ['드론과 로봇을 움직이는 코드 만들기', '계산을 빠르게 하는 칩 설계하기'] },
  { id: 'SC04', text: '해킹·취약점', field: 'X', tag: 'SW보안', guide: '코드 속 약점을 먼저 찾아 고쳐요', examples: ['해킹 대회 문제 풀기', '앱의 약점을 먼저 찾아 고치기'] },
  { id: 'SC09', text: '악성코드·침입 방어', field: 'X', tag: '시스템·네트워크보안', guide: '기기와 통신망으로 오는 공격을 막아요', examples: ['악성 앱과 보이스피싱 잡아내기', '서버에 몰래 들어온 사람 찾기'] },
  { id: 'SC14', text: 'AI·개인정보 보호', field: 'X', tag: 'AI·데이터보안', guide: 'AI를 속이거나 정보를 빼 가는 걸 막아요', examples: ['AI를 속이는 사진 막기', '개인정보를 가린 채로 데이터 분석하기'] },
];

export const KEYWORD_GROUPS: { name: string; field: Field }[] = [
  { name: '서비스', field: 'W' },
  { name: 'AI·데이터', field: 'A' },
  { name: '시스템·기기', field: 'S' },
  { name: '보안', field: 'X' },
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
