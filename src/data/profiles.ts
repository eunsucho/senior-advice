import type { Field, Role } from './survey';

export type TypeCode = 'JM' | 'JS' | 'GM' | 'GS';
export type Persona = 'industry' | 'grad';

export interface TypeInfo {
  code: TypeCode;
  name: string;
  axis: string;
  description: string;
  strength: string;
  activities: string;
  tip: string;
  /** 결과 화면 머리 배경 · 강조색 */
  heroBg: string;
  accent: string;
}

// SW-MBTI_검사_v5.xlsx 「유형 세부」 시트와 같은 문구
export const TYPES: Record<TypeCode, TypeInfo> = {
  JM: {
    code: 'JM', name: '메이커', axis: '취업 · 문제 정의형',
    description: '만들 거리를 스스로 찾는 유형이에요. "이런 게 있으면 좋겠다"에서 출발해 무엇을, 왜 만들지 정할 때 힘이 나요. 정해진 과제보다 자유 주제나 창업처럼 빈 판에서 시작하는 일이 잘 맞고, 졸업 후에는 현업에서 직접 정한 것을 제품으로 내놓고 싶어 해요.',
    strength: '필요한 것을 먼저 알아채는 눈 · 막연한 생각을 "만들 수 있는 문제"로 정리하는 힘',
    activities: '해커톤 · 창업 프로그램 · 자유 주제 산학협력프로젝트',
    tip: '주제를 정하는 데 공을 들이다 보면 범위를 크게 잡기 쉬워요. 가장 작은 버전부터 끝까지 만들어 보면 좋아요.',
    heroBg: '#FCE3CF', accent: '#E8721C',
  },
  JS: {
    code: 'JS', name: '해결사', axis: '취업 · 문제 해결형',
    description: '할 일이 정해지면 그걸 실제로 돌아가게 만드는 데서 힘이 나는 유형이에요. 무엇을 만들지 정하는 것보다, 주어진 요구사항을 빈틈없이 구현하고 막힌 버그를 풀고 더 빠르고 정확하게 다듬을 때 뿌듯해요. 졸업 후에는 맡은 기능을 확실하게 해내는 개발자로 인정받고 싶어 해요.',
    strength: '요구사항을 실제 동작으로 바꾸는 구현력 · 막힌 원인을 끝까지 찾아내는 집요함',
    activities: '기업 과제형 산학협력프로젝트 · 오픈소스 이슈 해결 · 기존 서비스 기능 개선',
    tip: '주제가 열려 있으면 막막하기 쉬워요. 주변에서 이미 나온 불편함 하나를 "과제"로 삼아 시작해 보면 좋아요.',
    heroBg: '#E7E1F7', accent: '#7A5CC9',
  },
  GM: {
    code: 'GM', name: '탐험가', axis: '대학원 · 문제 정의형',
    description: '연구할 질문을 스스로 찾는 유형이에요. 수업이나 논문을 보다가 "이건 왜 아직 안 됐지?" 하는 질문이 생기고, 그 질문을 연구 주제로 다듬을 때 즐거워요. 대학원에서 자기 주제로 연구하고 싶어 해요.',
    strength: '아무도 묻지 않은 질문을 찾는 호기심 · 서로 다른 분야를 잇는 시야',
    activities: '자유 주제 학부연구생 · 연구 동아리 · 학부 논문 공모',
    tip: '질문을 넓게 잡으면 끝맺기 어려워지기 쉬워요. 한 학기 안에 답할 수 있는 크기로 질문을 줄여 보면 좋아요.',
    heroBg: '#E0EEDB', accent: '#4F8A3A',
  },
  GS: {
    code: 'GS', name: '탐구자', axis: '대학원 · 문제 해결형',
    description: '주어진 연구 문제를 끝까지 풀어내는 유형이에요. 연구실에서 제시한 문제를 실험과 분석으로 차근차근 풀어 가는 과정이 잘 맞고, 남들이 지나친 디테일에서 원인을 찾아내요. 대학원에서 한 분야를 깊게 파고 싶어 해요.',
    strength: '한 문제를 오래 붙잡는 끈기 · 실험과 검증을 꼼꼼히 하는 정확함',
    activities: '과제형 학부연구생 · 논문 재현 · 연구실 인턴십',
    tip: '푸는 데 몰두하다 보면 결과를 밖에 보여 주는 걸 미루기 쉬워요. 중간 결과라도 발표나 글로 정리해 보면 좋아요.',
    heroBg: '#DCE6F3', accent: '#2F6DB5',
  },
};

export interface FieldInfo {
  code: Field;
  name: string;
  desc: string;
  activityM: string;
  activityS: string;
  /** 분야 공통 과목 이름 (catalog의 과목 id) */
  common: string[];
}

export const FIELDS: Record<Field, FieldInfo> = {
  A: { code: 'A', name: 'AI·빅데이터', desc: '보고, 듣고, 데이터를 읽어 내는 똑똑한 프로그램을 만들어요.', activityM: 'AI 서비스 아이디어 공모전', activityS: 'AI 경진대회(데이콘 · 캐글)', common: ['ai_intro', 'ml', 'dnn', 'rl', 'ai_proj', 'ai_capstone', 'ai_ethics', 'prob'] },
  S: { code: 'S', name: 'System', desc: '기계와 컴퓨터, 칩부터 서버까지 더 빠르고 튼튼하게 돌아가게 만들어요.', activityM: '메이커톤 · IoT 작품 만들기', activityS: '임베디드·하드웨어 경진대회 · 오픈소스 성능 개선', common: [] },
  W: { code: 'W', name: '웹·앱 서비스', desc: '사람들이 매일 보고 누르는 앱·웹·게임을 만들어요.', activityM: '서비스 기획·개발 공모전', activityS: '오픈소스 웹·게임 프로젝트 이슈 해결', common: [] },
  X: { code: 'X', name: '보안', desc: '해킹을 막고, 직접 뚫어 보며 약점을 찾아요.', activityM: '보안 도구 직접 만들어 보기', activityS: '해킹 대회(CTF) · 취약점 신고 포상(버그바운티)', common: ['infosec'] },
};

export const ROLES: Record<Role, { name: string; desc: string; activity: string }> = {
  P: { name: '기획', desc: '무엇을, 왜 만들지 정하는 사람이에요. (PM · 서비스 기획 · 데이터 분석)', activity: '사용자 인터뷰 · 서비스 개선 기획안 써 보기' },
  U: { name: '화면 개발', desc: '사용자가 보고 누르는 화면을 코드로 만드는 사람이에요. (프론트엔드 · 앱 개발)', activity: '자주 쓰는 앱 화면 따라 만들어 보기' },
  K: { name: '서버 개발', desc: '화면 뒤에서 서버·DB를 튼튼하게 만드는 사람이에요. (백엔드 · 인프라)', activity: '작은 서버를 직접 띄워 보기 · 데이터베이스 설계해 보기' },
};

export const SENIORS: Record<Persona, { name: string; img: string; face: string; upper: string; lean: string; stance: string; short: string }> = {
  industry: { name: '현직자 선배', img: 'img/senior-J.webp', face: 'img/senior-J-face.webp', upper: 'img/senior-J-upper.webp', lean: 'img/senior-J-lean.webp', stance: '일단 만들어 보면서\n배우는 게 제일 빨라요', short: '현직자' },
  grad: { name: '대학원생 선배', img: 'img/senior-G.webp', face: 'img/senior-G-face.webp', upper: 'img/senior-G-upper.webp', lean: 'img/senior-G-lean.webp', stance: '이론을 깊게 쌓아 두면\n나중에 덜 헤매요', short: '대학원생' },
};
