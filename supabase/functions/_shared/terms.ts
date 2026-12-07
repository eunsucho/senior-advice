// 학기 계산. src/logic/plan.ts 의 currentTerm/planTerms 와 같은 규칙이다 (terms.test.ts 가 같은 결과인지 확인한다).
import { TERMS, type WebProfile } from './types.ts';

export function currentTerm(p: WebProfile): string {
  if (p.grade >= 5) return '4-2';
  return `${p.grade}-${p.semester}`;
}
export function planTerms(p: WebProfile, max = 4): string[] {
  if (p.grade >= 5) return ['4-2'];
  const i = TERMS.indexOf(currentTerm(p) as (typeof TERMS)[number]);
  return TERMS.slice(i, Math.min(TERMS.length, i + max));
}

/** 추천은 입력 학기의 다음 학기부터 시작한다. 정규 8학기 이후는 현재 학기로 되돌리지 않는다. */
export function recommendationTerms(p: WebProfile, max = 4): string[] {
  if (p.grade >= 5) return [];
  const i = TERMS.indexOf(currentTerm(p) as (typeof TERMS)[number]) + 1;
  return TERMS.slice(i, Math.min(TERMS.length, i + max));
}
