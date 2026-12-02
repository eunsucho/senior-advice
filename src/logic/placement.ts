// 이 과목·활동을 왜 이 학기에 두었는지. 과목 소개가 아니라 순서의 이유만 말한다.
import { ACTIVITY_BY_ID, COURSE_BY_ID } from '../data/catalog';
import { termLabel, type PlanItem, type SeniorPlan } from './plan';

/** 받침에 맞춰 조사를 붙인다 */
const josa = (w: string, withJong: string, without: string) => {
  const c = w.replace(/[^가-힣A-Za-z0-9]/g, '').charCodeAt(w.replace(/[^가-힣A-Za-z0-9]/g, '').length - 1);
  const jong = c >= 0xac00 && c <= 0xd7a3 ? (c - 0xac00) % 28 > 0 : false;
  return `${w}${jong ? withJong : without}`;
};

export interface Placed {
  /** 앞에서 이어지는 과목 이름 */
  before?: string;
  /** 뒤로 이어지는 과목 이름 */
  after?: string;
  text: string;
}

export function placementOf(plan: SeniorPlan, si: number, it: PlanItem, taken: string[]): Placed {
  const sem = plan.semesters[si];
  const earlier = plan.semesters.slice(0, si).flatMap((s) => s.items.map((i) => ({ i, s })));
  const later = plan.semesters.slice(si + 1).flatMap((s) => s.items.map((i) => ({ i, s })));

  if (it.kind === 'activity') {
    const a = ACTIVITY_BY_ID[it.id];
    const course = sem.items.find((i) => i.kind === 'course');
    const parts: string[] = [];
    if (it.liked) parts.push('하트를 누른 활동이라 먼저 넣었어요.');
    if (a?.vacation) parts.push('학기가 끝난 방학에 할 수 있어서 수업과 겹치지 않아요.');
    else if (a?.cat === 'industry') parts.push('4학년에 신청할 수 있는 졸업 요건이라 이때 두었어요.');
    else if (a?.cat === 'intern') parts.push(sem.term.startsWith('4') ? '졸업 전에 인턴십 요건을 채울 수 있는 때예요.' : '4학년이 되기 전에 인턴십 요건을 미리 채워 두어요.');
    else if (si === 0) parts.push('첫 학기라 부담이 적은 활동부터 시작해요.');
    else if (course) parts.push(`${josa(course.name, '을', '를')} 들으면서 배운 걸 바로 써 볼 수 있어요.`);
    else parts.push('앞 학기에 배운 걸 모아서 써 볼 때예요.');
    return { text: parts.join(' ') };
  }

  const c = COURSE_BY_ID[it.id];
  const pre = c?.pre ?? [];
  const prev = earlier.find(({ i }) => pre.includes(i.id));
  const got = pre.filter((id) => taken.includes(id)).pop();
  const next = later.find(({ i }) => i.kind === 'course' && COURSE_BY_ID[i.id]?.pre?.includes(it.id));
  const link = { before: prev?.i.name ?? (got ? COURSE_BY_ID[got]?.name : undefined), after: next?.i.name };
  if (it.whyNow) return { ...link, text: it.whyNow };

  const parts: string[] = it.liked ? ['하트를 누른 과목이라 먼저 넣었어요.'] : it.fills ? [`졸업에 필요한 ${it.fills} 과목 수를 채우려고 넣었어요.`] : [];
  if (prev) parts.push(`${termLabel(prev.s.term)}에 듣는 ${prev.i.name} 다음이라 여기에 두었어요.`);
  else if (got) parts.push(`${josa(COURSE_BY_ID[got].name, '을', '를')} 이미 들어서 바로 이어 들을 수 있어요.`);
  if (next) parts.push(`${termLabel(next.s.term)} ${next.i.name}의 바탕이 돼서 그 전에 끝내요.`);
  if (c && !prev && !got && !next) {
    if (!pre.length) parts.push('먼저 들어야 하는 과목이 없어서 바로 시작할 수 있어요.');
    if (c.id === 'capstone' || c.id === 'ai_capstone') parts.push('앞에서 들은 과목을 모아 쓰는 수업이라 마지막에 두었어요.');
    else if (c.term === sem.term) parts.push('학과 로드맵도 이 학기를 권해요.');
    else if (c.term < sem.term) parts.push(`로드맵에서는 ${termLabel(c.term)} 과목이라, 더 늦기 전에 채워요.`);
  }
  return { ...link, text: parts.join(' ') };
}
