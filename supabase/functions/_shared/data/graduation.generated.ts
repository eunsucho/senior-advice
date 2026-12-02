// 자동 생성 파일 — 직접 고치지 않는다. node scripts/build-ai-data.mjs
// 졸업요건 조회. 값은 Supabase graduation_summary 표(백엔드 규성 님 관리)에서 온다.
// scripts/pull-supabase-data.mjs 가 표를 받고, scripts/build-catalog.mjs 가 아래 생성 구역(ROWS)을 채운다.
// 다른 코드는 getGraduationRequirement 를 통해서만 요건을 읽는다.
// 이 파일은 scripts/build-ai-data.mjs 가 Edge 용(supabase/functions/_shared/data/graduation.generated.ts)으로 그대로 복사한다.

export interface GraduationRequirement {
  /** 이 요건이 적용되는 학번 범위 (뒤 2자리, toYear 없으면 상한 없음) */
  fromYear: number;
  toYear?: number;
  /** 전공코어 이수 과목 수 (foundationIncluded 면 기초필수 4개 포함) */
  coreRequired: number;
  /** 기초필수 4개가 coreRequired 에 포함되는지 (24학번 이후 true, 그 전은 기초필수가 없어 false) */
  foundationIncluded: boolean;
  /** 자유 선택 코어 수 = coreRequired - 기초필수 4 (foundationIncluded 일 때, 계산값) */
  coreFreeRequired: number;
  /** 전공심화 이수 과목 수 */
  advancedRequired: number;
  /** 졸업평가 인턴십이 필요한지 (null 이면 미확인) */
  internshipRequired: boolean | null;
  /** 1만라인프로젝트 지정 과목 이수 수 (22학번부터 2, 그 전은 0). Supabase graduation_requirements 의 10k_major_2022-2023·10k_major_2024~ 기준 */
  tenKRequired: number;
  source: 'supabase';
  notes: string;
}

interface GraduationRow {
  fromYear: number;
  toYear: number | null;
  coreRequired: number;
  foundationIncluded: boolean;
  advancedRequired: number;
  internshipRequired: boolean | null;
}

// <generated:graduation_summary>
// scripts/build-catalog.mjs 가 hpyjjdsvccxwgefklizj.supabase.co public.graduation_summary (2026-12-02T03:30:00Z) 로 채운다. 직접 고치지 않는다.
const ROWS: GraduationRow[] = [
  {
    "fromYear": 0,
    "toYear": 16,
    "coreRequired": 11,
    "foundationIncluded": false,
    "advancedRequired": 7,
    "internshipRequired": false
  },
  {
    "fromYear": 17,
    "toYear": 21,
    "coreRequired": 11,
    "foundationIncluded": false,
    "advancedRequired": 7,
    "internshipRequired": true
  },
  {
    "fromYear": 22,
    "toYear": 23,
    "coreRequired": 11,
    "foundationIncluded": false,
    "advancedRequired": 7,
    "internshipRequired": true
  },
  {
    "fromYear": 24,
    "toYear": null,
    "coreRequired": 7,
    "foundationIncluded": true,
    "advancedRequired": 11,
    "internshipRequired": true
  }
];
// </generated:graduation_summary>

const FOUNDATION_COUNT = 4; // 기초필수 4개 고정
/** 1만라인프로젝트: 22학번부터 지정 과목 2과목 (상세 규칙 10k_major_2022-2023, 10k_major_2024~) */
const TEN_K_FROM_YEAR = 22;
const TEN_K_COUNT = 2;
/** 서비스 대상 학번의 시작. 12/2 부터 모든 학번 (Supabase graduation_summary 에 ~16·17~21·22~23·24~ 가 있다). 학번 선택 화면(Grade.tsx)과 같이 본다. */
export const SERVICE_FROM_YEAR = 0;

/** 학번 → 졸업요건. 표에 해당 학번이 없으면 null. */
export function getGraduationRequirement(entryYear: number): GraduationRequirement | null {
  if (!Number.isFinite(entryYear) || entryYear < SERVICE_FROM_YEAR) return null;
  const row = ROWS.find((r) => r.fromYear <= entryYear && (r.toYear == null || entryYear <= r.toYear));
  if (!row) return null;
  return {
    fromYear: row.fromYear,
    ...(row.toYear != null ? { toYear: row.toYear } : {}),
    coreRequired: row.coreRequired,
    foundationIncluded: row.foundationIncluded,
    coreFreeRequired: row.foundationIncluded ? row.coreRequired - FOUNDATION_COUNT : row.coreRequired,
    advancedRequired: row.advancedRequired,
    internshipRequired: row.internshipRequired,
    tenKRequired: entryYear >= TEN_K_FROM_YEAR ? TEN_K_COUNT : 0,
    source: 'supabase',
    notes: `Supabase graduation_summary (${row.fromYear}~${row.toYear ?? ''}학번)`,
  };
}
