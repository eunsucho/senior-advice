// 테스트 전용 입력 만들기 (웹 판정 코드 사용)
import { computeResult, emptyAnswers } from '../../../src/logic/scoring';
import { SCENES } from '../../../src/data/survey';
import { TYPES } from '../../../src/data/profiles';
import type { AiInput } from './types.ts';

export function sampleInput(o: { ms?: number[]; jg?: number[]; scenes?: string[]; roles?: [number, number]; grade?: number; semester?: 1 | 2; taken?: string[]; code?: string } = {}): AiInput {
  const a = emptyAnswers();
  (o.ms ?? [4, 0, 4, 0, 4]).forEach((v, i) => (a.bip[`Q${i + 1}`] = v));
  ['Q7', 'Q8', 'Q9', 'Q10', 'Q11'].forEach((q, i) => (a.bip[q] = (o.jg ?? [4, 0, 4, 0, 0])[i]));
  a.scenes = o.scenes ?? ['SC03', 'SC07'];
  a.roles = { Q12: (o.roles ?? [2, 2])[0], Q13: (o.roles ?? [2, 2])[1] };
  const r = computeResult(a);
  const t = TYPES[r.type];
  return {
    profile: { entryYear: 24, grade: o.grade ?? 3, semester: o.semester ?? 1 },
    result: { appSum: r.appSum, carSum: r.carSum, app: r.app, car: r.car, appLevel: r.appLevel, carLevel: r.carLevel, type: r.type, field: r.field, tags: r.tags, role1: r.role1, role2: r.role2, code: r.code },
    scenes: a.scenes.map((id) => ({ id, text: SCENES.find((s) => s.id === id)!.text })),
    taken: o.taken ?? ['ds', 'sysprog', 'algo', 'arch', 'intro', 'ps', 'logic', 'java', 'oss'],
    typeInfo: { name: t.name, axis: t.axis, description: t.description, strength: t.strength, activities: t.activities, tip: t.tip },
    participant_code: o.code ?? 'P01',
  };
}
