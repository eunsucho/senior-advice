// 이수 완료(taken)와 수강 중(taking)을 나눠 저장한다.
// 지금은 저장만 나누고, 졸업요건·추천·AI 계산은 둘을 합친 takenAll 을 그대로 쓴다(동작은 예전과 같다).
// 계산마다 수강 중을 어떻게 다룰지 정해지면 takenAll 을 쓰는 곳을 하나씩 바꾼다.

export type CourseStatus = 'taken' | 'taking';

export interface CourseLists {
  /** 이수를 끝낸 과목 (COURSES id). 졸업 요건 완료 표시(req_*)도 아직 여기에 함께 들어간다 */
  taken: string[];
  /** 지금 듣고 있는 과목 (COURSES id) */
  taking: string[];
}

/** 계산에 쓰는 '들었거나 듣는 중' 목록. 예전에 taking 이 없던 저장값도 받는다 */
export function takenAll(s: { taken: string[]; taking?: string[] | null }): string[] {
  return [...new Set([...s.taken, ...(Array.isArray(s.taking) ? s.taking : [])])];
}

/** 과목을 누를 때: 고른 쪽에 있으면 빼고, 없으면 넣는다. 한 과목은 이수 완료와 수강 중 중 하나에만 있다 */
export function pickCourse(lists: CourseLists, id: string, as: CourseStatus): CourseLists {
  const other: CourseStatus = as === 'taken' ? 'taking' : 'taken';
  if (lists[as].includes(id)) return { ...lists, [as]: lists[as].filter((x) => x !== id) } as CourseLists;
  return { [as]: [...lists[as], id], [other]: lists[other].filter((x) => x !== id) } as unknown as CourseLists;
}

/** 저장값 정리: 배열이 아니면 비우고, 이수 완료에 있는 과목은 수강 중에서 뺀다 */
export function normalizeTaking(taken: string[], taking: unknown): string[] {
  if (!Array.isArray(taking)) return [];
  return [...new Set(taking.filter((x): x is string => typeof x === 'string' && !taken.includes(x)))];
}
