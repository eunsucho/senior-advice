// AI 파이프라인(지원 님 ai/)이 Edge(Deno)에서 쓰는 데이터 모듈을 만든다. 런타임 파일 읽기·JSON import 속성·.txt import 를 쓰지 않도록
// 전부 일반 .mjs/.ts 모듈로 굳힌다.
// 사용: node scripts/build-ai-data.mjs   (결과는 git 에 포함, 테스트가 최신인지 검사한다)
// 입력: supabase/functions/_shared/ai/prompts/*.txt, decision-examples.json,
//       scripts/data/ai-source/{courses,survey,interest-definitions}.json (origin/jiwon/ai ai-prototype/data 사본),
//       src/data/catalog.generated.json (웹 76과목)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const R = (...p) => path.join(root, ...p);
const json = (...p) => JSON.parse(fs.readFileSync(R(...p), 'utf8'));
const SHARED = 'supabase/functions/_shared';

/** 웹 분야 코드 -> AI 분야 코드 (지원 님 survey.json 은 A/E/W/C/T) */
export const FIELD_WEB_TO_AI = { A: 'A', S: 'E', W: 'W', X: 'C' };

const norm = (s) => s.replace(/[\s·\-_()（）]/g, '').toLowerCase();

export function buildMapping(web, aiCourses) {
  const byCode = new Map(aiCourses.filter((c) => c.official_code).map((c) => [c.official_code, c]));
  const byName = new Map();
  for (const c of aiCourses) byName.set(norm(c.course_name), [...(byName.get(norm(c.course_name)) ?? []), c]);
  const slugToAi = {};
  const how = {};
  const unmapped = [];
  const used = new Set();
  for (const c of web) {
    let a = c.courseCode ? byCode.get(c.courseCode) : undefined;
    let h = 'code';
    if (!a) {
      const l = (byName.get(norm(c.name)) ?? []).filter((x) => !used.has(x.course_id));
      if (l.length === 1) {
        a = l[0];
        h = 'name';
      } else h = l.length > 1 ? 'ambiguous' : 'none';
    }
    if (a && !used.has(a.course_id)) {
      slugToAi[c.id] = a.course_id;
      how[c.id] = h;
      used.add(a.course_id);
    } else unmapped.push({ id: c.id, name: c.name, courseCode: c.courseCode ?? null, reason: h });
  }
  return { slugToAi, how, unmapped, aiOnly: aiCourses.filter((a) => !used.has(a.course_id)).map((a) => ({ course_id: a.course_id, course_name: a.course_name })) };
}

// 개설여부 기준: Supabase courses.offered_status (2026-2 GLS 수업계획서 목록에 있으면 개설)
const OFFER_MEANING = {
  confirmed: '2026-2학기 GLS 수업계획서 목록에 있어 개설이 확인된 과목',
  unconfirmed: '2026-2학기 개설 여부를 확인하지 못한 과목(개설 불확실)',
  not_offered: '2026-2학기 GLS 수업계획서 목록에 없는 과목(이번 학기 미개설로 봄)',
};

export function build() {
  const web = json('src/data/catalog.generated.json');
  const ai = json('scripts/data/ai-source/courses.json');
  const survey = json('scripts/data/ai-source/survey.json');
  const interests = json('scripts/data/ai-source/interest-definitions.json');
  const { slugToAi, how, unmapped, aiOnly } = buildMapping(web, ai.courses);
  const aiById = Object.fromEntries(ai.courses.map((c) => [c.course_id, c]));
  const nameOf = Object.fromEntries(web.map((c) => [c.id, c.name]));

  const webSlim = web.map((c) => ({
    id: c.id, name: c.name, cat: c.cat, term: c.term, field: c.field ?? null, subs: c.subs ?? [], theory: !!c.theory, tenK: !!c.tenK,
    pre: c.pre ?? [], lean: c.lean ?? null, offered: c.offered ?? 'unconfirmed', courseCode: c.courseCode ?? null,
    excludeFromRec: !!c.excludeFromRec, termUnknown: !!c.termUnknown,
  }));

  // 모델이 보는 카탈로그. 정적 값만 여기서 만들고, 학생마다 달라지는 값(이수 여부 등)은 코드가 처리한다.
  const catalog = web.map((c) => {
    const a = aiById[slugToAi[c.id]];
    if (!a) {
      throw new Error(`AI 과목 매핑 실패: ${c.name} (${c.id})`);
    }
    const notes = [...(a.notes ?? [])];
    if (c.subs?.length) notes.push(`세부 분야: ${c.subs.join(', ')}`);
    if (c.theory) notes.push('이론 성격 과목');
    if (c.tenK) notes.push('1만라인프로젝트 지정 과목');
    if (c.termUnknown) notes.push('로드맵에 학년·학기가 없어 권장 학기가 없음');
    const [yy, tt] = c.term.split('-').map(Number);
    return {
      course_id: a.course_id,
      // 공식 학사 정보는 DB 기반 카탈로그를 사용한다.
      official_code: c.courseCode ?? null,
      code_status: c.courseCode ? 'official' : 'pending',
      course_name: c.name,
      credits: c.credits ?? null,
      categories: a.categories,
      field_main: c.field ? FIELD_WEB_TO_AI[c.field] : null,
      modifiers: a.modifiers,
      roadmap_positions: c.termUnknown ? [] : [{ year: yy, term: tt }],
      notes,
      description: a.description,
      description_source: a.description_source,
      prerequisites: (c.pre ?? []).map((p) => ({ course_id: slugToAi[p], course_name: nameOf[p] ?? p })),
      offered_terms: { status: c.offered ?? 'unconfirmed', recommended_term: c.termUnknown ? null : c.term, meaning: OFFER_MEANING[c.offered ?? 'unconfirmed'] },
    };
  });

  const definition = {
    fields: survey.fields,
    axes: survey.axes,
    roles: survey.roles,
    scale: [],
    questions: [],
  };

  const header = '// 자동 생성 파일 — 직접 고치지 않는다. node scripts/build-ai-data.mjs\n';
  const files = {};

  const activityCatalog = json('src/data/activities.generated.json');
  const categoryById = Object.fromEntries(
    activityCatalog.categories.map(c => [c.activity_type_id, c])
  );

  const activities = activityCatalog.programs.map(p => ({
    activity_id: p.program_id,
    activity_type_id: p.activity_type_id,
    name: p.name,
    kind: categoryById[p.activity_type_id].name,
    purpose: p.description,
    eligibility: p.eligibility,
    application_mode: p.application_mode,
    participation_mode: p.participation_mode,
    participation_detail: p.participation_detail,
    industry_linked: p.industry_linked,
    field_tags: p.field_tags,
    deliverable: p.deliverable,
    industry_weight: p.industry_weight,
    grad_weight: p.grad_weight,
    source_url: p.source_url,
    posted_at: p.posted_at,
  }));

  files[`${SHARED}/ai/activities.mjs`] =
    header +
    `export const ACTIVITIES = ${JSON.stringify(activities, null, 2)};\n`;


  const prompts = {};
  for (const f of fs.readdirSync(R(SHARED, 'ai/prompts')).sort()) if (f.endsWith('.txt')) prompts[f.replace(/\.txt$/, '')] = fs.readFileSync(R(SHARED, 'ai/prompts', f), 'utf8');
  // 웹 채팅과 독립 AI 모듈이 같은 상담 범위 정책을 가장 먼저 읽는다.
  const scope = prompts['chat-scope'];
  prompts.chat = `${scope}\n\n${prompts.chat}`;
  files[`${SHARED}/chat-policy.generated.ts`] = `${header}export const CHAT_SCOPE_POLICY = ${JSON.stringify(scope)};\n`;
  files[`${SHARED}/ai/prompts.generated.mjs`] = `${header}export const PROMPTS = ${JSON.stringify(prompts, null, 1)};\n`;
  files[`${SHARED}/ai/examples.generated.mjs`] = `${header}export const EXAMPLES = ${JSON.stringify(json(SHARED, 'ai/decision-examples.json'))};\n`;

  // 졸업요건: 웹 src/data/graduation.ts 의 복사본 (Edge 는 supabase/ 밖 파일을 import 하지 않는다). graduation.ts 의 값은 build-catalog.mjs 가 Supabase graduation_summary 로 채운다.
  files[`${SHARED}/data/graduation.generated.ts`] = `${header}${fs.readFileSync(R('src/data/graduation.ts'), 'utf8')}`;
  files[`${SHARED}/data/ai-data.generated.ts`] =
    `${header}/* eslint-disable */\n// @ts-nocheck\n` +
    `export const WEB_COURSES = ${JSON.stringify(webSlim)};\n` +
    `export const SLUG_TO_AI = ${JSON.stringify(slugToAi)};\n` +
    `export const MAP_HOW = ${JSON.stringify(how)};\n` +
    `export const AI_CATALOG = ${JSON.stringify(catalog)};\n` +
    `export const AI_DEFINITION = ${JSON.stringify(definition)};\n` +
    `export const AI_INTERESTS = ${JSON.stringify(interests)};\n`;
  return { files, report: { mapped: Object.keys(slugToAi).length, byName: Object.entries(how).filter(([, v]) => v === 'name').map(([k]) => k), unmapped, aiOnly } };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { files, report } = build();
  for (const [p, c] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(R(p)), { recursive: true });
    fs.writeFileSync(R(p), c);
    console.log('wrote', p, c.length);
  }
  console.log(JSON.stringify(report, null, 1));
}
