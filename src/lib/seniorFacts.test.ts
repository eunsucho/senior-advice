import { describe, expect, it } from 'vitest';
import { seniorFacts } from './seniorFacts';
import { emptyAnswers } from '../logic/scoring';
import type { SeniorPlan } from '../logic/plan';

type FactState = Parameters<typeof seniorFacts>[0];
const plan: SeniorPlan = { main: 'industry', semesters: [] };
const question = '제 진로에 맞는 비교과 활동을 추천해 주세요.';
function facts(overrides: Partial<FactState> = {}) {
  const state: FactState = {
    profile: { entryYear: 24, grade: 3, semester: 2 },
    taken: ['ds', 'os'],
    likedActs: [], passedActs: [], doneActs: [],
    courseReact: {}, answers: emptyAnswers(), ...overrides,
  };
  const prompt = seniorFacts(state, plan, question);
  return prompt.split('\n').find(line => line.startsWith('- 마음에 든 활동:'));
}

describe('비교과 상담 입력 — ACT-R01/R02', () => {
  it('수강 중 과목은 이수 완료로 표시하지 않고 학습 선호와 추천 마음함을 구분한다', () => {
    const prompt = seniorFacts({ profile: { entryYear: 24, grade: 2, semester: 2 }, taken: ['ds'], taking: ['os'], takenPreference: { ds: 'like' }, doneActs: [], likedActs: [], passedActs: [], courseReact: { db: 'like' }, answers: emptyAnswers() }, plan, '다음 학기에 무엇을 들을까요?');
    expect(prompt).toContain('운영체제 | 전공코어');
    expect(prompt).toContain('현재 수강 중·아직 이수 완료 아님');
    expect(prompt).toContain('이수 교과 학습 선호: 자료구조개론: 좋아요');
    expect(prompt).toContain('현재 이수 수는 완료 과목만 센다');
    expect(prompt).toContain('마음에 든 과목: 데이터베이스개론');
  });
  it('이전 완료 기록과 직접 입력한 졸업 요건을 카탈로그 변경 후에도 보존한다', () => {
    const state: FactState = {
      profile: { entryYear: 24, grade: 3, semester: 2 },
      taken: ['req_sanhak'], doneActs: ['intern_lab'], likedActs: [], passedActs: [],
      courseReact: {}, answers: emptyAnswers(),
    };
    const prompt = seniorFacts(state, plan, '남은 졸업 요건이 있나요?');
    expect(prompt).toContain('- 인턴십: 끝냄');
    expect(prompt).toContain('- 산학협력프로젝트: 끝냄');
    const ordinary = seniorFacts({ ...state, taken: [], doneActs: ['P02'] }, plan, '남은 졸업 요건이 있나요?');
    expect(ordinary).toContain('- 산학협력프로젝트: 아직 안 함');
  });
  it('R01: 선호·비선호·실제 경험을 서로 다른 항목으로 전달한다', () => {
    expect(facts({ likedActs: ['P09'], passedActs: ['P08'], doneActs: ['P01'] }))
      .toBe('- 마음에 든 활동: 제26회 융합기초프로젝트 / 넘긴 활동: 서울 야간경제 활성화 해커톤 / 해 본 활동: 성균관대 × 한양대 CSE 교류전');
  });
  it('R02: 세 배열이 모두 비어 있으면 각 정보를 미입력으로 표현한다', () => {
    expect(facts()).toBe('- 마음에 든 활동: 미입력 / 넘긴 활동: 미입력 / 해 본 활동: 미입력');
  });
  it('R02: 좋아요·별로예요 기록이 있어도 경험 미입력을 경험 없음으로 표현하지 않는다', () => {
    expect(facts({ likedActs: ['P09'], passedActs: ['P08'] }))
      .toBe('- 마음에 든 활동: 제26회 융합기초프로젝트 / 넘긴 활동: 서울 야간경제 활성화 해커톤 / 해 본 활동: 미입력');
  });
  it('R02: 경험 기록이 있어도 선호·비선호 미입력을 유지한다', () => {
    expect(facts({ doneActs: ['P01'] }))
      .toBe('- 마음에 든 활동: 미입력 / 넘긴 활동: 미입력 / 해 본 활동: 성균관대 × 한양대 CSE 교류전');
  });
});

describe('비교과 상담 정책 — ACT-R03~06', () => {
  const state: FactState = {
    profile: { entryYear: 24, grade: 3, semester: 2 },
    taken: ['ds', 'os'],
    likedActs: ['P09'],
    passedActs: ['P08'],
    doneActs: [],
    courseReact: {},
    answers: emptyAnswers(),
  };

  const prompt = seniorFacts(state, plan, question);

  it('TC-05: 좋아요는 우선하되 강제하지 않는다', () => {
    expect(prompt).toContain(
      '좋아요는 추천 우선순위를 높이되 강제하지 않는다'
    );
  });

  it('TC-06: 별로예요는 후순위로 두되 제외하지 않는다', () => {
    expect(prompt).toContain(
      '별로예요는 추천 우선순위를 낮추되 무조건 제외하지 않는다'
    );
  });

  it('TC-07: 선호와 경험 및 숙련도를 구분한다', () => {
    expect(prompt).toContain(
      '선호를 활동 경험이나 숙련도로 해석하지 않는다'
    );
  });

  it('TC-08: 미입력 정보를 경험 부재로 단정하지 않는다', () => {
    expect(prompt).toContain(
      '미입력은 경험이나 선호가 없다는 뜻이 아니다'
    );
  });

  it('TC-09: 실행 가능한 구체적인 활동을 제안한다', () => {
    expect(prompt).toContain(
      '활동 주제·추천 이유·시작 방법·결과물'
    );
  });

  it('TC-10: 학생의 학습 배경과 진로를 고려한다', () => {
    expect(prompt).toContain(
      '학년·이수 과목·관심 분야·희망 직무'
    );
  });

  it('TC-11: 현직자 선배의 판단 기준을 전달한다', () => {
    expect(prompt).toContain(
      '현직자 선배는 실무 활용·협업·포트폴리오'
    );
  });

  it('TC-12: 대학원생 선배의 판단 기준을 전달한다', () => {
    expect(prompt).toContain(
      '대학원생 선배는 연구 질문·실험 방법·결과 분석'
    );
  });
});
