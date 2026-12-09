// Supabase 의 백엔드 데이터 표를 scripts/data/supabase_*.json 으로 받는다 (읽기만, anon 키).
// 받은 파일은 git 에 넣고, build-catalog.mjs 가 이 파일로 웹·AI 데이터를 만든다.
// 사용: VITE_SUPABASE_URL=... VITE_SUPABASE_ANON_KEY=... node scripts/pull-supabase-data.mjs
//       (.env 에 두 값이 있으면 node --env-file=.env scripts/pull-supabase-data.mjs)
// 파일 형식은 백엔드 kyusung/crawler backend/db/supabase_*.json 과 같다: { exported_from, exported_at, row_count, rows }
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const url = (process.env.VITE_SUPABASE_URL ?? '').replace(/\/+$/, '');
const key = process.env.VITE_SUPABASE_ANON_KEY ?? '';
if (!url || !key) {
  console.error('VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY 가 필요해요 (.env). service_role 키는 쓰지 않는다.');
  process.exit(1);
}

// 표 이름 -> 정렬 기준 (파일 내용이 매번 같은 순서가 되도록)
const TABLES = {
  courses: 'id',
  course_prerequisites: 'course_id,prereq_course_id',
  graduation_summary: 'entry_year_from',
  activity_categories: 'activity_type_id',
  activity_programs: 'program_id',
};

// numeric 열이 3.0 처럼 오면 3 으로 (백엔드 export_supabase.py 와 같은 규칙)
const tidy = (v) => (typeof v === 'number' && Number.isInteger(v) ? Math.trunc(v) : v);

for (const [table, order] of Object.entries(TABLES)) {
  const res = await fetch(`${url}/rest/v1/${table}?select=*&order=${order}`, {
    headers: { apikey: key, Authorization: `Bearer ${key}`, Accept: 'application/json' },
  });
  if (!res.ok) {
    console.error(`${table}: HTTP ${res.status} ${await res.text()}`);
    process.exit(1);
  }
  const rows = (await res.json()).map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, tidy(v)])));
  if (!rows.length) {
    console.error(`${table}: 0행 — 덮어쓰지 않는다`);
    process.exit(1);
  }
  const out = { exported_from: `${new URL(url).host} public.${table}`, exported_at: new Date().toISOString().replace(/\.\d+Z$/, 'Z'), row_count: rows.length, rows };
  const file = path.join(root, 'scripts/data', `supabase_${table}.json`);
  fs.writeFileSync(file, JSON.stringify(out, null, 1) + '\n');
  console.log(`${table}: ${rows.length}행 -> ${path.relative(root, file)}`);
}
