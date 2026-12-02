// AI 추천(Edge 단계 결과) -> 웹 SeniorPlan 변환. 순수 함수.
// Edge 는 웹 slug 로 된 view 만 돌려준다. 여기서 두 선배의 경로를 하나의 학기 카드(공통/선배별/상대 선배 대안)로 합치고,
// AI 출력에 없는 값(제목·개설 안내·선수과목 안내)은 코드로 계산한다.
import { ACTIVITY_BY_ID, COURSE_BY_ID, finishedReqs, gradReqFor, type ActCat } from '../data/catalog';
import { getGraduationRequirement } from '../data/graduation';
import type { Persona } from '../data/profiles';
import { prereqNoticeText, semesterTitle, termLabel, type CourseRec, type PlanItem, type PreStatus, type Ref, type SemesterPlan, type SeniorPlan } from './plan';
import type { Result } from './scoring';

export interface SelectView {
  courses: { id: string; fit_reason: string; priority: string }[];
}
export interface PlanView {
  persona: Persona;
  goal: string;
  semesters: { term: string; intent: string; note: string; courses: string[] }[];
  dropped: { term: string; id: string; reason: string }[];
}
export interface ActView {
  id: string;
  name: string;
  priority: string;
  purpose: string;
}
export interface ExplainView {
  term: string;
  summary: string;
  difference: string;
  courses: { persona: Persona; id: string; why_course: string; why_you: string; why_now: string }[];
  activities: Record<Persona, ActView[]>;
}
export interface AiStageViews {
  select: SelectView;
  paths: Record<Persona, PlanView>;
  details: Record<string, ExplainView | undefined>;
}

/** AI 비교과 id -> 웹 비교과 slug. 대응이 없는 것(STUDY, SEMINAR, INTERN, TEAM)은 AI 이름·설명을 그대로 쓴다. */
export const ACT_TO_WEB: Record<string, string> = {
  ACT_HACK: 'hackathon',
  ACT_OSS: 'oss_contrib',
  ACT_PROJECT: 'toy',
  ACT_CTF: 'ctf',
  ACT_URP: 'intern_lab',
  ACT_PAPER: 'paper_repro',
};

const trimEnd = (s: string) => s.replace(/\s+$/, '');

const PRIORITY_ORDER: Record<string, number> = { core: 0, support: 1, explore: 2 };

/** 교과목 가이드용: AI 1차 선택 결과를 추천 순위 목록으로 (core → support → explore, 같은 등급은 AI 순서 유지) */
export function aiCourseRecs(select: SelectView, takenIds: string[]): (CourseRec & { why: string; priority: string })[] {
  const taken = new Set(takenIds);
  const picked = select.courses
    .map((x, i) => ({ ...x, i, course: COURSE_BY_ID[x.id] }))
    .filter((x) => x.course && !taken.has(x.id))
    .sort((a, b) => (PRIORITY_ORDER[a.priority] ?? 9) - (PRIORITY_ORDER[b.priority] ?? 9) || a.i - b.i);
  const ids = picked.map((x) => x.id);
  return picked.map((x, i) => ({
    course: x.course,
    rank: i + 1,
    why: x.fit_reason,
    priority: x.priority,
    pre: (x.course.pre ?? []).map((id) => {
      const j = ids.indexOf(id);
      return { id, name: COURSE_BY_ID[id]?.name ?? id, status: taken.has(id) ? 'taken' : j >= 0 ? 'listed' : 'missing', rank: j >= 0 ? j + 1 : undefined } as PreStatus;
    }),
  }));
}

const MAX_PER_TERM = 3;

/**
 * AI 가 짠 경로를 코드로 마무리한다.
 *  - 넘긴 과목은 뺀다 (기초필수는 남긴다)
 *  - 안 들은 기초필수와 하트를 누른 과목이 빠져 있으면 넣는다
 *  - 선이수가 뒤 학기에 있으면 두 과목의 자리를 바꾼다
 * 권장 학기보다 이르게 두지 않고, 첫 학기에는 개설이 확인된 과목만 두는 규칙은 서버와 같다.
 */
export function finishPath(path: PlanView, opts: { entryYear: number; taken: string[]; liked?: string[]; passed?: string[] }): PlanView {
  const basics = gradReqFor(opts.entryYear).basics;
  const must = (id: string) => basics.includes(id);
  const terms = path.semesters.map((s) => s.term);
  const slots = path.semesters.map((s) => s.courses.filter((id) => must(id) || !opts.passed?.includes(id)));
  const can = (id: string, ti: number) => {
    const c = COURSE_BY_ID[id];
    return !!c && !c.excludeFromRec && c.term <= terms[ti] && (ti > 0 || c.offered === 'confirmed');
  };
  const missing = (ids: string[]) => ids.filter((id) => !opts.taken.includes(id) && !slots.flat().includes(id));
  for (const id of missing(basics)) {
    const open = slots.findIndex((s, ti) => can(id, ti) && s.length < MAX_PER_TERM);
    if (open >= 0) {
      slots[open].unshift(id);
      continue;
    }
    // 자리가 없으면 꼭 들어야 하는 과목이 아닌 것과 바꾼다
    const ti = slots.findIndex((s, i) => can(id, i) && s.some((x) => !must(x)));
    if (ti < 0) continue;
    slots[ti].splice(slots[ti].map(must).lastIndexOf(false), 1);
    slots[ti].unshift(id);
  }
  for (const id of missing(opts.liked ?? [])) {
    const open = slots.findIndex((s, ti) => can(id, ti) && s.length < MAX_PER_TERM);
    if (open >= 0) slots[open].push(id);
  }
  for (let i = 0; i < slots.length; i++)
    for (let a = 0; a < slots[i].length; a++)
      for (const pre of COURSE_BY_ID[slots[i][a]]?.pre ?? []) {
        const j = slots.findIndex((s, k) => k > i && s.includes(pre));
        if (j < 0 || !can(pre, i)) continue;
        slots[j][slots[j].indexOf(pre)] = slots[i][a];
        slots[i][a] = pre;
        break;
      }
  return { ...path, semesters: path.semesters.map((s, i) => ({ ...s, courses: slots[i] })) };
}

/** 학기마다 되풀이된 활동은 처음 것만 남기고, 아직 안 한 졸업 요건(인턴십·산학협력)이 없으면 넣는다. 하트를 누른 활동은 건드리지 않는다 */
export function finishActs(plan: SeniorPlan, r: Pick<Result, 'app'>, opts: { entryYear: number; taken: string[]; doneActs: string[] }): SeniorPlan {
  const seen = new Set<string>();
  const semesters = plan.semesters.map((s) => ({
    ...s,
    items: s.items.filter((i) => {
      if (i.kind !== 'activity') return true;
      if (seen.has(i.id)) return false;
      seen.add(i.id);
      return true;
    }),
  }));
  const doneCats = finishedReqs(opts.taken, opts.doneActs).map((id) => ACTIVITY_BY_ID[id].cat);
  // 설명이 학기마다 따로 도착해도 자리가 옮겨 다니지 않게, 넣을 학기는 학기 순서로만 정한다
  const add = (cat: ActCat, id: string, s: SemesterPlan | undefined) => {
    const same = (i: PlanItem) => ACTIVITY_BY_ID[i.id]?.cat === cat;
    if (!s || doneCats.includes(cat) || semesters.some((x) => x.items.some((i) => same(i) && i.liked))) return;
    for (const x of semesters) x.items = x.items.filter((i) => !same(i));
    const acts = (x: SemesterPlan) => x.items.filter((i) => i.kind === 'activity').length;
    const a = ACTIVITY_BY_ID[id];
    const item: PlanItem = { kind: 'activity', id, name: a.name, why: a.why, key: `${s.term}:${id}`, tag: '비교과', shared: false };
    const free = s.items.map((i) => i.kind === 'activity' && !i.liked && !ACTIVITY_BY_ID[i.id]?.tags.includes('졸업 요건')).lastIndexOf(true);
    if (acts(s) >= 2 && free >= 0) s.items[free] = item;
    else s.items.push(item);
  };
  const early = semesters.length > 1 ? semesters.slice(0, -1) : semesters;
  add('industry', r.app === 'M' ? 'sanhak_free' : 'sanhak_co', semesters.find((s) => s.term.startsWith('4')));
  if (getGraduationRequirement(opts.entryYear)?.internshipRequired) add('intern', plan.main === 'industry' ? 'intern_co' : 'intern_lab', early.filter((s) => !s.term.startsWith('4')).pop() ?? early[0]);
  return { ...plan, semesters };
}

export function buildAiSeniorPlan(r: Result, taken: string[], views: AiStageViews): SeniorPlan {
  const main: Persona = r.car === 'J' ? 'industry' : 'grad';
  const other: Persona = main === 'industry' ? 'grad' : 'industry';
  const terms = views.paths[main].semesters.map((s) => s.term);
  const fit = new Map(views.select.courses.map((c) => [c.id, c.fit_reason]));
  const done: Record<Persona, Set<string>> = { industry: new Set(taken), grad: new Set(taken) };

  const why = (p: Persona, id: string, term: string) => {
    const x = views.details[term]?.courses.find((c) => c.persona === p && c.id === id);
    if (x) return [x.why_course, x.why_you, x.why_now].map(trimEnd).join(' ');
    const c = COURSE_BY_ID[id];
    return fit.get(id) ?? (c ? `${trimEnd(c.why)}${c.cat === '전공코어 기초필수' ? ' 기초필수라 졸업 전에 들어야 해요.' : ''}` : '');
  };
  const courseRef = (p: Persona, id: string, term: string): Ref => {
    const c = COURSE_BY_ID[id];
    const miss = (c?.pre ?? []).filter((x) => !done[p].has(x)).map((x) => COURSE_BY_ID[x]?.name ?? x);
    return { kind: 'course', id, name: c?.name ?? id, why: why(p, id, term), ...(miss.length ? { prereqNotice: prereqNoticeText(miss) } : {}) };
  };
  const actRef = (a: ActView): Ref => {
    const webId = ACT_TO_WEB[a.id] ?? a.id;
    return { kind: 'activity', id: webId, name: ACTIVITY_BY_ID[webId]?.name ?? a.name, why: a.purpose };
  };

  const semesters: SemesterPlan[] = terms.map((term, ti) => {
    const mainIds = views.paths[main].semesters[ti].courses;
    const otherIds = views.paths[other].semesters[ti].courses;
    const otherOnlyIds = otherIds.filter((id) => !mainIds.includes(id));
    const items: PlanItem[] = [];
    const leftovers: Ref[] = [];

    // 선수과목 안내는 이 학기 과목을 done 에 넣기 전에 계산한다 (같은 학기 과목은 선수과목으로 치지 않음)
    const pending = [...otherOnlyIds];
    for (const id of mainIds) {
      const shared = otherIds.includes(id);
      const whyNow = views.details[term]?.courses.find((c) => c.persona === main && c.id === id)?.why_now;
      const item: PlanItem = { ...courseRef(main, id, term), key: `${term}:${id}`, tag: '교과', shared, ...(whyNow ? { whyNow: trimEnd(whyNow) } : {}) };
      if (!shared && pending.length) item.alt = courseRef(other, pending.shift()!, term);
      items.push(item);
    }
    for (const id of pending) leftovers.push(courseRef(other, id, term));

    // 비교과: 두 선배가 같은 활동이면 공통, 다르면 순서대로 짝지어 상대 선배 대안으로
    const det = views.details[term];
    if (det) {
      const mainActs = det.activities[main].map(actRef);
      const otherActs = det.activities[other].map(actRef);
      const left = otherActs.filter((a) => !mainActs.some((m) => m.id === a.id));
      for (const m of mainActs) {
        const shared = otherActs.some((o) => o.id === m.id);
        const item: PlanItem = { ...m, key: `${term}:${m.id}`, tag: '비교과', shared };
        if (!shared && left.length) item.alt = left.shift();
        items.push(item);
      }
      leftovers.push(...left);
    }

    mainIds.forEach((id) => done[main].add(id));
    otherIds.forEach((id) => done[other].add(id));

    const every = [...mainIds, ...otherIds];
    const offerNotice = ti > 0 && every.some((id) => COURSE_BY_ID[id] && COURSE_BY_ID[id].offered !== 'confirmed');
    return {
      term,
      label: termLabel(term),
      title: semesterTitle(main, ti, terms.length, r.field),
      items,
      ...(offerNotice ? { offerNotice: true } : {}),
      summary: det?.summary ?? views.paths[main].semesters[ti].intent,
      ...(det?.difference ? { difference: det.difference } : {}),
      ...(leftovers.length ? { otherOnly: leftovers } : {}),
    };
  });
  return { source: 'ai', main, semesters };
}

/** 이미 채팅으로 바뀐 학기는 건드리지 않고, 나머지 학기만 새 플랜 값으로 바꾼다 (상세 설명이 뒤늦게 도착해 합칠 때 쓴다) */
export function mergeAiPlan(current: SeniorPlan, next: SeniorPlan, changedTerms: Set<string>): SeniorPlan {
  return { ...next, semesters: next.semesters.map((s) => (changedTerms.has(s.term) ? (current.semesters.find((c) => c.term === s.term) ?? s) : s)) };
}
