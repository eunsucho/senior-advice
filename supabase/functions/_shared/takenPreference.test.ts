import { describe, expect, it } from 'vitest';
import { parseInput } from './handler.ts';
import { inputHash, startRun, type Deps } from './pipeline.ts';
import { MemoryStore } from './store.ts';
import { sampleInput } from './testkit.ts';

const input = () => sampleInput({ taken: ['ds', 'algo', 'arch', 'req_intern'] });

describe('이수 교과 Preference API', () => {
  it('미입력 및 기존 클라이언트는 빈 객체로 처리한다', () => {
    expect(parseInput(input()).takenPreference).toEqual({});
    expect(parseInput({ ...input(), takenPreference: {} }).takenPreference).toEqual({});
  });
  it('세 선호 값과 이수 목록을 독립적으로 보존한다', () => {
    const raw = { ...input(), takenPreference: { ds: 'like', algo: 'neutral', arch: 'dislike' } };
    const parsed = parseInput(raw);
    expect(parsed.takenPreference).toEqual(raw.takenPreference);
    expect(parsed.taken).toEqual(raw.taken);
    expect(parseInput({ ...raw, takenPreference: { ds: 'dislike' } }).taken).toEqual(raw.taken);
  });
  it.each([null, [], 'like', { ds: 'pass' }, { ds: null }, { os: 'like' }, { req_intern: 'like' }, JSON.parse('{"__proto__":"like"}')].map(value => [value]))('잘못된 입력 %j 을 400으로 거부한다', (takenPreference) => {
    expect(() => parseInput({ ...input(), takenPreference })).toThrow(expect.objectContaining({ code: 'BAD_REQUEST', status: 400, retryable: false }));
  });
  it('taken에 들어 있어도 실제 카탈로그에 없는 ID는 거부한다', () => {
    expect(() => parseInput({ ...input(), taken: ['not-a-real-course'], takenPreference: { 'not-a-real-course': 'like' } })).toThrow();
  });
  it('키 순서만 바뀌면 해시가 같고, 선호 변경·삭제는 해시를 바꾼다', async () => {
    const a = parseInput({ ...input(), takenPreference: { ds: 'like', algo: 'neutral' } });
    const b = parseInput({ ...input(), takenPreference: { algo: 'neutral', ds: 'like' } });
    expect(await inputHash(a)).toBe(await inputHash(b));
    expect(await inputHash(a)).not.toBe(await inputHash(parseInput({ ...input(), takenPreference: { ds: 'dislike', algo: 'neutral' } })));
    expect(await inputHash(a)).not.toBe(await inputHash(parseInput(input())));
    expect(await inputHash(input())).toBe(await inputHash(parseInput({ ...input(), takenPreference: {} })));
  });
  it('검증된 선호를 실행 기록에 보존하고 다른 선호로 기존 실행을 재사용하지 않는다', async () => {
    const store = new MemoryStore();
    let id = 0;
    const deps: Deps = { store, makeProvider: () => { throw new Error('AI 호출 불필요'); }, now: () => 0, newId: () => `pref-${++id}`, config: { model: 'test', effort: 'medium' } };
    const a = parseInput({ ...input(), takenPreference: { ds: 'like' } });
    const b = parseInput({ ...input(), takenPreference: { ds: 'dislike' } });
    const first = await startRun(deps, 'u1', a);
    expect((await store.getRun(first.id))?.input.takenPreference).toEqual({ ds: 'like' });
    expect((await startRun(deps, 'u1', a)).id).toBe(first.id);
    expect((await startRun(deps, 'u1', b)).id).not.toBe(first.id);
    expect((await startRun(deps, 'u2', a)).id).not.toBe(first.id);
  });
});
