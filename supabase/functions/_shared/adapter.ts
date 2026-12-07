// 웹 v6 판정 결과 -> 지원 님 AI 입력(record). 판정은 웹이 이미 끝냈으므로 점수를 다시 계산하지 않고 결과값만 옮긴다.
// 체계가 다른 곳은 변환하고, 변환 사실은 notes 로 돌려준다 (불일치 목록: CHANGES_ai_integration.md).
import { slugToAi } from './catalog.ts';
import { currentTerm, recommendationTerms } from './terms.ts';
import type { AiInput } from './types.ts';

/** 웹 분야 -> AI 분야 코드 (AI survey.json 은 A/E/W/C/T) */
export const FIELD_TO_AI = { A: 'A', S: 'E', W: 'W', X: 'C' } as const;
/** 웹 장면 id -> AI 관심 태그(interest-definitions.json 키). 태그 문자열이 아니라 장면 id 로 대응시킨다(SC08·SC13 은 웹에서 같은 태그). */
export const SCENE_TO_AI: Record<string, { tag: string; field: 'A' | 'E' | 'W' | 'C' }> = {
  SC01: { tag: 'CV', field: 'A' },
  SC02: { tag: 'Embedded', field: 'E' },
  SC03: { tag: 'SE', field: 'W' },
  SC04: { tag: 'SW 보안', field: 'C' },
  SC06: { tag: 'NLP', field: 'A' },
  SC07: { tag: 'Networks', field: 'E' },
  SC08: { tag: 'HCI', field: 'W' },
  SC09: { tag: '시스템 보안', field: 'C' },
  SC11: { tag: 'Web & IR', field: 'A' },
  SC12: { tag: 'OS', field: 'E' },
  SC13: { tag: 'Visualization', field: 'W' },
  SC14: { tag: 'AI 보안', field: 'C' },
};
const CLARITY = { 1: '경계', 2: '약간', 3: '뚜렷함' } as const;
/** 웹 검사 v6 점수 범위: 5문항 × ±2 */
const WEB_RANGE = 10;

export function toAiRecord(input: AiInput) {
  const { profile, result: r, scenes, typeInfo } = input;
  const notes: string[] = [];
  const field = FIELD_TO_AI[r.field];
  const terms = recommendationTerms(profile);
  if (!terms.length) throw new Error('다음 학기부터의 정규 학부 계획 범위가 없습니다. 졸업 이후 또는 추가 학기 계획은 별도 설정이 필요합니다.');
  const sem = terms[0];
  const horizon = terms.length;

  const unknownTaken = input.taken.filter((s) => !slugToAi(s));
  if (unknownTaken.length) notes.push(`이수 과목 중 AI 카탈로그에 대응이 없는 것: ${unknownTaken.join(', ')}`);
  const completed = [...new Set(input.taken.map(slugToAi).filter((x): x is string => !!x))];
  const taking = [...new Set((input.taking ?? []).map(slugToAi).filter((x): x is string => !!x && !completed.includes(x)))];
  const preferences = Object.entries(input.takenPreference ?? {}).flatMap(([id, value]) => {
    const course_id = slugToAi(id);
    return course_id && completed.includes(course_id) ? [{ course_id, value }] : [];
  });

  const axis = (sum: number, label: string, level: 1 | 2 | 3) => ({
    sum, label, clarity: CLARITY[level], clarity_level: level, consistency_conflict: false, min: -WEB_RANGE, max: WEB_RANGE, normalized: sum / WEB_RANGE,
  });

  const mapped = scenes.map((s) => {
    const m = SCENE_TO_AI[s.id];
    if (!m) notes.push(`장면 ${s.id} 는 AI 태그 대응이 없어 제외했다`);
    return m ? { id: s.id, text: s.text, field: m.field, tag: m.tag } : null;
  }).filter((x): x is NonNullable<typeof x> => !!x);
  const subfield = [...new Set(mapped.filter((s) => s.field === field).map((s) => s.tag))];
  const secondary = [...new Set(mapped.map((s) => s.field).filter((f) => f !== field))];

  const roles = [r.role1, r.role2].filter((x): x is 'P' | 'U' | 'K' => !!x);
  const record = {
    profile: {
      entry_year: 2000 + profile.entryYear,
      semester: sem,
      current_semester: currentTerm(profile),
      horizon,
      double_major: false,
      credit_cap: null,
      activity_load: 'unspecified',
      goals: { industry: '', grad: '' },
      completed_courses: completed,
      taking_courses: taking,
      taken_preferences: preferences,
    },
    survey: {
      schema_version: 3,
      survey_version: 'web-v6',
      student: {
        approach: axis(r.appSum, r.app, r.appLevel),
        career: axis(r.carSum, r.car, r.carLevel),
        field,
        subfield_tags: subfield,
        roles,
        semester: sem,
        double_major: false,
        completed_courses: completed,
        taking_courses: taking,
      },
      type: r.type,
      type_info: { name: typeInfo.name, axes: typeInfo.axis, description: typeInfo.description, strength: typeInfo.strength, activities: typeInfo.activities, caution: typeInfo.tip },
      neighbor_types: [],
      field,
      scenes: mapped,
      subfield_tags: subfield,
      secondary_fields: secondary,
      code: r.code,
      answers: {},
    },
  };
  return { record, notes };
}
