import { ACTIVITY_BY_ID, finishedReqs } from '../data/catalog';
import { getState } from '../state/store';
import { buildSeniorPlan, recommendCourses, type SeniorPlan } from './plan';
import { takenAll } from './taking';

/** 규칙 엔진으로 지금 상태에 맞는 학기 플랜을 만든다 (데모 모드) */
export function makePlan(): SeniorPlan {
  const s = getState();
  const profile = s.profile ?? { entryYear: 24, grade: 3, semester: 1 as const };
  const taken = takenAll(s);
  const recs = recommendCourses(s.result!, taken, profile);
  const liked = Object.keys(s.courseReact).filter((id) => s.courseReact[id] === 'like');
  // 끝낸 졸업 요건과 별로라고 한 활동은 뺀다. 아직 안 한 졸업 요건은 남긴다
  const skip = [...finishedReqs(s.taken, s.doneActs), ...s.passedActs.filter((id) => !ACTIVITY_BY_ID[id]?.tags.includes('졸업 요건'))];
  return buildSeniorPlan(s.result!, taken, profile, recs, skip, liked);
}
