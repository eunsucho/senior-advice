import { describe, expect, it } from 'vitest';
import {
  ACTIVITY_TYPES,
  ACTIVITY_PROGRAMS,
  ACTIVITY_CATEGORIES,
  WEIGHT_LABELS,
  validateActivityCatalog,
} from './activityCatalog';

const valid = {
  id: 'sample-001',
  name: '테스트 프로그램',
  type: 'ACT_ACADEMIC_PROJECT',
  sourceUrl: 'https://cse.skku.edu/',
  participation: 'unknown',
};

describe('activity catalog', () => {
  it('활동 유형은 정확히 5개다', () => {
    expect(ACTIVITY_TYPES).toHaveLength(5);
  });

  it('실제 프로그램 17건을 불러온다', () => {
    expect(ACTIVITY_PROGRAMS).toHaveLength(17);
    expect(ACTIVITY_CATEGORIES).toHaveLength(5);
  });

  it('중복 프로그램 ID를 거부한다', () => {
    expect(() =>
      validateActivityCatalog([valid, valid])
    ).toThrow();
  });

  it('공식 URL 누락을 거부한다', () => {
    expect(() =>
      validateActivityCatalog([
        { ...valid, sourceUrl: '' },
      ])
    ).toThrow();
  });

  it('중복 URL을 거부한다', () => {
    expect(() =>
      validateActivityCatalog([
        valid,
        { ...valid, id: 'sample-002' },
      ])
    ).toThrow();
  });

  it('기존 활동 유형을 거부한다', () => {
    expect(() =>
      validateActivityCatalog([
        { ...valid, type: 'ACT_URP' },
      ])
    ).toThrow();
  });

  it('확정값과 추정값을 모두 허용한다', () => {
    for (const participation of [
      'individual', 'team', 'both', 'unknown',
      'individual_inferred', 'both_inferred',
    ]) {
      expect(() =>
        validateActivityCatalog([
          { ...valid, participation },
        ])
      ).not.toThrow();
    }
  });

  it('정의되지 않은 참여 방식을 거부한다', () => {
    expect(() =>
      validateActivityCatalog([
        { ...valid, participation: 'guessed' },
      ])
    ).toThrow();
  });

  it('가중치의 의미가 명시되어 있다', () => {
    expect(WEIGHT_LABELS[3]).toContain('높음');
    expect(WEIGHT_LABELS[2]).toContain('보통');
    expect(WEIGHT_LABELS[1]).toContain('낮음');
  });

  it('모든 프로그램의 가중치가 유효하다', () => {
    for (const p of ACTIVITY_PROGRAMS) {
      expect([1, 2, 3]).toContain(p.industry_weight);
      expect([1, 2, 3]).toContain(p.grad_weight);
    }
  });
});
