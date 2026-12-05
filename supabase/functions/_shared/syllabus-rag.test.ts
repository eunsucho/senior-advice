import { describe, it, expect } from 'vitest';
import { targetCourseCodes, retrieveSyllabus, syllabusPrompt } from './syllabus-rag.ts';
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
});
