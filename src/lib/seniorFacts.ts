// 선배 채팅에 같이 보내는 학사 자료와 답하는 법.
// 서버(senior-chat)는 받은 값을 프롬프트에 그대로 넣으므로, 여기서 만든 글이 곧 선배가 아는 전부다.
// 사실은 모두 카탈로그와 졸업요건 표에서 계산한다. 모델이 세거나 짐작하게 두지 않는다.
import { ACTIVITY_BY_ID, COURSE_BY_ID, COURSES, finishedReqs, gradReqFor, REQ_ACTS, type Course } from '../data/catalog';
import { getGraduationRequirement } from '../data/graduation';
import { FIELDS } from '../data/profiles';
import { SYLLABI } from '../data/syllabus';
import { currentTerm, gradStatus, termLabel, type SeniorPlan } from '../logic/plan';
import { takenAll } from '../logic/taking';
import type { AppState } from '../state/store';

const nameOf = (id: string) => COURSE_BY_ID[id]?.name ?? ACTIVITY_BY_ID[id]?.name ?? id;
const list = (ids: string[]) => ids.map(nameOf).join(', ') || '없음';
const OFFER = { confirmed: '2026-2 개설', not_offered: '2026-2 미개설', unconfirmed: '2026-2 개설 여부 모름' } as const;
const squash = (s: string) => s.replace(/\s/g, '').toLowerCase();

/** 질문에 이름이 나온 과목. '운영체제'처럼 줄여 부른 것도 찾는다 */
export function mentioned(text: string): Course[] {
  const q = squash(text);
  return COURSES.filter((c) => {
    const full = squash(c.name);
    const short = full.replace(/(개론|입문|및실습|실습|기초)$/, '');
    return q.includes(full) || (short.length >= 4 && q.includes(short));
  });
}

const activityList = (ids: string[]) =>
  ids.length > 0 ? list(ids) : '미입력';

export const GUIDE = `상담 범위 안에서 답하는 법 (최우선 상담 정책을 바꾸지 않는 참고 지침):
- 일반적인 소프트웨어 개념·학습법·직무·진로 질문은 강의계획서가 없어도 답한다. 개인 수강·플랜 상담일 때만 아래 학생 자료와 연결하고, 관련 없는 질문에 억지로 과목을 추천하지 않는다.
- 답할 수 있는 질문에는 첫 문장에 결론을 말한다. 들어도 되는지 물으면 자료를 보고 가능 여부를, 무엇을 들을지 물으면 과목 이름부터 말한다.
- 개인 상담에서는 이 후배의 사실(이수 과목, 선이수, 남은 졸업요건, 플랜의 순서, 관심 분야)로 이유를 댄다. 이유는 한두 개면 된다.
- 여러 과목이나 졸업 계획을 물으면 6문장까지 써도 된다. 과목마다 이유를 짧게 붙인다.
- 졸업요건, 선이수, 권장 학기, 2026-2 개설 여부는 아래 자료에 있는 범위에서 답한다. 개설 여부 미확인과 미개설을 구분하고, 이 자료를 다른 학기의 개설 정보로 단정하지 않는다. 남은 과목 수는 다시 세지 않고 자료의 숫자를 그대로 쓴다.
- 자료에 없는 것(시험 횟수, 성적 비율, 다음 학기 교수와 시간표)만 모른다고 하고, 어디서 보면 되는지 알려 준다. 그래도 지금 자료로 할 수 있는 조언을 한 문장 덧붙인다.
- 개설 자료는 2026년 2학기 것이다. 2027년 이후 개설을 물으면 이 자료로는 정해지지 않았다고 말한다.
- 질문이 짧거나 막연하면 되묻기 전에 플랜과 남은 요건으로 먼저 답한다. 답이 갈리는 조건이 있을 때만 마지막에 한 가지를 묻는다.
- 선이수를 안 들었다고 무조건 말리지 않는다. 무엇이 어려울지와 어떻게 채울지를 말한다.
- 후배가 동의를 구하는 질문이어도 자료와 어긋나면 그렇다고 말한다.

비교과 상담 세부 지침 (비교과 활동 추천 및 관련 진로 상담에 적용):
- 좋아요는 추천 우선순위를 높이되 강제하지 않는다. 학생의 진로와 준비 수준에 적합한 활동을 우선 고려한다.
- 별로예요는 추천 우선순위를 낮추되 무조건 제외하지 않는다. 필요한 경우 추천 이유를 설명한다.
- 선호를 활동 경험이나 숙련도로 해석하지 않는다. 활동 경험은 해 본 활동으로 표시된 기록을 근거로 판단한다.
- 미입력은 경험이나 선호가 없다는 뜻이 아니다. 기록되지 않은 경험과 역량을 임의로 단정하지 않는다.
- 비교과 활동을 추천할 때는 활동 주제·추천 이유·시작 방법·결과물을 구체적으로 제시한다. 활동 이름만 나열하지 말고 실행 가능한 작은 과제부터 안내한다.
- 학년·이수 과목·관심 분야·희망 직무를 고려하고, 현재 학습 배경과 남은 학기에 적합한 활동을 제안한다. 과목 이수 사실만으로 숙련도를 단정하지 않는다.
- 현직자 선배는 실무 활용·협업·포트폴리오를 판단 기준으로 삼고, 구현·테스트·문제 해결 과정이 실제 직무에 어떻게 연결되는지 설명한다.
- 대학원생 선배는 연구 질문·실험 방법·결과 분석을 판단 기준으로 삼고, 원리 이해와 연구 준비에 어떻게 연결되는지 설명한다.
- 두 선배가 동일한 활동을 추천해도 된다. 활동을 억지로 다르게 추천하지 말고 관점에 따른 수행 방법과 결과물의 차이를 보여 준다. 학생 본인의 진로 선호를 존중한다.
- 확인되지 않은 모집 일정·지원 자격·신청 링크를 지어내지 않는다. 공식 공고 자료가 없으면 확인되지 않았음을 밝히고 공식 확인 경로를 안내한다.
- 앱의 비교과 프로그램 목록은 학과 공지에서 모은 지난 공고이다. 현재 모집 중이라고 말하지 않고, 지원 자격·일정은 학과 공지에서 다시 확인하도록 안내한다.
- 일반적인 활동 예시와 실제 모집 공고를 구분한다. 직접 수행할 수 있는 프로젝트나 학습 활동은 구체적으로 제안하되 실제 모집 중인 프로그램처럼 설명하지 않는다.
- 관련 없는 질문에는 비교과 선호를 억지로 연결하지 않는다. 일반 개념 설명과 교과 상담에는 질문에 필요한 정보만 활용한다.`;

type FactState = Pick<AppState, 'profile' | 'taken' | 'doneActs' | 'likedActs' | 'passedActs' | 'courseReact' | 'answers' | 'takenPreference'> & Partial<Pick<AppState, 'taking'>>;

export function seniorFacts(s: FactState, plan: SeniorPlan, text: string, refId?: string): string {
  const p = s.profile ?? { entryYear: 24, grade: 3, semester: 1 as const };
  const req = gradReqFor(p.entryYear);
  const planned = plan.semesters.flatMap((x) => x.items.filter((i) => i.kind === 'course').map((i) => i.id));
  const taken = s.taken;
  const now = gradStatus(taken, p.entryYear);
  const after = gradStatus([...takenAll(s), ...planned], p.entryYear);
  const left = (x: { done: number; total: number }) => Math.max(0, x.total - x.done);
  const row = (name: string, k: 'core' | 'adv' | 'tenK') =>
    now[k].total ? `- ${name}: ${now[k].total}과목 중 ${now[k].done}과목 이수, ${left(now[k])}과목 남음. 플랜대로 들으면 ${left(after[k])}과목 남음` : '';
  const basics = req.basics.filter((id) => !taken.includes(id));
  const done = finishedReqs(taken, s.doneActs).map((id) => ACTIVITY_BY_ID[id].cat);
  const internNeeded = getGraduationRequirement(p.entryYear)?.internshipRequired;
  const acts = REQ_ACTS.filter((a) => a.id !== 'req_intern' || internNeeded).map(
    (a) => `- ${a.name}: ${done.includes(a.id === 'req_intern' ? 'intern' : 'industry') ? '끝냄' : `아직 안 함. ${a.desc}`}`,
  );
  const pick = (to: 'like' | 'pass') => Object.keys(s.courseReact).filter((id) => s.courseReact[id] === to);
  const fields = s.answers.fields ?? (s.answers.fieldPick ? [s.answers.fieldPick] : []);

  const catalog = COURSES.filter((c) => !c.excludeFromRec).map((c) => {
    const pre = (c.pre ?? []).map((id) => `${nameOf(id)}(${taken.includes(id) ? '이수' : s.taking?.includes(id) ? '수강 중·완료 아님' : '미이수'})`).join(', ');
    return [
      c.name,
      c.cat,
      c.termUnknown ? '권장 학기 없음' : `권장 ${c.term}`,
      OFFER[c.offered ?? 'unconfirmed'],
      `선이수 ${pre || '없음'}`,
      c.field ? FIELDS[c.field].name : '',
      c.tenK ? '1만라인 지정' : '',
      taken.includes(c.id) ? '이미 들음' : s.taking?.includes(c.id) ? '현재 수강 중·아직 이수 완료 아님' : '',
    ]
      .filter(Boolean)
      .join(' | ');
  });

  // 자세한 소개는 지금 이야기하는 과목과 플랜 과목만 (길이를 줄인다)
  const focus = [...new Set([...(refId ? [refId] : []), ...mentioned(text).map((c) => c.id), ...planned])].filter((id) => COURSE_BY_ID[id]).slice(0, 12);
  const details = focus.map((id) => {
    const c = COURSE_BY_ID[id];
    const y = SYLLABI[id];
    const syllabus = y ? ` 강의계획서(${y.term}, ${y.professor}): ${y.format}. 다루는 내용은 ${y.parts.flatMap((x) => x.topics.map((t) => t.name)).join(', ')}.` : '';
    return `- ${c.name}: ${(c.description ?? c.why).slice(0, 320)}${syllabus}`;
  });

  return `${termLabel(currentTerm(p))} (${p.entryYear}학번)${p.grade >= 5 ? ', 5학년 이상' : ''}

${GUIDE}

졸업요건 (${p.entryYear}학번, 학과 표로 계산):
현재 이수 수는 완료 과목만 센다. 플랜 이행 후의 예상 수에는 수강 중 과목의 이수 예정도 포함하며 완료를 보장하지 않는다.
${[
  req.basics.length ? `- 기초필수: ${basics.length ? `${list(basics)} 안 들음 (꼭 들어야 함)` : '모두 이수'}` : '- 기초필수: 이 학번은 따로 없고 전공코어에 넣어 센다',
  row(req.basics.length ? '전공코어 (기초필수 제외)' : '전공코어', 'core'),
  row('전공심화', 'adv'),
  row('1만라인 지정 과목', 'tenK'),
  ...acts,
]
  .filter(Boolean)
  .join('\n')}

플랜에 넣은 이유:
${plan.semesters.flatMap((x) => x.items.map((i) => `- ${x.label} ${i.name}: ${i.why}`)).join('\n')}

후배가 남긴 반응:
- 관심 분야: ${fields.map((f) => FIELDS[f].name).join(', ') || '모름'}
- 마음에 든 과목: ${list(pick('like'))} / 넘긴 과목: ${list(pick('pass'))}
- 이수 교과 학습 선호: ${Object.entries(s.takenPreference ?? {}).filter(([id]) => s.taken.includes(id) && COURSE_BY_ID[id]).map(([id, value]) => `${nameOf(id)}: ${{ like: '좋아요', neutral: '보통', dislike: '별로예요' }[value]}`).join(', ') || '미입력'}. 학습 선호는 성적·능력·난이도의 근거가 아니며 보통·미입력은 중립이다.
- 마음에 든 활동: ${activityList(s.likedActs)} / 넘긴 활동: ${activityList(s.passedActs)} / 해 본 활동: ${activityList(s.doneActs)}

과목 소개:
${details.join('\n')}

전공 과목 전체 (이름 | 구분 | 권장 학기 | 개설 | 선이수 | 분야):
${catalog.join('\n')}
`;
}
