import { describe, expect, it } from 'vitest';
import { toAiRecord } from './adapter.ts';
import { prepareRun, inputHash } from './pipeline.ts';
import { parseInput } from './handler.ts';
import { recommendationTerms } from './terms.ts';
import { slugToAi } from './catalog.ts';
import { sampleInput } from './testkit.ts';
import { createProvider } from './ai/index.mjs';
import { makeFakeFetch } from './fake-openai.ts';

describe('UT 다음 학기 추천·학습 배경', () => {
  it.each([[1, 1, '1-2'], [1, 2, '2-1'], [3, 1, '3-2'], [3, 2, '4-1'], [4, 1, '4-2']] as const)('현재 %i-%i이면 %s부터 추천한다', (grade, semester, next) => {
    expect(recommendationTerms({ entryYear: 24, grade, semester })[0]).toBe(next);
  });
  it('taken과 taking은 구분하되 둘 다 재추천 후보에서 제외한다', () => {
    const input = parseInput({ ...sampleInput({ taken: ['db'] }), taking: ['os', 'db'] });
    const p = prepareRun(input);
    const db = slugToAi('db'), os = slugToAi('os');
    expect(p.terms[0]).toBe('3-2');
    expect(p.context.learning_background.taken.map((c: any) => c.course_id)).toEqual([db]);
    expect(p.context.learning_background.taking.map((c: any) => c.course_id)).toEqual([os]);
    expect(p.candidates.map((c: any) => c.course_id)).not.toContain(db);
    expect(p.candidates.map((c: any) => c.course_id)).not.toContain(os);
    expect(p.context.evidence).toContainEqual(expect.objectContaining({ id: `taking.${os}` }));
    expect(p.context.constraints.graduation_basis).toContain('예상');
  });
  it('taking이 바뀌면 캐시 해시가 바뀌고 목록 순서만 바뀌면 같다', async () => {
    const input = sampleInput({ taken: ['db', 'os'] });
    expect(await inputHash(input)).not.toBe(await inputHash({ ...input, taking: ['ml'] }));
    expect(await inputHash({ ...input, taking: ['ml', 'ds'] })).toBe(await inputHash({ ...input, taking: ['ds', 'ml'] }));
    expect(await inputHash({ ...input, taking: ['ml'] })).not.toBe(await inputHash({ ...input, taken: [...input.taken, 'ml'] }));
  });
  it('Stage 1과 Stage 2 두 관점 모두 동일한 수강 배경을 실제 요청에 받는다', async () => {
    const p = prepareRun({ ...sampleInput({ taken: ['db'] }), taking: ['os'] });
    const fetchImpl = makeFakeFetch(), provider = createProvider({ apiKey: 'test-key-not-real', fetchImpl });
    const pool = await provider.selectCourses(p);
    const metadata = p.candidates.filter((c: any) => pool.courses.some((x: any) => x.course_id === c.course_id));
    for (const persona of ['industry', 'grad']) await provider.planPath({ ...p, pool, metadata, persona });
    for (const call of fetchImpl.calls) {
      expect(call.input.student_context.learning_background).toEqual(p.context.learning_background);
      expect(call.input.student_context.constraints.planning_start).toBe('3-2');
    }
    expect(toAiRecord({ ...sampleInput(), taking: ['ml'] }).record.profile.taking_courses).toContain(slugToAi('ml'));
  });
  it('잘못된 taking은 거절하고 미입력은 빈 목록으로 처리한다', () => {
    for (const taking of [null, 'db', [5], ['x'.repeat(41)]]) expect(() => parseInput({ ...sampleInput(), taking })).toThrow('taking');
    expect(parseInput(sampleInput()).taking).toEqual([]);
  });
});
