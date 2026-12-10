import { describe, expect, it } from 'vitest';
import { buildAiSeniorPlan, dropActs, extendPath, fillPath, finishActs, finishPath, mergeAiPlan, type AiStageViews, type ExplainView, type PlanView } from './aiPlan';
import { ACTIVITY_BY_ID, COURSE_BY_ID } from '../data/catalog';
import { computeResult, emptyAnswers } from './scoring';
import { gradStatus, prereqNoticeText, recommendationTerms } from './plan';
import { candidates } from '../lib/chat';
import { mentioned, seniorFacts } from '../lib/seniorFacts';
import { initialState } from '../state/store';

function result(car: 'J' | 'G') {
  const a = emptyAnswers();
  ['Q1', 'Q2', 'Q3', 'Q4', 'Q5'].forEach((q, i) => (a.bip[q] = [4, 0, 4, 0, 4][i]));
  ['Q7', 'Q8', 'Q9', 'Q10', 'Q11'].forEach((q, i) => (a.bip[q] = car === 'J' ? [4, 0, 4, 0, 0][i] : [0, 4, 0, 4, 4][i]));
  a.scenes = ['SC03'];
  a.roles = { Q12: 2, Q13: 2 };
  return computeResult(a);
}
const pv = (persona: 'industry' | 'grad', cs: string[][]): PlanView => ({
  persona, goal: 'g', dropped: [],
  semesters: ['3-1', '3-2', '4-1', '4-2'].map((term, i) => ({ term, intent: `${term} 의도`, note: '', courses: cs[i] ?? [] })),
});
const reason = (persona: 'industry' | 'grad', id: string) => ({ persona, id, why_course: `${id} 과목`, why_you: `${id} 학생`, why_now: `${id} 지금` });
const detail = (term: string, courses: ExplainView['courses'], ind: string[] = [], grad: string[] = []): ExplainView => ({
  term, summary: `${term} 요약`, difference: `${term} 차이`, courses,
  activities: { industry: ind.map((id) => ({ id, name: id, priority: 'primary', purpose: `${id} 목적` })), grad: grad.map((id) => ({ id, name: id, priority: 'primary', purpose: `${id} 목적` })) },
});
const sel = { courses: [{ id: 'db', fit_reason: 'DB 적합', priority: 'core' }, { id: 'ml', fit_reason: 'ML 적합', priority: 'core' }] };

describe('buildAiSeniorPlan', () => {
  it('현재 2-2의 미이수 과목과 졸업요건 보충 과목도 3-1 이후에만 배치한다', () => {
    const profile = { entryYear: 24, grade: 2, semester: 2 as const };
    const terms = recommendationTerms(profile, 8);
    const path = pv('industry', [['arch', 'sysprog_lab'], ['db', 'os']]);
    const opts = { entryYear: 24, taken: ['intro', 'sysprog'], futurePlan: true };
    const final = fillPath(finishPath(extendPath(path, terms), opts), opts);
    const built = buildAiSeniorPlan(result('J'), opts.taken, { select: sel, paths: { industry: final, grad: { ...final, persona: 'grad' } }, details: {} }, true);
    expect(built.semesters.map(s => s.term)).toEqual(['3-1', '3-2', '4-1', '4-2']);
    expect(built.semesters.flatMap(s => s.items.map(i => i.key)).every(key => !key.startsWith('2-2:'))).toBe(true);
  });
  const ind = [['db', 'web'], ['os'], ['net'], ['capstone']];
  const grad = [['db', 'ml'], ['os', 'prob'], ['net'], []];
  const views: AiStageViews = {
    select: sel,
    paths: { industry: pv('industry', ind), grad: pv('grad', grad) },
    details: {
      '3-1': detail('3-1', [reason('industry', 'db'), reason('industry', 'web'), reason('grad', 'db'), reason('grad', 'ml')], ['P01', 'P09'], ['P01', 'P17']),
    },
  };
  const plan = buildAiSeniorPlan(result('J'), ['ds'], views);
  it('다음 학기부터의 계획은 첫 학기에도 개설 미확정 안내를 붙인다', () => {
    const future = buildAiSeniorPlan(result('J'), ['ds'], views, true);
    expect(future.semesters[0].offerNotice).toBe(true);
  });
  it('J 이면 현직자가 메인, 학기·제목·요약이 채워진다', () => {
    expect(plan.source).toBe('ai');
    expect(plan.main).toBe('industry');
    expect(plan.semesters.map((s) => s.term)).toEqual(['3-1', '3-2', '4-1', '4-2']);
    expect(plan.semesters[0].title).toContain('기초');
    expect(plan.semesters[0].summary).toBe('3-1 요약');
    expect(plan.semesters[0].difference).toBe('3-1 차이');
  });
  it('공통(shared)·선배별·상대 선배 대안(alt)을 구분한다', () => {
    const items = plan.semesters[0].items.filter((i) => i.tag === '교과');
    expect(items.find((i) => i.id === 'db')).toMatchObject({ shared: true });
    expect(items.find((i) => i.id === 'db')!.alt).toBeUndefined();
    const web = items.find((i) => i.id === 'web')!;
    expect(web.shared).toBe(false);
    expect(web.alt?.id).toBe('ml');
  });
  it('이유는 과목·학생·학기 3문장을 합치고, 상세 전에는 1차 추천 이유를 쓴다', () => {
    const db = plan.semesters[0].items.find((i) => i.id === 'db')!;
    expect(db.why).toBe('db 과목 db 학생 db 지금');
    const os = plan.semesters[1].items.find((i) => i.id === 'os')!;
    expect(os.why).toBe(COURSE_BY_ID.os.why);
  });
  it('상대 선배만 추천한 과목이 짝이 없어도 사라지지 않는다 (otherOnly)', () => {
    const s = plan.semesters[1]; // 현직자 [os] / 대학원생 [os, prob]
    expect(s.items.filter((i) => i.tag === '교과').map((i) => i.id)).toEqual(['os']);
    expect(s.otherOnly?.map((x) => x.id)).toEqual(['prob']);
    expect(plan.semesters[3].items.find((i) => i.id === 'capstone')).toBeTruthy();
  });
  it('비교과: 실제 프로그램 ID를 유지하고 공통 활동과 대안을 구분한다', () => {
    const acts = plan.semesters[0].items.filter((i) => i.tag === '비교과');
    expect(acts[0]).toMatchObject({ id: 'P01', shared: true, name: ACTIVITY_BY_ID.P01.name });
    expect(acts[1]).toMatchObject({ id: 'P09', shared: false });
    expect(acts[1].alt?.id).toBe('P17');
  });
  it('개설 안내는 다음 학기부터, 미개설 과목이 있을 때만 코드가 계산한다', () => {
    expect(plan.semesters[0].offerNotice).toBeUndefined();
    const ids = ['db', 'web', 'os', 'net', 'capstone', 'ml', 'prob'];
    for (const s of plan.semesters.slice(1)) {
      const has = s.items.some((i) => i.kind === 'course' && COURSE_BY_ID[i.id].offered !== 'confirmed') || (s.otherOnly ?? []).some((x) => COURSE_BY_ID[x.id].offered !== 'confirmed') || s.items.some((i) => i.alt && i.kind === 'course' && COURSE_BY_ID[i.alt.id].offered !== 'confirmed');
      expect(!!s.offerNotice, `${s.term} (${ids.length})`).toBe(has);
    }
  });
  it('선수과목 안내: 이수·이전 학기에 없을 때만, 같은 학기 과목은 선수로 치지 않는다', () => {
    const withPre = Object.values(COURSE_BY_ID).find((c) => c.pre?.length)!;
    const pre = withPre.pre![0];
    const v: AiStageViews = { select: sel, paths: { industry: pv('industry', [[pre, withPre.id], [], [], []]), grad: pv('grad', [[pre], [], [], []]) }, details: {} };
    const p1 = buildAiSeniorPlan(result('J'), [], v);
    expect(p1.semesters[0].items.find((i) => i.id === withPre.id)!.prereqNotice).toBe(prereqNoticeText(withPre.pre!.map((x) => COURSE_BY_ID[x]?.name ?? x)));
    const v2: AiStageViews = { select: sel, paths: { industry: pv('industry', [[pre], [withPre.id], [], []]), grad: pv('grad', [[pre], [], [], []]) }, details: {} };
    const p2 = buildAiSeniorPlan(result('J'), [], v2);
    const unmet = withPre.pre!.filter((x) => x !== pre);
    expect(!!p2.semesters[1].items.find((i) => i.id === withPre.id)!.prereqNotice).toBe(unmet.length > 0);
    const p3 = buildAiSeniorPlan(result('J'), withPre.pre!, v2);
    expect(p3.semesters[1].items.find((i) => i.id === withPre.id)!.prereqNotice).toBeUndefined();
  });
  it('G 이면 대학원생이 메인이고 현직자가 대안', () => {
    const p = buildAiSeniorPlan(result('G'), ['ds'], views);
    expect(p.main).toBe('grad');
    expect(p.semesters[0].items.find((i) => i.id === 'ml')!.alt?.id).toBe('web');
  });
  it('mergeAiPlan: 채팅으로 바뀐 학기는 유지한다', () => {
    const edited = { ...plan, semesters: plan.semesters.map((s) => (s.term === '3-2' ? { ...s, title: '바꿈' } : s)) };
    const merged = mergeAiPlan(edited, plan, new Set(['3-2']));
    expect(merged.semesters[1].title).toBe('바꿈');
    expect(merged.semesters[0].title).toBe(plan.semesters[0].title);
  });
});

import { aiCourseRecs } from './aiPlan';
describe('aiCourseRecs (교과목 가이드)', () => {
  it('AI 1차 선택을 core→support→explore 순으로, 이수 과목은 빼고, 선수 상태를 붙인다', () => {
    const recs = aiCourseRecs(
      { courses: [
        { id: 'net', fit_reason: 'b', priority: 'support' },
        { id: 'os', fit_reason: 'a', priority: 'core' },
        { id: 'ds', fit_reason: 'x', priority: 'core' },
        { id: 'zzz_none', fit_reason: 'y', priority: 'core' },
      ] },
      ['ds'],
    );
    expect(recs.map((x) => x.course.id)).toEqual(['os', 'net']);
    expect(recs[0]).toMatchObject({ rank: 1, why: 'a', priority: 'core' });
    for (const p of recs[1].pre) expect(p.status).toBe(p.id === 'ds' ? 'taken' : p.id === 'os' ? 'listed' : 'missing');
    expect(recs[1].pre.map((p) => p.id)).toEqual(COURSE_BY_ID.net.pre ?? []);
  });
});

describe('finishPath', () => {
  const flat = (v: PlanView) => v.semesters.flatMap((s) => s.courses);
  const taken = ['cprog', 'ds', 'sysprog', 'algo'];
  it('24학번의 안 들은 기초필수를 넣고, 23학번에는 넣지 않는다', () => {
    expect(flat(finishPath(pv('industry', [['db', 'os'], ['net']]), { entryYear: 24, taken }))).toContain('arch');
    expect(flat(finishPath(pv('industry', [['db', 'os'], ['net']]), { entryYear: 23, taken }))).not.toContain('arch');
  });
  it('이미 들은 기초필수는 넣지 않고, 한 학기에 3과목을 넘기지 않는다', () => {
    const full = pv('industry', [['db', 'os', 'ml'], ['net', 'se', 'web'], ['hci', 'vis', 'dist'], ['capstone', 'mobile', 'graphics']]);
    const out = finishPath(full, { entryYear: 24, taken });
    expect(flat(out)).toContain('arch');
    expect(out.semesters.every((s) => s.courses.length <= 3)).toBe(true);
    expect(flat(finishPath(full, { entryYear: 24, taken: [...taken, 'arch'] }))).toEqual(flat(full));
  });
  it('하트를 누른 과목은 넣고 넘긴 과목은 뺀다', () => {
    const out = flat(finishPath(pv('industry', [['db'], ['net']]), { entryYear: 23, taken, liked: ['os'], passed: ['net', 'arch'] }));
    expect(out).toContain('os');
    expect(out).not.toContain('net');
  });
  it('선이수가 뒤 학기에 있으면 자리를 바꾼다', () => {
    const c = Object.values(COURSE_BY_ID).find((x) => x.pre?.some((p) => COURSE_BY_ID[p]?.offered === 'confirmed' && COURSE_BY_ID[p].term <= '3-1' && !taken.includes(p)) && x.term <= '3-1')!;
    const pre = c.pre!.find((p) => !taken.includes(p) && COURSE_BY_ID[p].offered === 'confirmed')!;
    const out = finishPath(pv('industry', [[c.id], [pre]]), { entryYear: 23, taken });
    expect(out.semesters[0].courses).toEqual([pre]);
    expect(out.semesters[1].courses).toEqual([c.id]);
  });
});

describe('dropActs', () => {
  const v: AiStageViews = {
    select: sel,
    paths: { industry: pv('industry', [['db']]), grad: pv('grad', [['db']]) },
    details: { '3-1': detail('3-1', [], ['P03', 'P08'], ['P09', 'P03']), '3-2': detail('3-2', [], ['P01'], ['P03']) },
  };
  const shown = (finished: string[], passed: string[] = []) =>
    dropActs(buildAiSeniorPlan(result('J'), [], v), finished, passed).semesters.flatMap((s) => [...s.items.flatMap((i) => [i.id, i.alt?.id]), ...(s.otherOnly ?? []).map((x) => x.id)]);
  it('완료한 프로그램만 제외한다', () => {
    expect(shown(['P03'])).not.toContain('P03');
    expect(shown(['P02'])).toContain('P03');
  });
  it('별로라고 한 활동은 뺀다', () => {
    expect(shown([], ['P08'])).not.toContain('P08');
    expect(shown([], ['P08'])).toContain('P01');
  });
});

describe('finishActs', () => {
  const v: AiStageViews = {
    select: sel,
    paths: {
      industry: pv('industry', [['db'], ['os'], ['net'], []]),
      grad: pv('grad', [['db'], ['os'], ['net'], []]),
    },
    details: Object.fromEntries(
      ['3-1', '3-2', '4-1', '4-2'].map(t =>
        [t, detail(t, [], ['P02', 'P08'], ['P02', 'P08'])]
      )
    ),
  };

  const finish = (views: AiStageViews, taken: string[] = []) =>
    finishActs(
      buildAiSeniorPlan(result('J'), taken, views),
      { app: 'S' },
      { entryYear: 24, taken, doneActs: [] }
    );

  const activities = (plan: ReturnType<typeof finish>) =>
    plan.semesters.flatMap(s =>
      s.items.filter(i => i.kind === 'activity')
    );

  it('AI가 작성한 프로그램 추천 이유를 보존한다', () => {
    const d = detail('3-2', [], ['P07'], []);
    d.activities.industry[0].purpose = '교과와 연구 활동을 연결해요.';
    const out = finish({ ...v, details: { '3-2': d } });
    expect(activities(out)[0].why).toBe(d.activities.industry[0].purpose);
  });

  it('프로그램을 임의의 다른 학기로 옮기지 않는다', () => {
    const out = finish({
      ...v,
      details: { '3-1': detail('3-1', [], ['P07'], []) },
    });
    expect(activities(out).map(i => i.key)).toEqual(['3-1:P07']);
  });

  it('반복된 프로그램은 최초 추천만 남긴다', () => {
    expect(activities(finish(v)).map(i => i.id)).toEqual(['P02', 'P08']);
  });

  it('AI가 추천하지 않은 프로그램을 강제 삽입하지 않는다', () => {
    expect(activities(finish({ ...v, details: {} }))).toEqual([]);
  });

  it('졸업 요건 완료 여부와 실제 프로그램 추천을 구분한다', () => {
    expect(
      activities(finish(v, ['req_intern', 'req_sanhak']))
        .map(i => i.id)
    ).toEqual(['P02', 'P08']);
  });
});

describe('선배에게 보내는 학사 자료', () => {
  const s = { ...initialState(), profile: { entryYear: 24, grade: 3, semester: 1 as const }, taken: ['cprog', 'ds', 'sysprog', 'algo', 'db'] };
  const plan = buildAiSeniorPlan(result('J'), s.taken, { select: sel, paths: { industry: pv('industry', [['os'], ['net']]), grad: pv('grad', [['ml'], ['net']]) }, details: {} });
  it('남은 기초필수와 과목 수, 선이수, 개설을 담는다', () => {
    const t = seniorFacts(s, plan, '컴퓨터구조개론 미뤄도 돼요?');
    expect(t).toContain('컴퓨터구조개론 안 들음');
    expect(t).toMatch(/전공코어 \(기초필수 제외\): 3과목 중 1과목 이수, 2과목 남음/);
    expect(t).toContain('자료구조개론(이수)');
    expect(t).not.toContain('undefined');
    expect(t.length).toBeLessThan(20000);
  });
  it('질문에 나온 과목을 찾고, 이미 들은 과목은 바꿀 후보에서 뺀다', () => {
    expect(mentioned('이번에 컴퓨터구조 들어도 되나요').map((c) => c.id)).toContain('arch');
    const ids = Object.values(candidates({ plan, result: result('J'), text: '컴퓨터구조로 바꾸고 싶어요' }, s.taken)).flat().map((r) => r.id);
    expect(ids).toContain('arch');
    expect(ids).not.toContain('db');
  });
  it('강의계획서가 없는 일반 질문에도 범위 지침과 기준 학기를 보존한다', () => {
    const t = seniorFacts(s, plan, '정보보호가 뭐야?');
    expect(t).toContain('일반적인 소프트웨어 개념·학습법·직무·진로 질문은 강의계획서가 없어도 답한다');
    expect(t).toContain('개설 여부 미확인과 미개설을 구분');
    expect(t).toContain('개설 자료는 2026년 2학기');
  });
});

describe('fillPath: 졸업 학기까지 늘리고 전공 요건을 채운다', () => {
  const T = ['1-1', '1-2', '2-1', '2-2', '3-1', '3-2', '4-1', '4-2'];
  const ids = (p: PlanView) => p.semesters.flatMap((s) => s.courses);
  const make = (entryYear: number, start: string, taken: string[], passed: string[] = []) => {
    const terms = T.slice(T.indexOf(start));
    const path: PlanView = { persona: 'industry', goal: '', dropped: [], semesters: terms.slice(0, 4).map((term) => ({ term, intent: '', note: '', courses: [] })) };
    const out = fillPath(finishPath(extendPath(path, terms), { entryYear, taken, passed }), { entryYear, taken, passed, field: 'W' });
    return { out, g: gradStatus([...taken, ...ids(out)], entryYear) };
  };
  for (const [year, start, taken] of [
    [24, '1-1', []],
    [24, '3-1', ['cprog', 'cppprog', 'ds', 'sysprog', 'algo']],
    [24, '3-2', ['ds', 'sysprog', 'algo', 'db']],
    [23, '2-1', ['cprog', 'ds']],
    [21, '3-1', ['ds', 'sysprog', 'algo', 'arch', 'db']],
  ] as [number, string, string[]][])
    it(`${year}학번 ${start}`, () => {
      const { out, g } = make(year, start, taken);
      expect(out.semesters.map((s) => s.term)).toEqual(T.slice(T.indexOf(start)));
      for (const k of ['basics', 'core', 'adv', 'tenK'] as const) expect([k, g[k].done]).toEqual([k, g[k].total]);
      expect(new Set(ids(out)).size).toBe(ids(out).length);
      out.semesters.forEach((s, i) => {
        expect(s.courses.length).toBeLessThanOrEqual(5);
        for (const id of s.courses) {
          expect(COURSE_BY_ID[id].term <= s.term).toBe(true);
          if (i === 0) expect(COURSE_BY_ID[id].offered).toBe('confirmed');
          for (const pre of COURSE_BY_ID[id].pre ?? []) expect([id, out.semesters.slice(i).some((x) => x.courses.includes(pre))]).toEqual([id, false]);
        }
      });
    });
  it('넘긴 과목은 넣지 않는다', () => {
    expect(ids(make(24, '1-1', [], ['hci', 'graphics']).out)).not.toContain('hci');
  });
});
