import { describe, expect, it } from 'vitest';
import { seniorFacts } from '../../../src/lib/seniorFacts';
import { emptyAnswers } from '../../../src/logic/scoring';
import type { SeniorPlan } from '../../../src/logic/plan';
import { buildChatRequest, type ChatBody } from './chat-core.ts';
import { CHAT_SCOPE_POLICY } from './chat-policy.generated.ts';

type FactState = Parameters<typeof seniorFacts>[0];

const plan: SeniorPlan = { main: 'industry', semesters: [] };
const question = '제 진로에 맞는 비교과 활동을 추천해 주세요.';

describe('비교과 상담 제약 및 회귀 — ACT-R07~09', () => {
  const state: FactState = {
    profile: { entryYear: 24, grade: 3, semester: 2 },
    taken: ['ds', 'os'],
    likedActs: ['P09'],
    passedActs: ['P08'],
    doneActs: [],
    courseReact: {},
    answers: emptyAnswers(),
  };

  const prompt = seniorFacts(state, plan, question);

  const body: ChatBody = {
    persona: 'industry',
    text: question,
    result: {
      code: 'JS-SK',
      type: '해결사',
      field: 'System',
      tags: ['시스템SW·언어'],
    },
    plan: { main: 'industry', semesters: [] },
    candidates: {},
    history: [],
    taken: ['자료구조개론', '운영체제'],
    term: prompt,
  };

  const options = { model: 'test-model', effort: 'medium' };

  it('TC-13: 확인되지 않은 모집 정보를 생성하지 않는다', () => {
    expect(prompt).toContain(
      '확인되지 않은 모집 일정·지원 자격·신청 링크를 지어내지 않는다'
    );
  });

  it('TC-14: 일반 활동 예시와 실제 모집 공고를 구분한다', () => {
    expect(prompt).toContain(
      '일반적인 활동 예시와 실제 모집 공고를 구분한다'
    );
  });

  it('TC-15: 관련 없는 질문에 비교과 선호를 강제하지 않는다', () => {
    const generalPrompt = seniorFacts(
      state, plan, '프로세스와 스레드의 차이는 무엇인가요?'
    );
    expect(generalPrompt).toContain(
      '관련 없는 질문에는 비교과 선호를 억지로 연결하지 않는다'
    );
  });

  it('TC-16: 기존 교과 상담 지침과 정보 출력을 유지한다', () => {
    expect(prompt).toContain(
      '개설 여부 미확인과 미개설을 구분하고'
    );
    expect(prompt).toContain(
      '남은 과목 수는 다시 세지 않고 자료의 숫자를 그대로 쓴다'
    );
    expect(prompt).toContain(
      '- 마음에 든 과목: 없음 / 넘긴 과목: 없음'
    );
  });

  it('TC-17: 두 선배의 API 요청에 비교과 정보와 정책을 전달한다', () => {
    for (const persona of ['industry', 'grad'] as const) {
      const req = buildChatRequest(
        { ...body, persona }, options
      );
      const system = req.input[0].content;

      expect(req.input[0].role).toBe('system');
      expect(system).toContain(prompt);
      expect(system).toContain(
        '- 마음에 든 활동: 제26회 융합기초프로젝트 / 넘긴 활동: 서울 야간경제 활성화 해커톤 / 해 본 활동: 미입력'
      );
      expect(system).toContain(
        '좋아요는 추천 우선순위를 높이되 강제하지 않는다'
      );
      expect(system).toContain(
        persona === 'industry'
          ? '"현직자 선배"'
          : '"대학원생 선배"'
      );
      expect(req.input[req.input.length - 1].content)
        .toBe(question);
    }
  });

  it('TC-18: 최우선 상담 정책과 기존 출력 스키마를 유지한다', () => {
    const req = buildChatRequest(body, options);

    expect(req.input[0].content.startsWith(CHAT_SCOPE_POLICY))
      .toBe(true);
    expect(req.text.format).toMatchObject({
      type: 'json_schema',
      strict: true,
      schema: {
        additionalProperties: false,
        required: ['answer', 'proposal'],
        properties: {
          proposal: { type: 'null' },
        },
      },
    });
    expect(req.store).toBe(false);
  });
});
