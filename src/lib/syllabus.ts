import { supabase, requireAccessToken } from './supabase';

export interface SyllabusRow {
  id: string;
  section: string;
  term: string;
  professor: string | null;
  credits: number | null;
  language: string | null;
  format: string | null;
  schedule: string | null;
  room: string | null;
  textbook: string | null;
  summary: string | null;
  goals: string[];
  prereq_text: string[];
  weeks: { topic: string; month?: number; from?: number; to?: number; order?: number }[];
}

export const SYLLABUS_TERM = '2026-2';
export function weekLabel(w: SyllabusRow['weeks'][number]): string {
  if (w.month != null) return `${w.month}월`;
  if (w.from != null) return `${w.from}${w.to != null && w.to !== w.from ? `–${w.to}` : ''}주`;
  if (w.order != null) return `${w.order}번`;
  return '주제';
}

/** 학수번호로 분반을 조회한다. 숫자 DB ID와 웹 ID를 혼동하지 않는다. */
export async function fetchSyllabi(courseCode: string | undefined, signal: AbortSignal): Promise<SyllabusRow[]> {
  if (!supabase || !courseCode || !/^[A-Za-z0-9]+$/.test(courseCode)) return [];
  await requireAccessToken();
  if (signal.aborted) return [];
  const { data, error } = await supabase.from('syllabi')
    .select('id,section,term,professor,credits,language,format,schedule,room,textbook,summary,goals,prereq_text,weeks')
    .eq('term', SYLLABUS_TERM).eq('reviewed', true)
    .like('section', `${courseCode}-%`).order('section').abortSignal(signal);
  if (error) throw error;
  return (data ?? []) as SyllabusRow[];
}
