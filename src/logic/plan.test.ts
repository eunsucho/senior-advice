import { ACTIVITY_PROGRAMS } from '../data/activityCatalog';
import { describe, expect, it } from 'vitest';
import { OFFER_UNCERTAIN_NOTICE, buildSeniorPlan, getGraduationRequirement, graduationProgress, prereqNoticeText, recommendActivities, recommendCourses, planTerms, swapCandidates } from './plan';
import { COURSES, COURSE_BY_ID } from '../data/catalog';
import { computeResult, emptyAnswers } from './scoring';

function result(ms: number[], jg: number[], scenes: string[], roles: [number, number]) {
  const a = emptyAnswers();
  ['Q1', 'Q2', 'Q3', 'Q4', 'Q5'].forEach((q, i) => (a.bip[q] = ms[i]));
  ['Q7', 'Q8', 'Q9', 'Q10', 'Q11'].forEach((q, i) => (a.bip[q] = jg[i]));
  a.scenes = scenes;
  a.roles = { Q12: roles[0], Q13: roles[1] };
  return computeResult(a);
}
const TAKEN = ['ds', 'sysprog', 'algo', 'arch', 'intro', 'ps', 'logic', 'java', 'oss'];
const P = { entryYear: 24, grade: 3, semester: 1 as const };

describe('recommendCourses', () => {
  const r = result([4, 0, 4, 0, 4], [4, 0, 4, 0, 0], ['SC03', 'SC07'], [2, 2]);
  const recs = recommendCourses(r, TAKEN, P);
  it('10과목, 들은 과목 없음', () => {
    expect(recs).toHaveLength(10);
    expect(recs.some((x) => TAKEN.includes(x.course.id))).toBe(false);
  });
  it('선수과목이 목록에 있으면 앞 순위', () => {
    for (const rec of recs) for (const p of rec.pre) if (p.status === 'listed') expect(p.rank!).toBeLessThan(rec.rank);
  });
  it('웹·백엔드 학생에게 DB를 추천', () => {
    expect(recs.map((x) => x.course.id)).toContain('db');
  });
});

describe('buildSeniorPlan', () => {
  it('3-1이면 4학기, 학기마다 교과·비교과, 갈림길이 있다', () => {
    const r = result([4, 0, 4, 0, 4], [4, 0, 4, 0, 0], ['SC03'], [2, 2]);
    const plan = buildSeniorPlan(r, TAKEN, P, recommendCourses(r, TAKEN, P));
    expect(plan.main).toBe('industry');
    expect(plan.semesters.map((s) => s.term)).toEqual(['3-1', '3-2', '4-1', '4-2']);
    for (const s of plan.semesters) {
      expect(s.items.some((i) => i.tag === '교과')).toBe(true);
      expect(s.items.some((i) => i.tag === '비교과')).toBe(true);
    }
    expect(plan.semesters.flatMap((s) => s.items).filter((i) => i.alt).length).toBeGreaterThan(0);
    // 같은 과목이 두 번 나오지 않는다
    const ids = plan.semesters.flatMap((s) => s.items.map((i) => i.id));
    expect(new Set(ids).size).toBe(ids.length);
  });
  it('대학원 쪽이면 대학원생 선배가 메인', () => {
    const r = result([0, 4, 0, 4, 0], [0, 4, 0, 4, 4], ['SC01', 'SC06'], [2, 2]);
    const plan = buildSeniorPlan(r, TAKEN, P, recommendCourses(r, TAKEN, P));
    expect(plan.main).toBe('grad');
    const activities = plan.semesters
      .flatMap(s => s.items)
      .filter(i => i.kind === 'activity');

    expect(activities.length).toBeGreaterThan(0);

    for (const item of activities) {
      const program = ACTIVITY_PROGRAMS.find(p => p.program_id === item.id);
      expect(program).toBeDefined();
      expect(program?.grad_weight).toBe(3);
    }
  });
  it('5학년 이상은 한 학기', () => {
    expect(planTerms({ entryYear: 21, grade: 5, semester: 1 })).toEqual(['4-2']);
  });
});

describe('recommendActivities', () => {
  it('분야가 다른 대회는 빼고 4개', () => {
    const r = result([4, 0, 4, 0, 4], [4, 0, 4, 0, 0], ['SC03'], [2, 2]);
    const acts = recommendActivities(r);
    expect(acts.length).toBeLessThanOrEqual(4);
    expect(acts.some((a) => a.field && a.field !== 'W')).toBe(false);
  });
});

describe('graduationProgress', () => {
  const r2 = result([4, 0, 4, 0, 4], [4, 0, 4, 0, 0], ['SC03', 'SC07'], [2, 2]);
  const recs2 = recommendCourses(r2, TAKEN, P);
  it('24학번 이후 요건은 코어 7(자유 3)·심화 11, 23학번 이전은 null', () => {
    expect(getGraduationRequirement(24)).toMatchObject({ coreRequired: 7, coreFreeRequired: 3, foundationIncluded: true, advancedRequired: 11, internshipRequired: true, source: 'supabase' });
    expect(getGraduationRequirement(26)?.coreRequired).toBe(7);
    // 24학번 전: 코어 11(기초필수 없음)·심화 7, 1만라인은 22학번부터
    expect(getGraduationRequirement(23)).toMatchObject({ coreRequired: 11, foundationIncluded: false, coreFreeRequired: 11, advancedRequired: 7, tenKRequired: 2 });
    expect(getGraduationRequirement(20)).toMatchObject({ coreRequired: 11, advancedRequired: 7, internshipRequired: true, tenKRequired: 0 });
    expect(getGraduationRequirement(16)).toMatchObject({ coreRequired: 11, internshipRequired: false, tenKRequired: 0 });
    expect(getGraduationRequirement(24)?.tenKRequired).toBe(2);
    // 24학번 전은 기초필수 4과목도 전공코어로 센다
    expect(graduationProgress(23, ['ds', 'algo'], [])!.core).toMatchObject({ required: 11, taken: 2 });
    expect(graduationProgress(24, ['ds', 'algo'], [])!.core).toMatchObject({ required: 3, taken: 0 });
  });
  it('들은 과목과 추천이 채우는 개수를 센다', () => {
    const g = graduationProgress(24, TAKEN, recs2)!;
    const cnt = (cat: string, ids: string[]) => COURSES.filter((c) => c.cat === cat && ids.includes(c.id)).length;
    expect(g.core.taken).toBe(cnt('전공코어', TAKEN));
    expect(g.core.recommended).toBe(cnt('전공코어', recs2.map((x) => x.course.id)));
    expect(g.advanced.required).toBe(11);
    expect(g.core.remaining).toBe(Math.max(0, 3 - g.core.taken - g.core.recommended));
    expect(graduationProgress(24, [], [])!.core).toEqual({ required: 3, taken: 0, recommended: 0, remaining: 3 });
  });
});

describe('학기 배치 규칙', () => {
  const r = result([4, 0, 4, 0, 4], [4, 0, 4, 0, 0], ['SC03', 'SC07'], [2, 2]);
  const planOf = (profile: { entryYear: number; grade: number; semester: 1 | 2 }, taken = TAKEN) => buildSeniorPlan(r, taken, profile, recommendCourses(r, taken, profile));
  const courses = (plan: ReturnType<typeof planOf>) => plan.semesters.flatMap((s) => s.items.filter((i) => i.kind === 'course').map((i) => ({ i, term: s.term })));

  it('규칙1: 첫 슬롯이 학생이 입력한 현재 학기', () => {
    expect(planOf(P).semesters[0].term).toBe('3-1');
    expect(planOf({ entryYear: 24, grade: 2, semester: 2 }).semesters[0].term).toBe('2-2');
  });
  it('규칙2: 현재 학기는 개설 확인 과목만, 안내 없음. 후보가 0이어도 오류 없이 빈 학기', () => {
    const cur = planOf(P).semesters[0];
    for (const i of cur.items.filter((x) => x.kind === 'course')) expect(COURSE_BY_ID[i.id].offered).toBe('confirmed');
    expect(cur.offerNotice).toBeFalsy();
    // 1-1 에 개설 확인된 과목이 없다고 가정: 카탈로그를 건드리지 않고 swapCandidates 로 확인
    const plan = planOf(P);
    for (const c of swapCandidates(r, plan, '3-1', 'course')) expect(COURSE_BY_ID[c.id].offered).toBe('confirmed');
    const cnt = COURSES.filter((c) => c.offered === 'confirmed').length;
    expect(cnt).toBeGreaterThan(0);
    const all = COURSES.map((c) => c.id); // 전부 이수 -> 추천할 과목 0
    const empty = planOf(P, all);
    expect(courses(empty)).toHaveLength(0);
    expect(empty.semesters).toHaveLength(4);
  });
  it('규칙3: 다음 학기부터는 미개설 과목도 가능, 학기 단위 안내', () => {
    const plan = planOf(P);
    const later = plan.semesters.slice(1);
    expect(later.some((s) => s.items.some((i) => i.kind === 'course' && COURSE_BY_ID[i.id].offered !== 'confirmed'))).toBe(true);
    for (const s of later) {
      const unsure = s.items.some((i) => i.kind === 'course' && COURSE_BY_ID[i.id].offered !== 'confirmed');
      if (unsure) expect(s.offerNotice).toBe(true);
      else if (!s.items.some((i) => i.alt && COURSE_BY_ID[i.alt.id]?.offered !== 'confirmed')) expect(s.offerNotice).toBeFalsy();
    }
    expect(OFFER_UNCERTAIN_NOTICE).toBe('이 학기에 열릴지는 아직 몰라요. 수강신청 전에 학사정보에서 직접 확인해 주세요.');
  });
  it('규칙4: 권장 학기보다 이른 학기에는 배치하지 않는다 (현재 학기가 지났으면 현재부터)', () => {
    for (const prof of [P, { entryYear: 24, grade: 2, semester: 1 as const }, { entryYear: 22, grade: 4, semester: 1 as const }]) {
      for (const { i, term } of courses(planOf(prof))) expect(COURSE_BY_ID[i.id].term <= term).toBe(true);
    }
    const late = planOf({ entryYear: 22, grade: 4, semester: 2 }, []);
    expect(late.semesters.map((s) => s.term)).toEqual(['4-2']);
    expect(courses(late).some(({ i }) => COURSE_BY_ID[i.id].term < '4-2')).toBe(true);
  });
  it('규칙5: 선수과목이 없어도 추천에서 빼지 않고, 미이수일 때만 안내', () => {
    const pre = COURSES.find((c) => c.pre?.length && c.offered === 'confirmed' && !c.excludeFromRec)!;
    const prof = { entryYear: 24, grade: 2, semester: 1 as const };
    const items = courses(planOf(prof, []));
    const hit = items.find(({ i, term }) => COURSE_BY_ID[i.id].pre?.some((p) => !items.some((x) => x.i.id === p && x.term < term)));
    expect(hit).toBeDefined();
    expect(hit!.i.prereqNotice).toBe(prereqNoticeText(COURSE_BY_ID[hit!.i.id].pre!.map((p) => COURSE_BY_ID[p].name)));
    // 선수과목을 모두 이수했으면 안내 없음
    const taken = COURSE_BY_ID[pre.id].pre!;
    const again = courses(planOf(prof, taken)).find(({ i }) => i.id === pre.id);
    if (again) expect(again.i.prereqNotice).toBeUndefined();
    expect(prereqNoticeText(['자료구조개론', '디지털논리회로'])).toContain('자료구조개론, 디지털논리회로를 안내');
  });
});
