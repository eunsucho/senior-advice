// 결과 화면 「이 분야에서 하는 일」 직무 카드
// ⚠️ 예시 문구예요. 팀 분야 매핑표·직무 정의가 확정되면 바꿔 주세요.
import type { Field, Role } from './survey';

export interface Job {
  name: string;
  /** 오른쪽 위 칩: 학부 졸업 · 석사 우대 · 석사 · 박사 · 석사 후 취업 */
  degree: string;
  desc: string;
  /** 관련 과목 (catalog id) */
  courses: string[];
}

interface FieldJobs {
  /** 취업(J): 직무 P·U·K별 */
  work: Record<Role, Job>;
  /** 취업(J) 학생에게 "다른 진로로도 이어지는 길" */
  workAlt: Job;
  /** 대학원(G): 연구 진로 두 가지 */
  research: [Job, Job];
  /** 대학원(G) 학생에게 "다른 진로로도 이어지는 길" */
  researchAlt: Job;
}

export const JOBS: Record<Field, FieldJobs> = {
  A: {
    work: {
      P: { name: '데이터 분석가', degree: '학부 졸업', desc: '쌓인 데이터를 분석해 서비스의 결정을 도와요.', courses: ['bigdata', 'prob'] },
      U: { name: 'AI 서비스 개발', degree: '학부 졸업', desc: 'AI 모델을 실제 앱 기능으로 붙여요.', courses: ['ai_proj', 'genai'] },
      K: { name: 'ML 엔지니어', degree: '학부 졸업', desc: '모델을 학습시키고 빠르게 돌아가게 만들어요.', courses: ['ml', 'dnn'] },
    },
    workAlt: { name: 'AI 리서치 엔지니어', degree: '석사 우대', desc: '논문 속 모델을 직접 구현하고 개선해요.', courses: ['dnn', 'genai'] },
    research: [
      { name: '박사 과정 AI 연구자', degree: '박사', desc: '새로운 AI 모델과 학습 방법을 연구해요.', courses: ['prob', 'dnn'] },
      { name: '기업 AI 리서처', degree: '석사', desc: '서비스에 쓸 AI 모델을 연구·개발해요.', courses: ['genai', 'ml'] },
    ],
    researchAlt: { name: 'ML 엔지니어', degree: '석사 후 취업', desc: '연구된 모델을 실제 서비스로 만들어요.', courses: ['ai_proj', 'db'] },
  },
  S: {
    work: {
      P: { name: 'SRE · 성능 엔지니어', degree: '학부 졸업', desc: '서비스가 느려지는 원인을 찾고 안정성을 지켜요.', courses: ['os', 'net'] },
      U: { name: '임베디드 · 펌웨어 개발', degree: '학부 졸업', desc: '기기 안에서 도는 소프트웨어를 만들어요.', courses: ['emb', 'emb_proj'] },
      K: { name: '시스템 SW · 인프라 개발', degree: '학부 졸업', desc: '운영체제·서버처럼 바닥을 받치는 소프트웨어를 만들어요.', courses: ['os', 'dist'] },
    },
    workAlt: { name: '시스템 리서치 엔지니어', degree: '석사 우대', desc: '새로운 하드웨어·분산 구조를 실험하고 만들어요.', courses: ['parallel', 'mlsys'] },
    research: [
      { name: '박사 과정 시스템 연구자', degree: '박사', desc: '더 빠르고 튼튼한 시스템 구조를 연구해요.', courses: ['os', 'dist'] },
      { name: '기업 시스템 연구원', degree: '석사', desc: '반도체·클라우드 회사에서 다음 시스템을 연구해요.', courses: ['multicore', 'mlsys'] },
    ],
    researchAlt: { name: '시스템 SW 엔지니어', degree: '석사 후 취업', desc: '연구한 구조를 실제 서버·기기에 넣어요.', courses: ['os', 'emb'] },
  },
  W: {
    work: {
      P: { name: '서비스 PM · 기획', degree: '학부 졸업', desc: '무엇을 만들지 정하고 팀을 이끌어요.', courses: ['se', 'hci'] },
      U: { name: '프론트엔드 · 앱 개발', degree: '학부 졸업', desc: '사람들이 매일 누르는 화면을 만들어요.', courses: ['web', 'mobile'] },
      K: { name: '백엔드 · DevOps 개발', degree: '학부 졸업', desc: '사용자가 몰려도 안 죽는 서버와 배포를 만들어요.', courses: ['db', 'os'] },
    },
    workAlt: { name: 'UX 엔지니어 (HCI)', degree: '석사 우대', desc: '사람이 쓰기 편한 인터페이스를 연구하고 만들어요.', courses: ['hci', 'vis'] },
    research: [
      { name: '박사 과정 HCI 연구자', degree: '박사', desc: '사람과 컴퓨터가 만나는 방식을 연구해요.', courses: ['hci', 'vis'] },
      { name: '기업 UX 리서처', degree: '석사', desc: '사용자를 관찰해 더 나은 경험을 설계해요.', courses: ['hci', 'se'] },
    ],
    researchAlt: { name: '그래픽스 · XR 엔지니어', degree: '석사 후 취업', desc: '연구된 렌더링·인터랙션을 제품으로 만들어요.', courses: ['graphics', 'vr'] },
  },
  X: {
    work: {
      P: { name: '보안 컨설턴트 · 관제', degree: '학부 졸업', desc: '회사의 보안 상태를 점검하고 위협을 지켜봐요.', courses: ['infosec', 'netsec'] },
      U: { name: '웹 · 앱 보안 진단', degree: '학부 졸업', desc: '서비스와 앱의 취약점을 찾아 막아요.', courses: ['hacking', 'netsec'] },
      K: { name: '시스템 · SW 보안 엔지니어', degree: '학부 졸업', desc: '운영체제와 프로그램 깊은 곳의 약점을 분석해요.', courses: ['syssec', 'swanal'] },
    },
    workAlt: { name: '보안 리서처', degree: '석사 우대', desc: '새로운 공격 기법을 먼저 찾아 알려요.', courses: ['offsec', 'proganal'] },
    research: [
      { name: '박사 과정 보안 연구자', degree: '박사', desc: '아직 알려지지 않은 공격과 방어를 연구해요.', courses: ['proganal', 'syssec'] },
      { name: '기업 보안 연구원', degree: '석사', desc: 'AI·데이터를 지키는 보안 기술을 연구해요.', courses: ['aisec', 'privcomp'] },
    ],
    researchAlt: { name: '보안 엔지니어', degree: '석사 후 취업', desc: '연구한 방어 기술을 실제 서비스에 넣어요.', courses: ['syssec', 'netsec'] },
  },
};
