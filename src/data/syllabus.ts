// 강의계획서를 정해진 틀로 정리한 데이터 (상세 화면용). 열 이름과 DB 설계는 docs/강의계획서_DB.md 를 따른다.
// 지금은 견본 2과목(운영체제, 데이터베이스개론)만 손으로 옮겼다. 원문에 없는 값은 지어내지 않고 비워 둔다.
// 성적 반영 비율과 과제는 다루지 않는다.

export interface Syllabus {
  /** catalog 과목 id */
  courseId: string;
  /** 학수번호-분반 */
  section?: string;
  term: string;
  professor: string;
  language?: string;
  credits?: number;
  /** 수업 방식 한 줄 */
  format: string;
  schedule?: string;
  room?: string;
  textbook?: string;
  /** 무엇을 배우는지 한두 문장 */
  summary?: string;
  goals?: string[];
  /** 한 학기 흐름. n = 그 주제에 쓰는 주 또는 수업 횟수, from = 시작하는 주 */
  unit: '주' | '번';
  parts: { title: string; from?: number; topics: { name: string; n: number }[] }[];
  /** 계획서에 적힌 선수 지식 */
  prereqText: string[];
  source: string;
}

export const SYLLABI: Record<string, Syllabus> = {
  os: {
    courseId: 'os',
    section: 'SWE3004-41',
    term: '2026-2',
    professor: '신동군',
    language: '영어',
    credits: 3,
    format: '매주 온라인 1시간 30분 + 강의실 1시간 30분',
    schedule: '목 13:30–14:45',
    room: '화학관 첨단강의실 (330110)',
    textbook: 'Operating Systems: Three Easy Pieces (Arpaci-Dusseau)',
    summary: '운영체제의 기본 개념과 구조를 배운 다음 프로세스와 스레드, 가상 메모리, 동시성, 파일 시스템, 입출력을 차례로 다뤄요.',
    goals: ['운영체제의 개념, 구조, 기능을 이해한다', '프로세스, 프로세서, 메모리, 파일, 입출력, 보안 관리를 이해한다', '운영체제를 이루는 요소를 설계한다', '운영체제를 이루는 요소를 구현한다'],
    unit: '주',
    parts: [
      {
        title: '앞 절반',
        from: 1,
        topics: [
          { name: '운영체제 개요와 구조', n: 1 },
          { name: '프로세스', n: 1 },
          { name: '스케줄링', n: 2 },
          { name: '동기화', n: 2 },
          { name: '교착상태', n: 1 },
        ],
      },
      {
        title: '뒤 절반',
        from: 9,
        topics: [
          { name: '파일 시스템', n: 2 },
          { name: '주기억장치 관리', n: 1 },
          { name: '가상 메모리 구성', n: 1 },
          { name: '가상 메모리 관리', n: 2 },
          { name: '임베디드·분산 시스템', n: 1 },
        ],
      },
    ],
    prereqText: ['컴퓨터구조개론', '시스템프로그래밍'],
    source: '2026-2 운영체제 강의계획서 (SWE3004-41, 신동군)',
  },
  db: {
    courseId: 'db',
    term: '2026-2',
    professor: 'Beomseok Nam',
    format: '강의, 질문은 Piazza 게시판',
    schedule: '화 13:30, 목 12:00 (75분씩)',
    textbook: 'Database System Concepts 7판 (Silberschatz 외)',
    unit: '번',
    parts: [
      {
        title: '앞 절반: DB를 쓰는 법',
        topics: [
          { name: 'DB 시스템 소개', n: 1 },
          { name: '관계형 모델·관계 대수', n: 1 },
          { name: 'SQL', n: 6 },
          { name: 'ER 다이어그램', n: 1 },
          { name: '정규화', n: 1 },
        ],
      },
      {
        title: '뒤 절반: DB가 안에서 도는 법',
        topics: [
          { name: '저장 구조·인덱스', n: 3 },
          { name: '질의 계획·최적화', n: 2 },
          { name: '트랜잭션', n: 2 },
          { name: '동시성 제어', n: 3 },
          { name: '장애 회복', n: 1 },
          { name: 'NoSQL·MapReduce', n: 2 },
          { name: '병렬 DBMS', n: 1 },
          { name: '공간 인덱스·벡터 DB', n: 1 },
        ],
      },
    ],
    prereqText: ['이산수학', '자료구조', '알고리즘', '운영체제', '시스템프로그래밍', '리눅스 환경 프로그래밍'],
    source: '2026-2 데이터베이스개론 강의계획서 (Beomseok Nam)',
  },
};
