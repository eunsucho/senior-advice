// 판정 규칙 — 검사 v6 (동의 5점)
import { CONSISTENCY_PAIRS, JG_ITEMS, MS_ITEMS, ROLE_QUESTIONS, SCENES, TIEBREAK, type BipolarItem, type Field, type Role, type Scene } from '../data/survey';
import type { TypeCode } from '../data/profiles';

export interface Answers {
  /** 동의 문항: 0(전혀 아니다) … 2(보통) … 4(매우 그렇다) */
  bip: Record<string, number>;
  /** 고른 키워드 id, 고른 순서대로 (최대 3) */
  scenes: string[];
  /** 고른 키워드의 분야, 고른 순서대로 */
  fields?: Field[];
  /** 처음 고른 키워드의 분야. 고른 개수와 관계없이 결과 분야가 된다 */
  fieldPick?: Field;
  /** 역할 문항: 선택지 index */
  roles: Partial<Record<'Q12' | 'Q13', number>>;
}

export const emptyAnswers = (): Answers => ({ bip: {}, scenes: [], roles: {} });

export type Level = 1 | 2 | 3; // 1 양쪽 균형 · 2 보통 선호 · 3 강한 선호
export const LEVEL_NAME: Record<Level, string> = { 1: '양쪽 균형', 2: '보통 선호', 3: '강한 선호' };

/** 동의 정도를 +쪽(M·J) 점수로 바꾼다: 매우 그렇다 +2 … 전혀 아니다 −2, 문장이 S·G 쪽이면 부호를 뒤집는다 */
export function itemScore(item: BipolarItem, v: number | undefined): number | null {
  if (v === undefined || v === null) return null;
  const raw = v - 2;
  const positive = item.pole === 'M' || item.pole === 'J';
  return positive ? raw : -raw;
}

function sum(items: BipolarItem[], a: Answers) {
  let s = 0;
  let n = 0;
  for (const it of items) {
    const v = itemScore(it, a.bip[it.id]);
    if (v !== null) {
      s += v;
      n++;
    }
  }
  return { s, n };
}

function level(total: number, inconsistent: boolean): Level {
  const base: Level = Math.abs(total) >= 6 ? 3 : Math.abs(total) >= 3 ? 2 : 1;
  return Math.max(1, base - (inconsistent ? 1 : 0)) as Level;
}

/** 반대 방향으로 묻는 쌍이 정반대 끝(±2, ∓2)으로 갈렸는지 */
function inconsistent(a: Answers, x: BipolarItem, y: BipolarItem) {
  const p = itemScore(x, a.bip[x.id]);
  const q = itemScore(y, a.bip[y.id]);
  return p !== null && q !== null && p * q === -4;
}

export function needsTiebreak(a: Answers): boolean {
  const { s, n } = sum(JG_ITEMS, a);
  return n === JG_ITEMS.length && Math.abs(s) <= 2;
}

/** 고른 키워드를 순서대로. 예전 화면의 답은 분야를 먼저 골랐으므로 그 분야의 것을 맨 앞에 둔다 */
export function pickedScenes(a: Answers): Scene[] {
  const list = a.scenes.flatMap((id) => SCENES.find((s) => s.id === id) ?? []);
  const main = list.find((s) => s.field === a.fieldPick);
  return main ? [main, ...list.filter((s) => s !== main)] : list;
}

export function fieldCounts(scenes: string[]): Record<Field, number> {
  const c: Record<Field, number> = { A: 0, S: 0, W: 0, X: 0 };
  for (const id of scenes) {
    const sc = SCENES.find((x) => x.id === id);
    if (sc) c[sc.field]++;
  }
  return c;
}

/** 장면으로 분야가 하나로 안 정해지면 동점인 분야들을 돌려준다 */
export function fieldTie(scenes: string[]): Field[] | null {
  const c = fieldCounts(scenes);
  const max = Math.max(...Object.values(c));
  if (max === 0) return null;
  const top = (Object.keys(c) as Field[]).filter((f) => c[f] === max);
  return top.length > 1 ? top : null;
}

export interface Result {
  appSum: number;
  carSum: number;
  app: 'M' | 'S';
  car: 'J' | 'G';
  appLevel: Level;
  carLevel: Level;
  usedTiebreak: boolean;
  type: TypeCode;
  field: Field;
  tags: string[];
  role1: Role;
  role2: Role | null;
  code: string;
}

export function isComplete(a: Answers): boolean {
  const all = [...MS_ITEMS, ...JG_ITEMS];
  if (all.some((it) => a.bip[it.id] === undefined)) return false;
  if (needsTiebreak(a) && a.bip[TIEBREAK.id] === undefined) return false;
  if (a.scenes.length < 1 || a.scenes.length > 3) return false;
  if (fieldTie(a.scenes) && !a.fieldPick) return false;
  return ROLE_QUESTIONS.every((q) => a.roles[q.id] !== undefined);
}

export function computeResult(a: Answers): Result {
  const ms = sum(MS_ITEMS, a);
  const jg = sum(JG_ITEMS, a);
  const sQ1 = itemScore(MS_ITEMS[0], a.bip.Q1) ?? 0;

  const app: 'M' | 'S' = ms.s > 0 ? 'M' : ms.s < 0 ? 'S' : sQ1 < 0 ? 'S' : 'M';

  const tbNeed = jg.n === JG_ITEMS.length && Math.abs(jg.s) <= 2;
  const tb = tbNeed ? itemScore(TIEBREAK, a.bip[TIEBREAK.id]) ?? 0 : 0;
  // 추가 문항도 가운데고 합계도 0이면 취업(현직자 선배)으로 본다
  const car: 'J' | 'G' = tb > 0 ? 'J' : tb < 0 ? 'G' : jg.s < 0 ? 'G' : 'J';

  const pick = (items: BipolarItem[], id: string) => items.find((i) => i.id === id)!;
  const appLevel = level(ms.s, inconsistent(a, pick(MS_ITEMS, CONSISTENCY_PAIRS.app[0]), pick(MS_ITEMS, CONSISTENCY_PAIRS.app[1])));
  const carLevel = level(jg.s, inconsistent(a, pick(JG_ITEMS, CONSISTENCY_PAIRS.car[0]), pick(JG_ITEMS, CONSISTENCY_PAIRS.car[1])));

  // 분야
  const counts = fieldCounts(a.scenes);
  const tie = fieldTie(a.scenes);
  let field: Field;
  if (tie) field = a.fieldPick && tie.includes(a.fieldPick) ? a.fieldPick : tie[0];
  else field = (Object.keys(counts) as Field[]).reduce((p, f) => (counts[f] > counts[p] ? f : p), 'A' as Field);
  if (a.fieldPick && !tie) field = a.fieldPick; // 직접 고른 분야가 있으면 따름

  const tags = [...new Set(pickedScenes(a).filter((s) => s.field === field).map((s) => s.tag))];

  // 역할: Q12 2점 + Q13 1점
  const pts: Record<Role, number> = { P: 0, U: 0, K: 0 };
  const picked: Partial<Record<'Q12' | 'Q13', Role>> = {};
  for (const q of ROLE_QUESTIONS) {
    const i = a.roles[q.id];
    if (i === undefined) continue;
    const r = q.options[i].role;
    picked[q.id] = r;
    pts[r] += q.weight;
  }
  const role1 = (Object.keys(pts) as Role[]).reduce((p, r) => (pts[r] > pts[p] ? r : p), picked.Q12 ?? 'P');
  const role2 = picked.Q13 && picked.Q13 !== role1 ? picked.Q13 : null;

  const type = (car + app) as TypeCode;
  return {
    appSum: ms.s,
    carSum: jg.s,
    app,
    car,
    appLevel,
    carLevel,
    usedTiebreak: tb !== 0,
    type,
    field,
    tags,
    role1,
    role2,
    code: `${type}-${field}${role1}`,
  };
}

/** 이웃 유형 (경계일 때 같이 보여 줄 유형) */
export function neighborTypes(r: Result): TypeCode[] {
  const out: TypeCode[] = [];
  if (r.appLevel === 1) out.push((r.car + (r.app === 'M' ? 'S' : 'M')) as TypeCode);
  if (r.carLevel === 1) out.push(((r.car === 'J' ? 'G' : 'J') + r.app) as TypeCode);
  return out;
}

/** 그림에서 점을 찍을 축 값. 추가 문항으로 정해진 사람도 결과와 같은 쪽에 찍히게 한다 (plus = 취업·문제 정의 쪽) */
export const axisAt = (sum: number, plus: boolean) => (plus ? Math.max(0.8, sum) : Math.min(-0.8, sum));
