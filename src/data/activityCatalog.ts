import generated from './activities.generated.json';

export const ACTIVITY_TYPES = [
  'ACT_ACADEMIC_PROJECT',
  'ACT_INDUSTRY_PROJECT',
  'ACT_INTERN',
  'ACT_JOB_FAIR',
  'ACT_RESEARCH',
] as const;

export type ActivityType = typeof ACTIVITY_TYPES[number];

export const WEIGHT_LABELS = {
  3: '높음 — 우선 추천',
  2: '보통 — 일반 추천',
  1: '낮음 — 보조 추천',
} as const;

export const WEIGHT_GUIDANCE =
  '가중치: 3=높음(우선 추천), 2=보통(일반 추천), 1=낮음(보조 추천). ' +
  '개발팀의 초기 휴리스틱이며 실증적으로 최적화된 수치가 아니다.';

export function validateActivityCatalog(rows: unknown[]): void {
  const ids = new Set<string>();
  const urls = new Set<string>();

  for (const row of rows) {
    const p = row as Record<string, unknown>;

    if (!p.id || typeof p.id !== 'string' || ids.has(p.id)) {
      throw new Error('Invalid or duplicate program ID');
    }

    if (!ACTIVITY_TYPES.includes(p.type as ActivityType)) {
      throw new Error('Invalid activity type');
    }

    if (typeof p.sourceUrl !== 'string' ||
        !p.sourceUrl.startsWith('https://') ||
        urls.has(p.sourceUrl)) {
      throw new Error('Invalid or duplicate source URL');
    }

    if (![
      'individual', 'team', 'both', 'unknown',
      'individual_inferred', 'both_inferred',
    ].includes(String(p.participation))) {
      throw new Error('Invalid participation mode');
    }

    ids.add(p.id);
    urls.add(p.sourceUrl);
  }
}

export const ACTIVITY_PROGRAMS = generated.programs;
export const ACTIVITY_CATEGORIES = generated.categories;

validateActivityCatalog(
  ACTIVITY_PROGRAMS.map(p => ({
    id: p.program_id,
    type: p.activity_type_id,
    sourceUrl: p.source_url,
    participation: p.participation_mode,
  }))
);
