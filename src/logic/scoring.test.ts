import { describe, expect, it } from 'vitest';
import { COURSES } from '../data/catalog';
import { subsOf } from '../data/fieldGuide';
import { KEYWORD_GROUPS, SCENES, type Field } from '../data/survey';
import { getState, migrateLegacyFields, setKeywords } from '../state/store';
import { computeResult, emptyAnswers, isComplete, needsTiebreak, pickedScenes, type Answers } from './scoring';

// 검사 v6: 답은 0(전혀 아니다)…4(매우 그렇다). Q1·Q3·Q5=M, Q2·Q4=S / Q7·Q9=J, Q8·Q10·Q11=G, Q11-1=J
function make(ms: number[], jg: number[], scenes: string[], roles: [number, number], tb?: number): Answers {
  const a = emptyAnswers();
  ['Q1', 'Q2', 'Q3', 'Q4', 'Q5'].forEach((q, i) => (a.bip[q] = ms[i]));
  ['Q7', 'Q8', 'Q9', 'Q10', 'Q11'].forEach((q, i) => (a.bip[q] = jg[i]));
  if (tb !== undefined) a.bip['Q11-1'] = tb;
  a.scenes = scenes;
  a.roles = { Q12: roles[0], Q13: roles[1] };
  return a;
}

describe('computeResult (검사 v6 판정)', () => {
  it('뚜렷한 메이커 · 웹 · 태그 중복 제거', () => {
    const r = computeResult(make([4, 0, 4, 0, 4], [4, 0, 4, 0, 0], ['SC03', 'SC08', 'SC13'], [1, 1]));
    expect(r).toMatchObject({ appSum: 10, carSum: 10, type: 'JM', field: 'W', role1: 'U', role2: null, code: 'JM-WU', appLevel: 3, carLevel: 3 });
    expect(r.tags).toEqual(['서비스 개발', '인터랙션·그래픽스']);
  });

  it('뚜렷한 탐구자 · AI', () => {
    const r = computeResult(make([0, 4, 0, 4, 0], [0, 4, 0, 4, 4], ['SC01', 'SC06', 'SC11'], [2, 2]));
    expect(r).toMatchObject({ appSum: -10, carSum: -10, type: 'GS', field: 'A', code: 'GS-AK' });
    expect(r.tags).toEqual(['비전', '언어·생성', '데이터·추천']);
  });

  it('진로 경계 → 추가 문항으로 대학원', () => {
    const a = make([1, 3, 1, 3, 1], [2, 2, 2, 2, 2], ['SC04', 'SC09'], [0, 2], 0); // 진로 0 → 추가 문항 '취업' 비동의 → 대학원
    expect(needsTiebreak(a)).toBe(true);
    const r = computeResult(a);
    expect(r).toMatchObject({ appSum: -5, carSum: 0, car: 'G', type: 'GS', field: 'X', role1: 'P', role2: 'K', usedTiebreak: true, carLevel: 1, appLevel: 2 });
  });

  it('추가 문항도 가운데고 진로 합계가 0이면 취업', () => {
    const a = make([2, 2, 2, 2, 2], [1, 1, 2, 2, 2], ['SC04', 'SC09'], [0, 2], 2); // Q7은 대학원 쪽, Q8은 취업 쪽
    expect(computeResult(a)).toMatchObject({ carSum: 0, car: 'J' });
  });

  it('데이터베이스 키워드는 데이터·백엔드 태그, 다른 분야 키워드는 태그에 안 들어간다', () => {
    const a = make([4, 0, 4, 0, 4], [4, 0, 4, 0, 0], ['SC15', 'SC07', 'SC13'], [2, 2]);
    a.fieldPick = 'W';
    expect(computeResult(a)).toMatchObject({ field: 'W', tags: ['데이터·백엔드', '인터랙션·그래픽스'] });
  });

  it('분야 동점이면 직접 고른 분야, 고르기 전엔 미완료', () => {
    const a = make([2, 2, 2, 2, 2], [2, 2, 2, 2, 2], ['SC01', 'SC02'], [2, 0], 2);
    expect(isComplete(a)).toBe(false);
    a.fieldPick = 'S';
    expect(isComplete(a)).toBe(true);
    const r = computeResult(a);
    expect(r.field).toBe('S');
    expect(r.type).toBe('JM'); // 합계 0 → Q1 반반 → M, 진로 0 → J
  });

  it('반대로 묻는 쌍(Q1↔Q4)이 정반대 끝이면 선명도 한 단계 낮춤', () => {
    // Q1 매우 그렇다(+2 M), Q4 매우 그렇다(Q4는 S → −2): 곱 −4
    const r = computeResult(make([4, 0, 4, 4, 4], [4, 0, 4, 0, 0], ['SC03'], [0, 0]));
    expect(r.appSum).toBe(6);
    expect(r.appLevel).toBe(2);
  });
});

describe('관심 키워드', () => {
  it('태그가 모두 과목 매핑표에 있다', () => {
    const subs = new Set(COURSES.flatMap((c) => c.subs ?? []));
    expect(SCENES.filter((s) => !subs.has(s.tag))).toEqual([]);
    expect(KEYWORD_GROUPS.flatMap((g) => SCENES.filter((s) => s.field === g.field))).toEqual(SCENES);
  });
  it('처음 고른 키워드의 분야가 주 분야가 된다', () => {
    setKeywords(['SC07', 'SC03', 'SC08']);
    expect(getState().answers).toMatchObject({ scenes: ['SC07', 'SC03', 'SC08'], fields: ['S', 'W'], fieldPick: 'S' });
    setKeywords([]);
    expect(getState().answers.fieldPick).toBeUndefined();
  });
  it('예전 답은 먼저 고른 분야의 것이 1번이 된다', () => {
    const a = { ...emptyAnswers(), scenes: ['SC07', 'SC13', 'SC03'], fields: ['W', 'S'] as Field[], fieldPick: 'W' as Field };
    expect(pickedScenes(a).map((s) => s.id)).toEqual(['SC13', 'SC07', 'SC03']);
  });
  it('결과에는 고른 키워드 이름만 보여 준다', () => {
    expect(subsOf(['인터랙션·그래픽스'], ['SC13']).map((s) => s.text)).toEqual(['UX·화면 설계']);
    expect(subsOf(['인터랙션·그래픽스'], ['SC08', 'SC13']).map((s) => s.text)).toEqual(['게임·그래픽', 'UX·화면 설계']);
    expect(subsOf(['데이터·백엔드'], ['SC07']).map((s) => s.text)).toEqual(['데이터베이스']); // 예전 결과의 보조 태그
  });
});

describe('예전 분야 코드(E·C) 저장 상태 변환', () => {
  it('분야 값과 결과 코드만 S·X로 바꾸고 문제 접근 S는 그대로 둔다', () => {
    const old = { result: { code: 'JS-EK', field: 'E', type: 'JS', app: 'S' }, answers: { fieldPick: 'C', scenes: ['SC02'] }, x: { code: 'GS-CP' } };
    expect(migrateLegacyFields(old)).toEqual({ result: { code: 'JS-SK', field: 'S', type: 'JS', app: 'S' }, answers: { fieldPick: 'X', scenes: ['SC02'] }, x: { code: 'GS-XP' } });
  });
});
