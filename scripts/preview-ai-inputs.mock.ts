// Offline inspection of real request builders. No API or production database calls.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { prepareRun, runStage, startRun, type Deps, type StageSpec } from '../supabase/functions/_shared/pipeline.ts';
import { parseInput } from '../supabase/functions/_shared/handler.ts';
import { MemoryStore } from '../supabase/functions/_shared/store.ts';
import { sampleInput } from '../supabase/functions/_shared/testkit.ts';
import { createProvider } from '../supabase/functions/_shared/ai/index.mjs';
import { makeFakeFetch } from '../supabase/functions/_shared/fake-openai.ts';
import { buildChatRequest, type ChatBody } from '../supabase/functions/_shared/chat-core.ts';
import { embeddingInput, retrieveSyllabus, targetCourseCodes, type SyllabusSection } from '../supabase/functions/_shared/syllabus-rag.ts';
import type { AiInput } from '../supabase/functions/_shared/types.ts';

async function recommendation(label: string, raw: AiInput) {
  const input = parseInput(raw), prepared = prepareRun(input);
  const fetchImpl = makeFakeFetch();
  const deps: Deps = {
    store: new MemoryStore(), now: Date.now, newId: () => crypto.randomUUID(),
    config: { model: 'gpt-6.1-terra', effort: 'medium' },
    makeProvider: onUsage => createProvider({ apiKey: 'test-key-not-real', fetchImpl, onUsage, model: 'gpt-6.1-terra', effort: 'medium' }),
  };
  const run = await startRun(deps, 'synthetic-preview-user', input);
  const stages: StageSpec[] = [{ kind: 'select' }, { kind: 'plan', persona: 'industry' }, { kind: 'plan', persona: 'grad' }, { kind: 'explain', term: prepared.terms[0] }];
  for (const stage of stages) {
    const result = await runStage(deps, run, stage);
    assert(result.ok, `Stage failed: ${JSON.stringify(result)}`);
  }
  const background = prepared.context.learning_background;
  const candidates = new Set(prepared.candidates.map((c: any) => c.course_id));
  const excluded = [...background.taken, ...background.taking].every((c: any) => !candidates.has(c.course_id));
  assert(excluded);
  for (const call of fetchImpl.calls) {
    assert.deepEqual(call.input.student_context.learning_background, background);
    assert.equal(call.input.student_context.constraints.planning_start, prepared.terms[0]);
    assert.deepEqual(call.input.student_context.course_preferences, prepared.context.course_preferences);
  }
  const explain = fetchImpl.calls.find(c => c.stage === 'explain')!;
  assert(explain.input.stage1_reasons.length > 0);
  assert.deepEqual(explain.input.student_context.constraints.completed_graduation_requirements.map((r: any) => r.id), input.completedRequirements);
  return {
    label, input,
    summary: {
      current_semester: prepared.context.constraints.current_semester,
      planning_semesters: prepared.terms,
      taken: background.taken.map((c: any) => c.course_name),
      taking: background.taking.map((c: any) => c.course_name),
      course_preferences: prepared.context.course_preferences.map((c: any) => ({ course: c.course_name, value: c.value })),
      both_excluded_from_candidates: excluded,
      completed_requirements: explain.input.student_context.constraints.completed_graduation_requirements,
      stage1_reason_count_in_explain: explain.input.stage1_reasons.length,
      captured_stages: fetchImpl.calls.map(c => c.stage === 'plan' ? `plan:${c.input.persona}` : c.stage),
    },
    // Prior-stage outputs are schema-valid mock responses, not model recommendations.
    requests: fetchImpl.calls.map(({ stage, request, input }) => ({ stage, input, request })),
  };
}

const rows: SyllabusSection[] = [
  { course_id: 9, syllabus_id: 'synthetic-a', section: 'SWE3004-41', professor: '합성 테스트 교수 A', term: '2026-2', language: '한국어', format: '강의와 실습', goals: ['합성 목표 A'], weeks: [{ from: 1, topic: '합성 주차 A' }] },
  { course_id: 9, syllabus_id: 'synthetic-b', section: 'SWE3004-42', professor: '합성 테스트 교수 B', term: '2026-2', language: '영어', format: '강의와 토론', goals: ['합성 목표 B'], weeks: [{ from: 1, topic: '합성 주차 B' }] },
];
async function comparison(followup: boolean) {
  const question = '운영체제 41분반과 42분반을 비교해 줘';
  const body: ChatBody = {
    persona: 'industry', text: followup ? '그럼 두 분반 중 나한테 더 맞는 쪽은?' : question,
    result: { code: 'JM-WK', type: '메이커', field: '웹·앱 서비스', tags: ['서비스 개발'] },
    plan: { main: 'industry', semesters: [] }, candidates: {}, taken: ['자료구조개론'], taking: ['운영체제'],
    history: followup ? [{ role: 'user', text: question }] : [],
  };
  const syllabus = await retrieveSyllabus(body, {
    lookup: async () => [9], sections: async () => rows,
    embed: async () => { throw new Error('Section comparison must load reviewed profiles directly'); },
    match: async () => { throw new Error('Section comparison must bypass vector ranking'); },
  });
  const request = buildChatRequest(body, { model: 'gpt-6.1-terra', effort: 'medium', syllabus });
  const codes = targetCourseCodes(body), sections = syllabus.hits.map(h => h.section);
  assert.deepEqual(codes, ['SWE3004']);
  assert.deepEqual(sections, ['SWE3004-41', 'SWE3004-42']);
  const answerSchema = request.text.format.schema.properties.answer as { maxLength: number };
  assert.equal(answerSchema.maxLength, 2400);
  return {
    label: followup ? '후속 분반 비교' : '직접 분반 비교',
    summary: { question: body.text, target_course_codes: codes, sections, answer_max_length: 2400, syllabus_source: 'synthetic fixtures; not production DB' },
    body, retrieval_query: embeddingInput(body), syllabus, request,
  };
}

const recommendations = [
  await recommendation('3-1 → 3-2', { ...sampleInput({ taken: ['db', 'ds'] }), taking: ['os'], completedRequirements: ['req_intern'] }),
  await recommendation('2-2 → 3-1', { ...sampleInput({ grade: 2, semester: 2, taken: ['intro', 'ps'] }), taking: ['ds'] }),
  await recommendation('2-2 → 3-1 (학습 선호 입력 후)', { ...sampleInput({ grade: 2, semester: 2, taken: ['intro', 'ps'] }), taking: ['ds'], takenPreference: { intro: 'like', ps: 'dislike' } }),
];
const comparisons = [await comparison(false), await comparison(true)];
const report = { mode: 'offline-request-preview', llmInvoked: false, productionDbQueried: false, recommendations, comparisons };
await mkdir('report', { recursive: true });
await writeFile('report/ai-input-examples.json', JSON.stringify(report, null, 2) + '\n', 'utf8');
console.log(JSON.stringify({ mode: report.mode, llmInvoked: false, productionDbQueried: false, recommendations: recommendations.map(x => ({ label: x.label, ...x.summary })), comparisons: comparisons.map(x => ({ label: x.label, ...x.summary })), report: 'report/ai-input-examples.json' }, null, 2));
