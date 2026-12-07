import { describe, expect, it } from 'vitest';
import { normalizeTaking, pickCourse, takenAll } from './taking';
import { seniorFacts } from '../lib/seniorFacts';
import { emptyAnswers } from './scoring';
import type { SeniorPlan } from './plan';

describe('takenAll', () => {
  it('이수 완료와 수강 중을 합치고 겹치는 과목은 한 번만 센다', () => {
    expect(takenAll({ taken: ['ds', 'os'], taking: ['os', 'se'] })).toEqual(['ds', 'os', 'se']);
  });
  it('taking 이 없던 예전 저장값도 받는다', () => {
    expect(takenAll({ taken: ['ds'] })).toEqual(['ds']);
    expect(takenAll({ taken: ['ds'], taking: null })).toEqual(['ds']);
  });
});

describe('pickCourse', () => {
  const empty = { taken: [], taking: [] };
  it('들은 과목으로 고르면 taken 에 들어간다', () => {
    expect(pickCourse(empty, 'ds', 'taken')).toEqual({ taken: ['ds'], taking: [] });
  });
  it('수강 중으로 고르면 taking 에 들어가고, taken 에 있던 같은 과목은 빠진다', () => {
    expect(pickCourse({ taken: ['ds', 'os'], taking: [] }, 'os', 'taking')).toEqual({ taken: ['ds'], taking: ['os'] });
  });
  it('같은 쪽에서 다시 누르면 빠진다', () => {
    expect(pickCourse({ taken: [], taking: ['os'] }, 'os', 'taking')).toEqual({ taken: [], taking: [] });
  });
  it('졸업 요건 표시(req_*)는 건드리지 않는다', () => {
    expect(pickCourse({ taken: ['req_sanhak', 'ds'], taking: [] }, 'ds', 'taking')).toEqual({ taken: ['req_sanhak'], taking: ['ds'] });
  });
});

describe('normalizeTaking', () => {
  it('배열이 아니면 비우고, 이수 완료에 있는 과목과 중복은 뺀다', () => {
    expect(normalizeTaking(['ds'], undefined)).toEqual([]);
    expect(normalizeTaking(['ds'], ['ds', 'os', 'os', 3])).toEqual(['os']);
  });
});

describe('수강 중과 이수 완료의 상담 맥락', () => {
  const plan: SeniorPlan = { main: 'industry', semesters: [] };
  const base = { profile: { entryYear: 24, grade: 3, semester: 2 as const }, doneActs: [], likedActs: [], passedActs: [], courseReact: {}, answers: emptyAnswers() };
  it('선배 채팅 자료는 수강 중을 이수 완료로 바꾸어 쓰지 않는다', () => {
    const split = seniorFacts({ ...base, taken: ['cprog', 'ds'], taking: ['os'] }, plan, '운영체제');
    const old = seniorFacts({ ...base, taken: ['cprog', 'ds', 'os'] }, plan, '운영체제');
    expect(split).not.toBe(old);
    expect(split).toContain('현재 수강 중·아직 이수 완료 아님');
    expect(split).toContain('운영체제(수강 중·완료 아님)');
    expect(old).not.toContain('현재 수강 중·아직 이수 완료 아님');
  });
});
