import { ACTIVITY_PROGRAMS } from './activityCatalog';

export type ActivityPersona = 'industry' | 'grad';

export function rankActivityPrograms(
  persona: ActivityPersona,
  skip: string[] = [],
  limit = ACTIVITY_PROGRAMS.length,
) {
  const excluded = new Set(skip);
  const weightKey =
    persona === 'industry' ? 'industry_weight' : 'grad_weight';

  return ACTIVITY_PROGRAMS
    .filter(p => !excluded.has(p.program_id))
    .sort((a, b) =>
      b[weightKey] - a[weightKey] ||
      a.program_id.localeCompare(b.program_id)
    )
    .slice(0, limit);
}
