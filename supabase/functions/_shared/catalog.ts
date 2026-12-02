// 웹 카탈로그 ↔ AI 카탈로그 식별자 변환. 데이터는 scripts/build-ai-data.mjs 가 만든 생성 파일이다.
import { AI_CATALOG, MAP_HOW, SLUG_TO_AI, WEB_COURSES } from './data/ai-data.generated.ts';
import type { AiCourse, WebCourse } from './types.ts';

export const COURSES = WEB_COURSES as WebCourse[];
export const BY_SLUG: Record<string, WebCourse> = Object.fromEntries(COURSES.map((c) => [c.id, c]));
export const CATALOG = AI_CATALOG as AiCourse[];
export const AI_BY_ID: Record<string, AiCourse> = Object.fromEntries(CATALOG.map((c) => [c.course_id, c]));
export const slugToAi = (slug: string): string | undefined => (SLUG_TO_AI as Record<string, string>)[slug];
export const AI_TO_SLUG: Record<string, string> = Object.fromEntries(Object.entries(SLUG_TO_AI as Record<string, string>).map(([s, a]) => [a, s]));
export const aiToSlug = (id: string): string | undefined => AI_TO_SLUG[id];
export const mapHow = MAP_HOW as Record<string, 'code' | 'name'>;
