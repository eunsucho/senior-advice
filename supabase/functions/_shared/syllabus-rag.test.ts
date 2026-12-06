import { describe, it, expect } from 'vitest';
import { balancedHits, embeddingInput, targetCourseCodes, retrieveSyllabus, syllabusPrompt, type SyllabusSection } from './syllabus-rag.ts';
import type { ChatBody } from './chat-core.ts';
const body: ChatBody = { persona:'industry', text:'운영체제 선수과목?', result:{code:'JM-WK',type:'',field:'',tags:[]}, plan:{main:'industry',semesters:[]}, candidates:{}, history:[] };
const hit = { course_id:9, syllabus_id:'test', section:'SWE3004-41', professor:'신동군', term:'2026-2', kind:'prereq', content:'선이수: 컴퓨터구조개론, 시스템프로그래밍', score:0.9 };
const deps = { embed: async () => Array(1536).fill(0.01), lookup: async () => [9], match: async () => [hit] };
describe('강의계획서 RAG', () => {
  it('학수번호 매핑', () => expect(targetCourseCodes(body)).toEqual(['SWE3004']));
  it('검색 결과 전달', async () => expect(syllabusPrompt(await retrieveSyllabus(body,deps))).toContain(hit.content));
  it('교수명과 분반을 함께 전달', async () => {
    const prompt = syllabusPrompt(await retrieveSyllabus(body,deps));
    expect(prompt).toContain('"section":"SWE3004-41","professor":"신동군"');
  });
  it('미등록 과목은 전체 검색으로 대체하지 않는다', async () => expect(await retrieveSyllabus(body,{...deps,lookup:async()=>[]})).toEqual({hits:[],status:'empty'}));
  it('잘못된 차원은 안전하게 실패', async () => expect((await retrieveSyllabus(body,{...deps,embed:async()=>[1]})).status).toBe('unavailable'));
  it('다른 과목 결과 제외', async () => expect((await retrieveSyllabus(body,{...deps,match:async()=>[{...hit,course_id:5}]})).status).toBe('empty'));
  it('후속 질문은 최근 사용자가 명시한 과목을 이어받는다', () => {
    const follow = { ...body, text: '그럼 두 분반 중 나한테 맞는 쪽은?', history: [{ role: 'user' as const, text: '운영체제 41분반과 42분반을 비교해 줘' }] };
    expect(targetCourseCodes(follow)).toEqual(['SWE3004']);
    expect(embeddingInput(follow)).toContain('운영체제 41분반');
    expect(targetCourseCodes({ ...follow, text: '데이터베이스개론은?' })).toEqual(['SWE3003']);
    expect(targetCourseCodes({ ...body, text: '그 과목은?', history: [{ role: 'assistant', text: '운영체제' }] })).toEqual([]);
  });
  it('한 분반 점수가 높아도 다른 분반을 먼저 한 번씩 포함한다', () => {
    const hits = [1, 2, 3, 4].map(n => ({ ...hit, kind: `week${n}`, content: `41분반 ${n}`, score: 1 - n / 100 }));
    const other = { ...hit, syllabus_id: 'other', section: 'SWE3004-42', content: '42분반 자료', score: 0.6 };
    expect(balancedHits([...hits, other], 4).map(h => h.section).slice(0, 2)).toEqual(['SWE3004-41', 'SWE3004-42']);
    expect(balancedHits([...hits, other], 4, 2).filter(h => h.section === 'SWE3004-41')).toHaveLength(2);
    expect(balancedHits(hits)).toHaveLength(4);
  });
  const rows: SyllabusSection[] = [
    { ...hit, syllabus_id: 'a', language: '한국어', format: '강의와 실습', goals: ['운영체제 동작 이해'], weeks: [{ from: 1, topic: '프로세스와 동기화' }] },
    { ...hit, syllabus_id: 'b', section: 'SWE3004-42', professor: '예시교수', language: '영어', format: '강의와 토론', goals: ['시스템 설계 비교'], weeks: [{ from: 1, topic: '운영체제 설계 사례' }] },
  ];
  it('비교는 벡터 상위 4개가 한 분반뿐이어도 분반별 검수 자료를 직접 확보한다', async () => {
    const context = await retrieveSyllabus({ ...body, text: '운영체제 두 분반 비교' }, { ...deps, embed: async () => { throw new Error('비교에 임베딩 불필요'); }, sections: async () => rows });
    expect(context.hits.map(h => h.section)).toEqual(['SWE3004-41', 'SWE3004-42']);
    expect(syllabusPrompt(context)).toContain('프로세스와 동기화');
    expect(syllabusPrompt(context)).toContain('운영체제 설계 사례');
    expect(syllabusPrompt(context)).toContain('체감 난이도');
  });
  it('명시한 분반·학기를 고르고 빠진 분반은 확인 불가로 남긴다', async () => {
    const context = await retrieveSyllabus({ ...body, text: '2026년 2학기 운영체제 41분반과 43분반 비교' }, { ...deps, sections: async () => [...rows, { ...rows[1], term: '2025-2', section: 'SWE3004-43' }] });
    expect(context.hits.map(h => h.section)).toEqual(['SWE3004-41']);
    expect(context.comparison?.missing).toEqual(['43']);
    expect(syllabusPrompt(context)).toContain('양쪽 차이를 추정하지 않는다');
  });
  it('과거 학기를 요청하지 않으면 최신 학기의 분반끼리 비교한다', async () => {
    const context = await retrieveSyllabus({ ...body, text: '운영체제 분반 비교' }, { ...deps, sections: async () => [...rows, { ...rows[0], term: '2025-2', syllabus_id: 'old' }] });
    expect(context.hits).toHaveLength(2);
    expect(context.hits.every(h => h.term === '2026-2')).toBe(true);
  });
  it('지목한 분반이 예전 학기에만 있으면 최신 분반처럼 비교하지 않는다', async () => {
    const context = await retrieveSyllabus({ ...body, text: '운영체제 43분반 비교' }, { ...deps, sections: async () => [...rows, { ...rows[0], term: '2025-2', section: 'SWE3004-43', syllabus_id: 'old' }] });
    expect(context.hits).toHaveLength(0);
    expect(context.comparison?.missing).toEqual(['43']);
  });
  it('교수명을 지정하면 해당 교수의 분반을 고른다', async () => {
    const context = await retrieveSyllabus({ ...body, text: '운영체제 예시교수 분반 비교' }, { ...deps, sections: async () => rows });
    expect(context.hits.map(h => h.section)).toEqual(['SWE3004-42']);
  });
  it('분반 조회 실패도 일반 진로 상담 전체 거절로 바꾸지 않는다', async () => {
    const context = await retrieveSyllabus({ ...body, text: '운영체제 분반 비교' }, { ...deps, sections: async () => { throw new Error('offline'); } });
    expect(context.status).toBe('unavailable');
    expect(syllabusPrompt(context)).toContain('일반 개념·진로 질문까지 거절하지 않는다');
  });
});
