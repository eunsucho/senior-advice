import { describe, expect, it } from 'vitest';
import { buildSeniorPlan, currentTerm as webCurrent, planTerms as webTerms, recommendCourses } from '../../../src/logic/plan';
import { OFFER_UNCERTAIN_NOTICE as webNotice } from '../../../src/logic/plan';
import { OFFER_UNCERTAIN_NOTICE } from './notices.ts';
import { AI_BY_ID, BY_SLUG, COURSES, slugToAi } from './catalog.ts';
import { enforcePath, filterCandidates, graduationContext, MAX_COURSES_PER_SEMESTER, placementAllowed, placementRules } from './rules.ts';
import { currentTerm, planTerms } from './terms.ts';
import { TERMS } from './types.ts';
import { sampleInput } from './testkit.ts';
import { computeResult, emptyAnswers } from '../../../src/logic/scoring';

describe('terms 는 plan.ts 와 같다', () => {
  it('학년·학기 조합', () => {
    for (let grade = 1; grade <= 6; grade++)
      for (const semester of [1, 2] as const) {
        const p = { entryYear: 24, grade, semester };
        expect(currentTerm(p)).toBe(webCurrent(p));
        expect(planTerms(p)).toEqual(webTerms(p));
      }
  });
  it('안내 문구는 plan.ts 가 notices.ts 에서 다시 내보낸 같은 값', () => {
    expect(webNotice).toBe(OFFER_UNCERTAIN_NOTICE);
  });
});

describe('placementAllowed (학기 규칙 5가지의 코드 판정)', () => {
  const c = (id: string) => BY_SLUG[id];
  const confirmed = COURSES.filter((x) => x.offered === 'confirmed' && !x.excludeFromRec);
  const notConfirmed = COURSES.filter((x) => x.offered !== 'confirmed' && !x.excludeFromRec);
  it('규칙2: 현재 학기(첫 학기)는 confirmed 만', () => {
    const t = notConfirmed.find((x) => x.term === '1-1')!;
    expect(placementAllowed(t, '3-1', '3-1')).toBe(false);
    expect(placementAllowed(t, '3-2', '3-1')).toBe(true); // 규칙3: 다음 학기부터는 미개설도 허용
    expect(placementAllowed(confirmed.find((x) => x.term === '1-1')!, '3-1', '3-1')).toBe(true);
  });
  it('규칙4: 권장 학기보다 이르게는 불가, 지난 과목은 현재 학기부터 가능', () => {
    const late = confirmed.find((x) => x.term === '4-2')!;
    expect(placementAllowed(late, '3-1', '3-1')).toBe(false);
    expect(placementAllowed(late, '4-2', '3-1')).toBe(true);
    expect(placementAllowed(confirmed.find((x) => x.term === '2-1')!, '3-1', '3-1')).toBe(true);
  });
  it('석박사 전용(excludeFromRec)은 어느 학기에도 불가', () => {
    for (const x of COURSES.filter((y) => y.excludeFromRec)) for (const t of TERMS) expect(placementAllowed(x, t, '1-1')).toBe(false);
    expect(COURSES.some((x) => x.excludeFromRec)).toBe(true);
  });
  it('규칙 엔진(plan.ts)이 만든 플랜은 모두 이 판정을 통과한다 (76과목×학기 규칙 일치)', () => {
    const cases = [[3, 1], [3, 2], [2, 1], [1, 1], [4, 1]] as const;
    for (const [grade, semester] of cases)
      for (const car of [0, 4]) {
        const a = emptyAnswers();
        ['Q1', 'Q2', 'Q3', 'Q4', 'Q5'].forEach((q, i) => (a.bip[q] = [4, 0, 4, 0, 4][i]));
        ['Q7', 'Q8', 'Q9', 'Q10', 'Q11'].forEach((q, i) => (a.bip[q] = car ? [0, 4, 0, 4, 4][i] : [4, 0, 4, 0, 0][i]));
        a.scenes = ['SC03'];
        a.roles = { Q12: 2, Q13: 2 };
        const r = computeResult(a);
        const profile = { entryYear: 24, grade, semester };
        const plan = buildSeniorPlan(r, [], profile, recommendCourses(r, [], profile));
        const first = plan.semesters[0].term;
        for (const s of plan.semesters)
          for (const it of s.items) {
            if (it.kind !== 'course') continue;
            expect(placementAllowed(c(it.id), s.term, first), `${it.id}@${s.term}`).toBe(true);
            if (it.alt) expect(placementAllowed(c(it.alt.id), s.term, first), `alt ${it.alt.id}@${s.term}`).toBe(true);
          }
      }
  });
});

describe('filterCandidates', () => {
  it('어느 학기에도 못 놓는 과목(석박사 전용, 계획 기간 뒤 권장)은 모델에 안 보인다', () => {
    const terms = ['1-1', '1-2'];
    const all = COURSES.map((x) => AI_BY_ID[slugToAi(x.id)!]);
    const kept = filterCandidates(all, terms).map((x) => x.course_id);
    expect(kept).not.toContain(slugToAi(COURSES.find((x) => x.term === '4-2')!.id));
    for (const x of COURSES.filter((y) => y.excludeFromRec)) expect(kept).not.toContain(slugToAi(x.id));
  });
});

describe('enforcePath', () => {
  const terms = ['3-1', '3-2', '4-1', '4-2'];
  const notConf = COURSES.find((x) => x.offered !== 'confirmed' && x.term <= '3-1' && !x.excludeFromRec)!;
  const conf = COURSES.filter((x) => x.offered === 'confirmed' && x.term <= '3-1' && !x.excludeFromRec).slice(0, 5);
  const late = COURSES.find((x) => x.term === '4-2' && x.offered === 'confirmed')!;
  const ai = (s: { id: string }) => slugToAi(s.id)!;
  it('첫 학기 미개설·이른 배치·개수 초과·이수 과목·후보 밖을 걸러 내고 사유를 남긴다', () => {
    const path = {
      goal: 'g',
      semesters: [
        { semester: '3-1', intent: 'i', note: '', course_ids: [ai(notConf), ai(late), ai(conf[0]), ai(conf[1]), ai(conf[2]), ai(conf[3]), ai(conf[4])] },
        { semester: '3-2', intent: 'i', note: '', course_ids: [ai(notConf), 'SWE9999'] },
        { semester: '4-1', intent: 'i', note: '', course_ids: [] },
        { semester: '4-2', intent: 'i', note: '', course_ids: [ai(late)] },
      ],
    };
    const { path: out, dropped } = enforcePath(path, terms, new Set([ai(conf[0])]));
    expect(out.semesters[0].course_ids).toEqual([ai(conf[1]), ai(conf[2]), ai(conf[3])].slice(0, MAX_COURSES_PER_SEMESTER));
    expect(out.semesters[1].course_ids).toEqual([ai(notConf)]); // 규칙3: 다음 학기는 미개설 허용
    expect(out.semesters[3].course_ids).toEqual([ai(late)]);
    const r = (s: string, id: string) => dropped.find((d) => d.semester === s && d.course_id === id)?.reason;
    expect(r('3-1', ai(notConf))).toBe('not_confirmed_now');
    expect(r('3-1', ai(late))).toBe('too_early');
    expect(r('3-1', ai(conf[0]))).toBe('taken');
    expect(r('3-1', ai(conf[1]))).toBeUndefined();
    expect(r('3-2', 'SWE9999')).toBe('unknown_course');
    expect(r('3-1', ai(conf[4]))).toBe('over_cap');
  });
});

describe('졸업요건·규칙 문구', () => {
  it('졸업요건 현황이 맥락에 들어간다 (임시안 표시 포함)', () => {
    const g = graduationContext(24, ['ds', 'algo'])!;
    expect(g.core_free_required).toBe(3);
    expect(g.advanced_required).toBe(11);
    expect(g.source).toBe('supabase');
    const g22 = graduationContext(22, ['ds', 'algo'])!;
    expect(g22.core_free_required).toBe(11);
    expect(g22.core_free_taken).toBe(2);
    expect(g22.advanced_required).toBe(7);
    expect(g22.foundation_not_taken).toEqual([]);
  });
  it('규칙 문구에 현재 학기와 개수 상한이 들어간다', () => {
    expect(placementRules(['3-1', '3-2']).join(' ')).toContain('3-1');
    expect(placementRules(['3-1']).join(' ')).toContain(String(MAX_COURSES_PER_SEMESTER));
  });
  it('샘플 입력이 만들어진다', () => {
    expect(sampleInput().result.type).toMatch(/JM|JS|GM|GS/);
  });
});
