import { describe, expect, it } from 'vitest';
import { rankActivityPrograms } from './activityRanking';
import { ACTIVITY_PROGRAMS } from './activityCatalog';

describe('activity ranking', () => {
  it('현직자 가중치가 높은 프로그램을 먼저 추천한다', () => {
    const result = rankActivityPrograms('industry');
    expect(result[0].industry_weight).toBe(3);

    for (let i = 1; i < result.length; i++) {
      expect(result[i - 1].industry_weight)
        .toBeGreaterThanOrEqual(result[i].industry_weight);
    }
  });

  it('대학원생 가중치가 높은 프로그램을 먼저 추천한다', () => {
    const result = rankActivityPrograms('grad');

    for (let i = 1; i < result.length; i++) {
      expect(result[i - 1].grad_weight)
        .toBeGreaterThanOrEqual(result[i].grad_weight);
    }
  });

  it('별로예요를 선택한 프로그램을 제외한다', () => {
    const result = rankActivityPrograms('industry', ['P01']);
    expect(result.some(p => p.program_id === 'P01')).toBe(false);
  });

  it('추천 개수를 제한한다', () => {
    expect(rankActivityPrograms('industry', [], 5))
      .toHaveLength(5);
  });

  it('원본 카탈로그를 변경하지 않는다', () => {
    const before = JSON.stringify(ACTIVITY_PROGRAMS);
    rankActivityPrograms('grad');
    expect(JSON.stringify(ACTIVITY_PROGRAMS)).toBe(before);
  });

  it('융합기초프로젝트의 낮은 가중치를 반영한다', () => {
    const result = rankActivityPrograms('industry');
    const index = result.findIndex(p => p.program_id === 'P09');
    expect(index).toBeGreaterThanOrEqual(0);
    expect(result.slice(index + 1)
      .every(p => p.industry_weight <= 2)).toBe(true);
  });
});
