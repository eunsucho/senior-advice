import { StageError, type TakenPreference, type TakenReaction } from './types.ts';

const bad = (message: string) => new StageError('BAD_REQUEST', message, 400, false);
const isReaction = (value: unknown): value is TakenReaction =>
  value === 'like' || value === 'neutral' || value === 'dislike';

/** 이수 여부와 선호를 분리하고 실제 이수 교과에 대해서만 선호를 검증한다. */
export function parseTakenPreference(raw: unknown, taken: readonly string[], isCourse: (id: string) => boolean): TakenPreference {
  if (raw === undefined) return {};
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw) ||
      (Object.getPrototypeOf(raw) !== Object.prototype && Object.getPrototypeOf(raw) !== null)) {
    throw bad('takenPreference 는 과목 ID를 키로 하는 객체여야 합니다.');
  }
  const entries = Object.entries(raw);
  if (entries.length > 200) throw bad('takenPreference 항목이 너무 많습니다.');
  const completed = new Set(taken);
  const valid: [string, TakenReaction][] = [];
  for (const [id, reaction] of entries) {
    if (!id || id.length > 40 || !isCourse(id) || !completed.has(id)) {
      throw bad('takenPreference 는 이수한 교과목에만 입력할 수 있습니다.');
    }
    if (!isReaction(reaction)) throw bad('takenPreference 값은 like, neutral, dislike 중 하나여야 합니다.');
    valid.push([id, reaction]);
  }
  return Object.fromEntries(valid);
}
