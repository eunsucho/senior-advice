import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { build } from '../../../scripts/build-ai-data.mjs';
import { AI_BY_ID, CATALOG, COURSES, AI_TO_SLUG, mapHow, slugToAi } from './catalog.ts';
import { COURSES as WEB } from '../../../src/data/catalog';

describe('생성 데이터', () => {

  it('공식 학수번호와 학점은 DB 스냅샷과 일치한다', () => {
    const snapshot = JSON.parse(fs.readFileSync(
      new URL('../../../scripts/data/supabase_courses.json', import.meta.url),
      'utf8'
    ));

    const dbByCode = new Map<string, {
      name: string;
      course_code: string;
      credits: number;
    }>(
      snapshot.rows.map((row: any) => [row.course_code, row])
    );

    expect(WEB).toHaveLength(76);
    expect(CATALOG).toHaveLength(76);

    for (const course of WEB) {
      expect(course.courseCode).toBeTruthy();

      const db = dbByCode.get(course.courseCode!);
      expect(db).toBeDefined();

      const aiId = slugToAi(course.id);
      if (!aiId) {
        throw new Error(`AI 과목 ID 매핑 누락: ${course.id}`);
      }
      const ai = AI_BY_ID[aiId];

      expect(ai).toBeDefined();
      expect(course.name).toBe(db!.name);
      expect(course.credits).toBe(db!.credits);
      expect(ai.course_name).toBe(db!.name);
      expect(ai.official_code).toBe(db!.course_code);
      expect(ai.code_status).toBe('official');
      expect(ai.credits).toBe(db!.credits);
    }
  });


  it('생성 파일이 입력과 같다(드리프트 방지) — 어긋나면 node scripts/build-ai-data.mjs', () => {
    const { files } = build();
    for (const [p, c] of Object.entries(files)) expect(fs.readFileSync(new URL(`../../../${p}`, import.meta.url), 'utf8'), p).toBe(c);
  });
  it('웹 카탈로그와 같은 76과목', () => {
    expect(COURSES.map((c) => c.id)).toEqual(WEB.map((c) => c.id));
  });
  it('slug ↔ AI course_id 는 일대일 대응이고 76개 모두 매핑된다', () => {
    const ids = COURSES.map((c) => slugToAi(c.id));
    expect(ids.every(Boolean)).toBe(true);
    expect(new Set(ids).size).toBe(COURSES.length);
    expect(Object.keys(AI_TO_SLUG)).toHaveLength(COURSES.length);
    expect(CATALOG.every((c) => AI_BY_ID[c.course_id])).toBe(true);
  });
  it('학수번호 56개는 코드로, 20개는 이름으로 대응', () => {
    const how = Object.values(mapHow);
    expect(how.filter((h) => h === 'code')).toHaveLength(56);
    expect(how.filter((h) => h === 'name')).toHaveLength(20);
  });
  it('AI 카탈로그에 개설·선수 값이 채워진다 (지원 님 데이터는 전부 null)', () => {
    for (const c of CATALOG) {
      expect((c.offered_terms as any)?.status).toMatch(/confirmed|unconfirmed|not_offered/);
      expect(Array.isArray(c.prerequisites)).toBe(true);
    }
    const withPre = CATALOG.filter((c) => (c.prerequisites as any[]).length);
    expect(withPre.length).toBe(WEB.filter((c) => c.pre?.length).length);
  });
});
