// 우리 학기 규칙 (호출 전 후보 필터 + 호출 후 보정). 모델 출력은 신뢰하지 않고 여기서 최종 결정한다.
//  1 현재 학기부터 배치   2 현재 학기는 개설 확인(confirmed) 과목만   3 다음 학기부터 미개설 허용(안내는 웹이 계산)
//  4 권장 학기보다 이르게 금지   5 선수과목 미이수는 배제하지 않음(안내는 웹이 계산)   + 이수·석박사 전용 제외
import { BY_SLUG, COURSES, aiToSlug } from './catalog.ts';
import { getGraduationRequirement } from './data/graduation.generated.ts';
import { termIndex, type AiCourse, type DroppedItem, type PathOut, type WebCourse } from './types.ts';

/** 학기당 교과 개수 상한. 팀 결정(3)과 규칙 엔진 현재값(2)이 달라 사람이 정해야 한다. 한 곳에서만 바꾼다. */
export const MAX_COURSES_PER_SEMESTER = 3;

/** src/logic/plan.ts buildSeniorPlan 안의 allowed() 와 같은 규칙 (rules.test.ts 가 76과목×8학기로 대조한다) */
export function placementAllowed(c: WebCourse, term: string, firstTerm: string, futurePlan = false): boolean {
  return !c.excludeFromRec && termIndex(c.term) <= termIndex(term) && (futurePlan || term !== firstTerm || c.offered === 'confirmed');
}

/** 계획 학기 중 어느 한 곳에도 배치할 수 없는 과목은 모델에게 보여 주지 않는다 */
export function filterCandidates(candidates: AiCourse[], terms: string[], futurePlan = false): AiCourse[] {
  return candidates.filter((c) => {
    const slug = aiToSlug(c.course_id);
    const w = slug ? BY_SLUG[slug] : undefined;
    return !!w && terms.some((t) => placementAllowed(w, t, terms[0], futurePlan));
  });
}

export function enforcePath(path: PathOut, terms: string[], takenAiIds: Set<string>, futurePlan = false): { path: PathOut; dropped: DroppedItem[] } {
  const dropped: DroppedItem[] = [];
  const semesters = path.semesters.map((s) => {
    const kept: string[] = [];
    for (const id of s.course_ids) {
      const slug = aiToSlug(id);
      const w = slug ? BY_SLUG[slug] : undefined;
      let reason: DroppedItem['reason'] | null = null;
      if (!w) reason = 'unknown_course';
      else if (takenAiIds.has(id)) reason = 'taken';
      else if (w.excludeFromRec) reason = 'excluded';
      else if (termIndex(w.term) > termIndex(s.semester)) reason = 'too_early';
      else if (!futurePlan && s.semester === terms[0] && w.offered !== 'confirmed') reason = 'not_confirmed_now';
      else if (kept.length >= MAX_COURSES_PER_SEMESTER) reason = 'over_cap';
      if (reason) dropped.push({ semester: s.semester, course_id: id, reason });
      else kept.push(id);
    }
    return { ...s, course_ids: kept };
  });
  return { path: { ...path, semesters }, dropped };
}

/** 졸업요건 현황 (모델 입력 맥락용). 추천 개수를 강제하지는 않는다. */
export function graduationContext(entryYear: number, takenSlugs: string[]) {
  const req = getGraduationRequirement(entryYear);
  if (!req) return null;
  const taken = new Set(takenSlugs);
  const count = (cat: string) => COURSES.filter((c) => c.cat === cat && taken.has(c.id)).length;
  // 24학번 이후: 기초필수 4과목은 따로, 코어는 자유 선택분만 센다. 그 전 학번: 기초필수가 없어 4과목도 전공코어로 센다
  const coreTaken = req.foundationIncluded ? count('전공코어') : count('전공코어') + count('전공코어 기초필수');
  return {
    source: req.source,
    note: `${req.fromYear ? `${req.fromYear}학번` : ''}~${req.toYear != null ? `${req.toYear}학번` : ''} 졸업요건(학과 확인 전)이다. 참고 정보로만 쓰고, 졸업을 보장한다고 말하지 않는다.`,
    core_required_total: req.coreRequired,
    foundation_required: req.foundationIncluded,
    core_free_required: req.coreFreeRequired,
    core_free_taken: coreTaken,
    core_free_remaining: Math.max(0, req.coreFreeRequired - coreTaken),
    foundation_not_taken: req.foundationIncluded ? COURSES.filter((c) => c.cat === '전공코어 기초필수' && !taken.has(c.id)).map((c) => c.name) : [],
    advanced_required: req.advancedRequired,
    advanced_taken: count('전공심화'),
    advanced_remaining: Math.max(0, req.advancedRequired - count('전공심화')),
  };
}

export function placementRules(terms: string[], futurePlan = false): string[] {
  return [
    `계획은 ${terms[0]}(${futurePlan ? '다음 학기' : '현재 학기'})부터 시작한다.`,
    futurePlan ? 'offered_terms는 기존 자료의 개설 상태이며 다음 학기 개설의 확정 근거가 아니다. 미래 학기 추천에 사용할 수 있지만 실제 개설을 보장하지 않는다.' : `첫 학기(${terms[0]})에는 offered_terms.status 가 confirmed 인 과목만 배치한다. 이후 학기에는 개설이 확인되지 않은 과목도 배치할 수 있다(학생 안내는 코드가 붙인다).`,
    '과목을 offered_terms.recommended_term 보다 이른 학기에 배치하지 않는다. 학생이 이미 그 학기를 지났다면 현재 학기부터 가능하다.',
    '선이수 과목(prerequisites)을 아직 듣지 않았다는 이유만으로 과목을 제외하지 않는다. 선수과목 안내는 코드가 붙인다. 없는 선수·개설 조건을 만들지 않는다.',
    `한 학기에 교과는 최대 ${MAX_COURSES_PER_SEMESTER}개이며 채우기 의무는 없다.`,
    '졸업요건 현황(graduation)은 우선순위를 정하는 참고 정보다. 임시안이므로 졸업 충족 여부를 단정하지 않는다.',
  ];
}
