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
  it('R01: 선호·비선호·실제 경험을 서로 다른 항목으로 전달한다', () => {
    expect(facts({ likedActs: ['toy'], passedActs: ['sw_contest'], doneActs: ['hackathon'] }))
      .toBe('- 마음에 든 활동: 토이 프로젝트 / 넘긴 활동: 교내 SW 공모전 / 해 본 활동: SKKU 해커톤');
  });
  it('R02: 세 배열이 모두 비어 있으면 각 정보를 미입력으로 표현한다', () => {
    expect(facts()).toBe('- 마음에 든 활동: 미입력 / 넘긴 활동: 미입력 / 해 본 활동: 미입력');
  });
  it('R02: 좋아요·별로예요 기록이 있어도 경험 미입력을 경험 없음으로 표현하지 않는다', () => {
    expect(facts({ likedActs: ['toy'], passedActs: ['sw_contest'] }))
      .toBe('- 마음에 든 활동: 토이 프로젝트 / 넘긴 활동: 교내 SW 공모전 / 해 본 활동: 미입력');
  });
  it('R02: 경험 기록이 있어도 선호·비선호 미입력을 유지한다', () => {
    expect(facts({ doneActs: ['hackathon'] }))
      .toBe('- 마음에 든 활동: 미입력 / 넘긴 활동: 미입력 / 해 본 활동: SKKU 해커톤');
  });
});
