// 규칙 엔진: 과목·활동을 고르고 학기에 배치한다. LLM은 여기서 고른 것만 설명한다.
import { ACTIVITY_BY_ID, COURSES, COURSE_BY_ID, gradReqFor, type Activity, type Course, type Term } from '../data/catalog';
import { getGraduationRequirement } from '../data/graduation';
import { FIELDS, type Persona } from '../data/profiles';
import type { Result } from './scoring';

export interface Profile {
  entryYear: number;
  /** 5 = 5학년 이상 */
  grade: number;
  semester: 1 | 2;
}

const TERMS: Term[] = ['1-1', '1-2', '2-1', '2-2', '3-1', '3-2', '4-1', '4-2'];
export const termIndex = (t: string) => TERMS.indexOf(t as Term);
export const termLabel = (t: string) => `${t[0]}학년 ${t[2]}학기`;

export function currentTerm(p: Profile): Term {
  if (p.grade >= 5) return '4-2';
  return `${p.grade}-${p.semester}` as Term;
}

// ───────────────────────── 12 교과 가이드 ─────────────────────────

export interface PreStatus {
  id: string;
  name: string;
  status: 'taken' | 'listed' | 'missing';
  rank?: number;
}
export interface CourseRec {
  course: Course;
  rank: number;
  pre: PreStatus[];
}

function courseScore(c: Course, r: Result, taken: Set<string>, coreLeft: number, tenKLeft: number, coreCats: string[] = ['전공코어']) {
  let s = 0;
  if (c.cat === '전공코어 기초필수') s += 100;
  if (coreCats.includes(c.cat) && c.cat !== '전공코어 기초필수' && coreLeft > 0) s += 18 + (c.field === r.field ? 8 : 0);
  if (c.tenK && tenKLeft > 0) s += 8;
  if (c.field === r.field) {
    if (c.subs?.some((x) => r.tags.includes(x))) s += 16;
    else if (c.subs?.includes('공통')) s += 18;
    else s += 4;
  }
  if (c.theory && r.car === 'G') s += 6;
  if (c.lean === r.car) s += 4;
  const roleBoost: Record<string, string[]> = { K: ['db', 'os', 'net', 'db_proj', 'dist'], U: ['web', 'mobile', 'hci', 'graphics'], P: ['se', 'hci', 'bigdata', 'vis'] };
  if (roleBoost[r.role1]?.includes(c.id)) s += 5;
  if (c.id === 'capstone') s += 6;
  // 선수과목을 하나도 안 들었으면 살짝 뒤로
  if (c.pre?.some((p) => !taken.has(p))) s -= 3;
  return s;
}

export function recommendCourses(r: Result, takenIds: string[], profile: Profile, n = 10): CourseRec[] {
  const taken = new Set(takenIds);
  const req = gradReqFor(profile.entryYear);
  const coreLeft = Math.max(0, req.coreNeed - COURSES.filter((c) => req.coreCats.includes(c.cat) && taken.has(c.id)).length);
  const tenKLeft = Math.max(0, req.tenKNeed - COURSES.filter((c) => c.tenK && taken.has(c.id)).length);
  const now = termIndex(currentTerm(profile));
  const pool = COURSES.filter((c) => !taken.has(c.id) && (c.cat === '전공코어 기초필수' || termIndex(c.term) >= Math.min(now, 4)));
  const ranked = pool
    .map((c) => ({ c, s: courseScore(c, r, taken, coreLeft, tenKLeft, req.coreCats) }))
    .sort((a, b) => b.s - a.s || termIndex(a.c.term) - termIndex(b.c.term))
    .slice(0, n)
    .map((x) => x.c);

  // 선수과목이 목록에 있으면 그 과목보다 앞에 오도록
  const list = [...ranked];
  for (let guard = 0; guard < 20; guard++) {
    let moved = false;
    for (let i = 0; i < list.length; i++) {
      for (const p of list[i].pre ?? []) {
        const j = list.findIndex((x) => x.id === p);
        if (j > i) {
          const [pc] = list.splice(j, 1);
          list.splice(i, 0, pc);
          moved = true;
          break;
        }
      }
      if (moved) break;
    }
    if (!moved) break;
  }
  return list.map((course, i) => ({
    course,
    rank: i + 1,
    pre: (course.pre ?? []).map((id) => {
      const j = list.findIndex((x) => x.id === id);
      return {
        id,
        name: COURSE_BY_ID[id]?.name ?? id,
        status: taken.has(id) ? 'taken' : j >= 0 ? 'listed' : 'missing',
        rank: j >= 0 ? j + 1 : undefined,
      } as PreStatus;
    }),
  }));
}

/** 학번별 졸업요건 충족현황 (교과 가이드 화면). 24학번 전은 기초필수를 따로 세지 않고 전공코어에 넣어 센다 */
export function gradStatus(takenIds: string[], entryYear = 24) {
  const taken = new Set(takenIds);
  const req = gradReqFor(entryYear);
  const isCore = (c: Course) => req.coreCats.includes(c.cat);
  return {
    basics: { done: req.basics.filter((id) => taken.has(id)).length, total: req.basics.length },
    core: { done: Math.min(req.coreNeed, COURSES.filter((c) => isCore(c) && taken.has(c.id)).length), total: req.coreNeed, of: COURSES.filter(isCore).length },
    tenK: { done: Math.min(req.tenKNeed, COURSES.filter((c) => c.tenK && taken.has(c.id)).length), total: req.tenKNeed, of: COURSES.filter((c) => c.tenK).length },
    adv: { done: Math.min(req.advNeed, COURSES.filter((c) => c.cat === '전공심화' && taken.has(c.id)).length), total: req.advNeed },
  };
}

// ───────────────────────── 13 비교과 ─────────────────────────

export function recommendActivities(r: Result, skip: string[] = [], n = 4): Activity[] {
  const score = (a: Activity) =>
    (a.ms === r.app ? 3 : a.ms ? -2 : 0) + (a.jg === r.car ? 3 : a.jg ? -3 : 0) + (a.field ? (a.field === r.field ? 4 : -9) : 0);
  return Object.values(ACTIVITY_BY_ID)
    .filter((a) => !a.kind.includes('졸업 요건') && !skip.includes(a.id))
    .map((a) => ({ a, s: score(a) }))
    .filter((x) => x.s > 0)
    .sort((x, y) => y.s - x.s)
    .slice(0, n)
    .map((x) => x.a);
}

/**
 * 하트를 누른 비교과를 학기 플랜에 먼저 넣는다 (규칙 엔진 · AI 플랜 공용).
 * 산학협력은 4학년부터, 나머지는 앞 학기부터 채우고, 이미 들어 있으면 표시만 한다.
 */
/** 학기마다 든 과목과 활동이 같은지 (이유 글은 보지 않는다) */
export const samePlan = (a: SeniorPlan, b: SeniorPlan) => {
  const keys = (p: SeniorPlan) => p.semesters.map((s) => s.items.map((i) => i.key).join()).join('|');
  return keys(a) === keys(b);
};

export function applyLikes(plan: SeniorPlan, liked: string[]): SeniorPlan {
  const acts = liked.map((id) => ACTIVITY_BY_ID[id]).filter(Boolean);
  if (!acts.length) return plan;
  const semesters = plan.semesters.map((s) => ({ ...s, items: s.items.map((i) => (i.kind === 'activity' && liked.includes(i.id) ? { ...i, liked: true } : i)) }));
  for (const a of acts) {
    if (semesters.some((s) => s.items.some((i) => i.id === a.id))) continue;
    const open = (s: SemesterPlan) => s.items.filter((i) => i.kind === 'activity').every((i) => !i.liked);
    const fit = semesters.filter((s) => a.cat !== 'industry' || s.term.startsWith('4'));
    const s = fit.find(open) ?? fit[fit.length - 1];
    if (!s) continue;
    const item: PlanItem = { ...actRef(a.id), key: `${s.term}:${a.id}`, tag: '비교과', liked: true, ...(plan.source === 'ai' ? { shared: false } : {}) };
    const at = s.items.findIndex((i) => i.kind === 'activity' && !i.liked);
    if (at >= 0) s.items[at] = item;
    else s.items.push(item);
  }
  return { ...plan, semesters };
}

// ───────────────────────── 15·17 두 선배 플랜 ─────────────────────────

// 안내 문구는 Edge(AI 후처리)와 공유하는 한 곳에서 가져온다.
export { OFFER_UNCERTAIN_NOTICE, prereqNoticeText } from '../../supabase/functions/_shared/notices';
import { prereqNoticeText } from '../../supabase/functions/_shared/notices';

export interface Ref {
  kind: 'course' | 'activity';
  id: string;
  name: string;
  why: string;
  /** 선수과목을 안 들었고 같은 플랜의 더 이른 학기에도 없을 때만 (추천에서 빼지는 않는다) */
  prereqNotice?: string;
}
export interface PlanItem extends Ref {
  key: string;
  tag: '교과' | '비교과';
  /** 다른 선배가 이 자리에 다르게 추천한 것 */
  alt?: Ref;
  /** AI 플랜 전용: 두 선배가 함께 추천한 항목이면 true, 한 선배만 추천했으면 false. 없으면(규칙 엔진) alt 가 없는 항목을 공통으로 본다 */
  shared?: boolean;
  /** 비교과 화면에서 하트를 누른 활동 */
  liked?: boolean;
  /** 졸업요건 과목 수를 맞추려고 넣은 과목이면 그 구분 이름 */
  fills?: string;
  /** AI 플랜 전용: 이 학기에 둔 이유 (why 안의 시기 설명만) */
  whyNow?: string;
}
export interface SemesterPlan {
  term: string;
  label: string;
  title: string;
  items: PlanItem[];
  /** true 면 OFFER_UNCERTAIN_NOTICE 를 학기 카드에 한 번 보여 준다 (현재 학기 이후, 개설 확인 안 된 과목이 있을 때) */
  offerNotice?: boolean;
  /** AI 플랜 전용: 이 학기 요약과 두 선배 차이 요약 (규칙 엔진 플랜에는 없다) */
  summary?: string;
  difference?: string;
  /** AI 플랜 전용: 다른 선배가 추천했지만 이 학기 카드에 짝지을 자리가 없는 항목 */
  otherOnly?: Ref[];
}
export interface SeniorPlan {
  /** 어떻게 만든 플랜인지 (없으면 규칙 엔진) */
  source?: 'ai' | 'rules';
  main: Persona;
  semesters: SemesterPlan[];
}

export function planTerms(p: Profile, max = 4): string[] {
  if (p.grade >= 5) return ['4-2'];
  const i = termIndex(currentTerm(p));
  return TERMS.slice(i, Math.min(TERMS.length, i + max));
}

/** AI 추천은 현재 학기가 아닌 다음 정규 학기부터 시작한다. */
export function recommendationTerms(p: Profile, max = 4): string[] {
  if (p.grade >= 5) return [];
  const i = termIndex(currentTerm(p)) + 1;
  return TERMS.slice(i, Math.min(TERMS.length, i + max));
}

/** 받침에 맞춰 "로/으로"를 붙인다 */
export function withRo(word: string) {
  const ch = word.charCodeAt(word.length - 1);
  if (ch < 0xac00 || ch > 0xd7a3) return `${word}로`;
  const jong = (ch - 0xac00) % 28;
  return jong === 0 || jong === 8 ? `${word}로` : `${word}으로`;
}

const courseRef = (c: Course): Ref => ({ kind: 'course', id: c.id, name: c.name, why: c.why });
const actRef = (id: string): Ref => {
  const a = ACTIVITY_BY_ID[id];
  return { kind: 'activity', id: a.id, name: a.name, why: a.why };
};

function activitySeq(r: Result, persona: Persona): { main: string; alt?: string }[] {
  const entry =
    r.field === 'A' ? 'ai_intro_comp' : r.field === 'X' ? 'ctf' : r.field === 'S' && r.app === 'M' ? 'maker' : r.app === 'M' ? 'hackathon' : 'oss_contrib';
  const sanhak = r.app === 'M' ? 'sanhak_free' : 'sanhak_co';
  if (persona === 'industry') {
    return [
      { main: entry },
      { main: 'toy' },
      { main: 'intern_co', alt: 'intern_lab' },
      { main: sanhak },
    ];
  }
  return [
    { main: entry },
    { main: r.app === 'M' ? 'research_club' : 'paper_repro' },
    { main: 'intern_lab', alt: 'intern_co' },
    { main: 'paper_contest' },
  ];
}

const FIRST = ['대학 공부에 적응하는 학기', '프로그래밍 기초를 다지는 학기', '전공 기초를 시작하는 학기', '전공 기초를 마무리하는 학기'];
/** 1-1 부터 4-2 까지 학기마다 하나씩 */
export const TITLES: Record<Persona, string[]> = {
  industry: [...FIRST, '{F} 기초를 다지는 학기', '배운 걸 작은 프로젝트로 묶어 보는 학기', '배운 걸 현업에 붙여 보는 학기', '서비스를 끝까지 출시해 보는 학기'],
  grad: [...FIRST, '{F} 기초를 다지는 학기', '연구에 쓰는 이론을 쌓는 학기', '연구실을 직접 겪어 보는 학기', '연구 주제를 좁혀 보는 학기'],
};

/** 학기 카드 제목 (규칙 엔진·AI 플랜 공용) */
export const semesterTitle = (main: Persona, term: string, field: keyof typeof FIELDS) =>
  TITLES[main][termIndex(term)].replace('{F}', FIELDS[field].name);

export function buildSeniorPlan(r: Result, takenIds: string[], profile: Profile, recs: CourseRec[], doneActs: string[] = [], likedCourses: string[] = []): SeniorPlan {
  const main: Persona = r.car === 'J' ? 'industry' : 'grad';
  const other: 'J' | 'G' = r.car === 'J' ? 'G' : 'J';
  const terms = planTerms(profile);
  const taken = new Set(takenIds);
  const used = new Set<string>();
  const done = new Set(takenIds);

  // 과목 후보: 교과 가이드 추천 순서 + 같은 분야 과목
  const extra = COURSES.filter((c) => c.field === r.field && !taken.has(c.id) && !recs.some((x) => x.course.id === c.id));
  const base = [...recs.map((x) => x.course), ...extra];
  const pref = (c: Course, i: number) => -i + (c.lean === r.car ? 3 : c.lean === other ? -6 : 0) + (r.car === 'G' && c.theory ? 2 : 0);
  const pool = base.map((c, i) => ({ c, s: pref(c, i) })).sort((a, b) => b.s - a.s).map((x) => x.c);
  const usedAlt = new Set<string>();
  // 규칙: 현재 학기(첫 슬롯)는 개설 확인 과목만, 권장 학기보다 이른 학기에는 배치하지 않는다, 선수과목은 배제 사유가 아니다.
  // TODO: 권장 학기보다 앞당겨 배치하는 방식은 나중에 정한다 (지금은 권장 학기 이후에만 배치).
  const allowed = (c: Course, ti: number) =>
    !c.excludeFromRec && termIndex(c.term) <= termIndex(terms[ti]) && (ti > 0 || c.offered === 'confirmed');
  const ok = (c: Course, ti: number) => !used.has(c.id) && allowed(c, ti);
  const unmetPre = (c: Course) => (c.pre ?? []).filter((p) => !done.has(p));
  const noticeOf = (c: Course) => {
    const miss = unmetPre(c).map((p) => COURSE_BY_ID[p]?.name ?? p);
    return miss.length ? prereqNoticeText(miss) : undefined;
  };

  // 이미 해 본 비교과는 유형 추천의 다음 활동으로 바꾼다
  const seq = activitySeq(r, main);
  const spare = recommendActivities(r, [...doneActs, ...seq.map((a) => a.main)], 10).map((a) => a.id);
  const acts = seq.flatMap((a) => {
    const main = doneActs.includes(a.main) ? spare.shift() : a.main;
    return main ? [{ main, alt: a.alt && a.alt !== main && !doneActs.includes(a.alt) ? a.alt : undefined }] : [];
  });
  const actSlots = terms.length >= 4 ? acts : acts.slice(acts.length - terms.length);

  const semesters: SemesterPlan[] = terms.map((term, ti) => {
    const items: PlanItem[] = [];
    const picks: Course[] = [];
    // 하트를 누른 과목 · 내 분야 과목 · 들을 시기가 된 과목을 먼저, 그다음 선배 선호 순
    const now = termIndex(term);
    // 선수과목이 아직 없으면 같은 점수 안에서 살짝 뒤로 (강제 아님)
    const key = (c: Course) => (likedCourses.includes(c.id) ? 10 : 0) + (c.field === r.field ? 2 : 0) + (termIndex(c.term) <= now ? 1 : 0) - (unmetPre(c).length ? 0.5 : 0);
    const cands = pool.filter((c) => ok(c, ti)).sort((a, b) => key(b) - key(a));
    for (const c of cands.slice(0, 2)) {
      picks.push(c);
      used.add(c.id);
    }
    // 마지막 학기에는 캡스톤을 꼭 넣는다 (현업 쪽)
    if (ti === terms.length - 1 && main === 'industry' && !used.has('capstone') && !taken.has('capstone') && allowed(COURSE_BY_ID.capstone, ti)) {
      if (picks.length >= 2) used.delete(picks.pop()!.id);
      picks.push(COURSE_BY_ID.capstone);
      used.add('capstone');
    }
    // 안내는 이 학기 과목을 done 에 넣기 전에 계산한다 (같은 학기 과목은 선수과목으로 치지 않음)
    for (const c of picks) items.push({ ...courseRef(c), prereqNotice: noticeOf(c), key: `${term}:${c.id}`, tag: '교과', ...(likedCourses.includes(c.id) ? { liked: true } : {}) });
    picks.forEach((c) => done.add(c.id));
    const offerNotice = ti > 0 && picks.some((c) => c.offered !== 'confirmed');

    // 갈림길: 다른 선배라면 이 학기 과목 하나를 다르게 고른다
    const swap = items.find((it) => COURSE_BY_ID[it.id].lean === r.car || it.id === 'capstone') ?? [...items].reverse().find((it) => COURSE_BY_ID[it.id].cat !== '전공코어 기초필수');
    if (swap) {
      const cands = COURSES.filter(
        (c) =>
          !used.has(c.id) &&
          !usedAlt.has(c.id) &&
          !taken.has(c.id) &&
          (c.lean === other || (other === 'G' && c.theory)) &&
          (c.field === r.field || !c.field) &&
          allowed(c, ti),
      ).sort((a, b) => Number(!!b.subs?.some((x) => r.tags.includes(x))) - Number(!!a.subs?.some((x) => r.tags.includes(x))));
      const altC = cands[0];
      if (altC) {
        swap.alt = { ...courseRef(altC), prereqNotice: noticeOf(altC) };
        usedAlt.add(altC.id);
      }
    }

    const slot = actSlots[ti] ?? (ti === 0 ? actSlots[0] : undefined);
    if (slot) {
      const a = actRef(slot.main);
      items.push({ ...a, key: `${term}:${a.id}`, tag: '비교과', alt: slot.alt ? actRef(slot.alt) : undefined });
    }
    return {
      term,
      label: termLabel(term),
      title: semesterTitle(main, term, r.field),
      items,
      ...(offerNotice || (ti > 0 && items.some((i) => i.alt && i.kind === 'course' && COURSE_BY_ID[i.alt.id]?.offered !== 'confirmed')) ? { offerNotice: true } : {}),
    };
  });

  // 이유 둘째 문장: 뒤 학기 과목으로 이어지면 알려 준다
  for (let si = 0; si < semesters.length; si++) {
    for (const it of semesters[si].items) {
      if (it.kind !== 'course') continue;
      const next = semesters.slice(si + 1).flatMap((s) => s.items.map((x) => ({ x, s })))
        .find(({ x }) => x.kind === 'course' && COURSE_BY_ID[x.id].pre?.includes(it.id));
      if (next && !it.why.includes('이어')) it.why = `${it.why.replace(/\s+$/, '')} ${next.s.label} ${withRo(next.x.name)} 이어져요.`;
    }
  }
  return { main, semesters };
}

/** 플랜에서 바꿀 수 있는 후보 (LLM 제안은 이 안에서만 허용) */
export function swapCandidates(r: Result, plan: SeniorPlan, term: string, kind: 'course' | 'activity', asked = new Set<string>()): Ref[] {
  const inPlan = new Set(plan.semesters.flatMap((s) => s.items.map((i) => i.id)));
  if (kind === 'activity') {
    return Object.values(ACTIVITY_BY_ID)
      .filter((a) => !inPlan.has(a.id) && !a.kind.includes('졸업 요건') && (!a.field || a.field === r.field))
      .map((a) => actRef(a.id));
  }
  const first = plan.semesters[0]?.term ?? term;
  return COURSES.filter(
    (c) => !inPlan.has(c.id) && !c.excludeFromRec && (c.field === r.field || !c.field || asked.has(c.id)) && termIndex(c.term) <= termIndex(term) && (term !== first || c.offered === 'confirmed'),
  )
    // 같은 분야, 그 학기에 가까운 과목부터 (앞 학년 기초 과목이 먼저 나오지 않게)
    .sort((a, b) => Number(b.field === r.field) - Number(a.field === r.field) || termIndex(b.term) - termIndex(a.term))
    .map(courseRef);
}

// ───────────────────────── 졸업요건 대비 진행 ─────────────────────────

export { getGraduationRequirement } from '../data/graduation';

/** 졸업요건 대비(코어는 기초필수 제외 자유 선택 코어 기준), 이미 들은 과목 + 현재 추천이 채우는 전공코어·전공심화 개수 (순수 함수, 추천 규칙에는 영향 없음) */
export function graduationProgress(entryYear: number, takenIds: string[], recs: { course: Pick<Course, 'id' | 'cat'> }[]) {
  const req = getGraduationRequirement(entryYear);
  if (!req) return null;
  const count = (cats: string[], ids: Iterable<string>) => {
    const set = new Set(ids);
    return COURSES.filter((c) => cats.includes(c.cat) && set.has(c.id)).length;
  };
  const recIds = recs.map((r) => r.course.id);
  const mk = (cats: string[], required: number) => {
    const taken = count(cats, takenIds);
    const recommended = count(cats, recIds.filter((id) => !takenIds.includes(id)));
    return { required, taken, recommended, remaining: Math.max(0, required - taken - recommended) };
  };
  // 24학번 이후: 자유 선택 코어(기초필수 제외), 그 전: 기초필수 포함 전공코어 전체
  const coreCats = req.foundationIncluded ? ['전공코어'] : ['전공코어', '전공코어 기초필수'];
  return { requirement: req, core: mk(coreCats, req.coreFreeRequired), advanced: mk(['전공심화'], req.advancedRequired) };
}
