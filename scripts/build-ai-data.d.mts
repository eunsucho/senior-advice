// build-ai-data.mjs의 공개 인터페이스에 대한 TypeScript 타입 선언.
export function build(): { files: Record<string, string>; report: { mapped: number; byName: string[]; unmapped: unknown[]; aiOnly: unknown[] } };
export function buildMapping(web: any[], aiCourses: any[]): { slugToAi: Record<string, string>; how: Record<string, string>; unmapped: unknown[]; aiOnly: unknown[] };
export const FIELD_WEB_TO_AI: Record<string, string>;
