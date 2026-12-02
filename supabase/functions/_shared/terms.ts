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
