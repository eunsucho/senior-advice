import { describe, expect, it } from 'vitest';
import { prepareStudent } from './ai/index.mjs';
import { AI_DEFINITION, AI_INTERESTS } from './data/ai-data.generated.ts';
import { FIELD_TO_AI, SCENE_TO_AI, toAiRecord } from './adapter.ts';
import { CATALOG, slugToAi } from './catalog.ts';
import { sampleInput } from './testkit.ts';
import { SCENES } from '../../../src/data/survey';

describe('toAiRecord (웹 v6 -> AI record)', () => {
  const input = sampleInput({ scenes: ['SC03', 'SC07', 'SC04'], jg: [0, 4, 0, 4, 4] });
  const { record, notes } = toAiRecord(input);
  it('분야 코드 S→E, X→C 로 바뀌고 AI definition 에 있는 값이다', () => {
    expect(FIELD_TO_AI).toEqual({ A: 'A', S: 'E', W: 'W', X: 'C' });
    for (const sc of record.survey.scenes) expect(AI_DEFINITION.fields[sc.field as 'A']).toBeTruthy();
    expect(AI_DEFINITION.fields[record.survey.student.field as 'A']).toBeTruthy();
    for (const f of record.survey.secondary_fields) expect(AI_DEFINITION.fields[f as 'A']).toBeTruthy();
    const st = record.survey.student.field;
    expect(record.survey.secondary_fields).not.toContain(st);
    expect([...new Set(record.survey.scenes.map((x) => x.field))].sort()).toEqual([...new Set([st, ...record.survey.secondary_fields])].sort());
    expect(record.survey.scenes.map((x) => x.field)).toContain('E'); // SC07 (웹 S -> AI E)
  });
  it('웹 키워드 모두 AI 태그에 대응된다 (AI 에 보내는 id 기준)', () => {
    for (const s of SCENES) {
      expect(SCENE_TO_AI[s.aiId ?? s.id], s.id).toBeTruthy();
      expect(AI_INTERESTS.tags[SCENE_TO_AI[s.aiId ?? s.id].tag as 'CV'], s.id).toBeTruthy();
    }
  });
  it('축 점수·선명도·직무·학기를 옮긴다', () => {
    const s = record.survey.student;
    expect(s.career.label).toBe('G');
    expect(s.career.clarity).toBe(['경계', '약간', '뚜렷함'][input.result.carLevel - 1]);
    expect(s.career.min).toBe(-10);
    expect(s.roles).toEqual([input.result.role1].concat(input.result.role2 ? [input.result.role2] : []));
    expect(record.profile.current_semester).toBe('3-1');
    expect(record.profile.semester).toBe('3-2');
    expect(record.profile.horizon).toBe(3);
    expect(record.profile.entry_year).toBe(2024);
    expect(record.profile.credit_cap).toBeNull();
  });
  it('이수 과목은 AI course_id 로 바뀐다, 모르는 slug 는 기록한다', () => {
    expect(record.profile.completed_courses).toContain(slugToAi('ds'));
    const r2 = toAiRecord({ ...input, taken: ['ds', 'nope'] });
    expect(r2.notes.join()).toContain('nope');
    expect(notes).toEqual([]);
  });
  it('prepareStudent 가 던지지 않고, 이수 과목은 후보에서 빠진다', () => {
    const prepared = prepareStudent({ record, catalog: CATALOG, definition: AI_DEFINITION, interests: AI_INTERESTS });
    expect(prepared.semesters).toEqual(['3-2', '4-1', '4-2']);
    const ids = new Set<string>(prepared.candidates.map((c: any) => c.course_id));
    for (const id of record.profile.completed_courses) expect(ids.has(id)).toBe(false);
    expect(prepared.context.axes.career.positive.definition).toBeTruthy();
    expect(prepared.context.type.description).toBe(input.typeInfo.description);
  });
  it('정규 8학기 이후를 현재 학기로 되돌려 추천하지 않는다', () => {
    expect(() => toAiRecord(sampleInput({ grade: 5 }))).toThrow('다음 학기');
    expect(() => toAiRecord(sampleInput({ grade: 4, semester: 2 }))).toThrow('다음 학기');
  });
});
