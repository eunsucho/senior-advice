import { describe, expect, it } from 'vitest';
import { buildChatRequest, CHAT_RULES, ChatError, parseChatResponse, resolveProposal, systemPrompt, validateBody, type ChatBody } from './chat-core.ts';

const body: ChatBody = {
  persona: 'industry',
  participant_code: 'P03',
  text: '운영체제가 부담돼요',
  ref: { key: '3-1:os', name: '운영체제' },
  result: { code: 'JM-WK', type: '메이커', field: '웹·앱 서비스', tags: ['서비스 개발'], levels: { app: 2, car: 3 } },
  plan: { main: 'industry', semesters: [{ term: '3-1', label: '3학년 1학기', title: 't', items: [{ kind: 'course', id: 'os', name: '운영체제', why: 'w', key: '3-1:os', tag: '교과' }] }] },
  candidates: { '3-1:os': [{ kind: 'course', id: 'db', name: '데이터베이스', why: 'x' }] },
  history: [],
  taken: ['자료구조', '알고리즘'],
  term: '3-1',
};
const completed = (o: unknown) => ({ status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify(o) }] }] });

describe('채팅 요청', () => {
  const req = buildChatRequest(body, { model: 'gpt-6.1-terra', effort: 'medium' });
  it('Responses API 형태: 모델·추론 강도·strict 스키마·store=false', () => {
    expect(req).toMatchObject({ model: 'gpt-6.1-terra', store: false, reasoning: { effort: 'medium' } });
    expect(req.text.format).toMatchObject({ type: 'json_schema', strict: true });
    const sch: any = req.text.format.schema;
    expect(sch.required).toEqual(['answer', 'proposal']);
    expect(sch.properties.proposal.anyOf[1].properties.from_key.enum).toEqual(['3-1:os']);
    expect(sch.properties.proposal.anyOf[1].properties.to_id.enum).toEqual(['db']);
  });
  it('시스템 프롬프트에 지원 님 규칙·이수 과목·진단 결과가 들어간다 (API 키는 없다)', () => {
    const p = systemPrompt(body);
    expect(p).toContain('능력이나 약점으로 진단하지 않는다');
    expect(p).toContain('지어내지 않는다');
    expect(p).toContain('자료구조, 알고리즘');
    expect(p).toContain('JM-WK');
    expect(p).toContain('운영체제[3-1:os]');
    expect(CHAT_RULES).toContain('이미 이수한 과목은 다시 권하지 않는다');
    expect(JSON.stringify(req)).not.toMatch(/sk-/);
  });
  it('후보가 없으면 proposal 은 null 만 허용', () => {
    const r = buildChatRequest({ ...body, candidates: {} }, { model: 'm', effort: 'medium' });
    expect((r.text.format.schema as any).properties.proposal).toEqual({ type: 'null' });
  });
  it('질문 길이·형식 검증', () => {
    expect(validateBody(body)).toBe(true);
    expect(validateBody({ ...body, text: 'x'.repeat(501) })).toBe(false);
  });
});

describe('채팅 응답', () => {
  it('정상 응답과 제안 해석', () => {
    const out = parseChatResponse(completed({ answer: '그럼 데이터베이스가 좋아요.', proposal: { from_key: '3-1:os', to_id: 'db' } }));
    const r = resolveProposal(body, out.proposal);
    expect(r.rejected).toBeNull();
    expect(r.proposal).toMatchObject({ term: '3-1', fromKey: '3-1:os', to: { id: 'db' }, from: { id: 'os' } });
  });
  it('후보에 없는 제안은 버리고 사유를 남긴다', () => {
    const r = resolveProposal(body, { from_key: '3-1:os', to_id: 'ghost' });
    expect(r.proposal).toBeNull();
    expect(r.rejected).toContain('PROPOSAL_REJECTED');
    expect(resolveProposal(body, { from_key: 'nope', to_id: 'db' }).proposal).toBeNull();
    expect(resolveProposal(body, null)).toEqual({ proposal: null, rejected: null });
  });
  it('미완료·거절·깨진 JSON·빈 답은 오류', () => {
    expect(() => parseChatResponse({ status: 'incomplete', output: [] })).toThrow(ChatError);
    expect(() => parseChatResponse({ status: 'completed', output: [{ type: 'message', content: [{ type: 'refusal' }] }] })).toThrow('응답하지');
    expect(() => parseChatResponse({ status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text: '{' }] }] })).toThrow('형식');
    expect(() => parseChatResponse(completed({ answer: '네', proposal: null }))).toThrow('비어');
  });
});
