// 오늘 날짜와 학기 시기. 새 학기 점검(홈 팝업)과 되짚어 보기(플랜)가 같이 쓴다.
import type { Profile } from '../logic/plan';

const KEY = 'kz:now';
/** 오늘. 시연할 때는 주소에 ?now=2027-02-20 을 붙이면 그날로 본다 (?now=off 로 해제) */
export function today(): Date {
  try {
    const s = localStorage.getItem(KEY);
    if (s && !Number.isNaN(Date.parse(s))) return new Date(s);
  } catch {
    /* 저장소를 못 쓰면 실제 날짜 */
  }
  return new Date();
}
/** 시연용 날짜를 바꾼다. null 이면 실제 날짜 */
export function setNow(v: string | null) {
  try {
    if (v) localStorage.setItem(KEY, v);
    else localStorage.removeItem(KEY);
  } catch {
    /* 저장소를 못 쓰면 실제 날짜 */
  }
}
export function readNowParam() {
  const v = new URLSearchParams(location.search).get('now');
  if (!v) return;
  setNow(v === 'off' ? null : v);
}

/** 수강신청 무렵부터 개강 뒤 3주까지 (월-일). 학교 일정이 바뀌면 여기만 고친다 */
const WINDOWS = [
  { sem: 1 as const, from: 210, to: 321 },
  { sem: 2 as const, from: 810, to: 921 },
];

/** 새 학기 점검 기간이면 그 학기 ('2027-1'), 아니면 null */
export function checkinTerm(d = today()): { id: string; semester: 1 | 2 } | null {
  const md = (d.getMonth() + 1) * 100 + d.getDate();
  const w = WINDOWS.find((x) => md >= x.from && md <= x.to);
  return w ? { id: `${d.getFullYear()}-${w.sem}`, semester: w.sem } : null;
}

export function nextProfile(p: Profile): Profile {
  if (p.grade >= 5) return p;
  if (p.semester === 1) return { ...p, semester: 2 };
  return p.grade === 4 ? { ...p, grade: 5, semester: 1 } : { ...p, grade: p.grade + 1, semester: 1 };
}
