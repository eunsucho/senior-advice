// 선배 채팅 Edge Function (Deno)
// - API 키는 Supabase 시크릿에만 둔다 (브라우저로 절대 안 나감): OPENAI_API_KEY (옛 이름 LLM_API_KEY 도 받는다)
// - 모델·추론 강도: OPENAI_MODEL (기본 gpt-6.1-terra), OPENAI_REASONING_EFFORT (기본 medium), CHAT_TIMEOUT_MS (기본 60000), CHAT_MAX_OUTPUT_TOKENS (기본 3500)
// - OpenAI Responses API(비스트리밍)를 부르고, 웹으로는 기존처럼 SSE 로 흘려준다
//   event: thinking | delta | proposal | error | done
// - 과목·활동은 플랜이 이미 정했다. 모델은 설명만 하고, 바꾸기 제안은 후보 목록 안에서만 통과시킨다.
// - UT 로그: chat_logs 에 participant_code, result_code, model, latency_ms, error 를 남긴다.
import { createClient } from 'npm:@supabase/supabase-js@2.45.4';
import { buildChatRequest, ChatError, parseChatResponse, resolveProposal, validateBody, type ChatBody } from '../_shared/chat-core.ts';

import { retrieveSyllabus, type SyllabusHit, type SyllabusSection } from '../_shared/syllabus-rag.ts';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function sse(ev: string, data: unknown) {
  return new TextEncoder().encode(`event: ${ev}\ndata: ${JSON.stringify(data)}\n\n`);
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return new Response('Method Not Allowed', { status: 405, headers: CORS });

  const apiKey = Deno.env.get('OPENAI_API_KEY') ?? Deno.env.get('LLM_API_KEY');
  if (!apiKey) return Response.json({ error: { code: 'LLM_NOT_CONFIGURED', message: 'OPENAI_API_KEY 시크릿이 없어요' } }, { status: 500, headers: CORS });

  // 로그인(익명 포함) 사용자만
  const token = (req.headers.get('Authorization') ?? '').replace('Bearer ', '');
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const { data: userData } = await admin.auth.getUser(token);
  const user = userData?.user;
  if (!user) return Response.json({ error: { code: 'UNAUTHORIZED', message: '로그인이 필요해요' } }, { status: 401, headers: CORS });

  let body: ChatBody;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: { code: 'BAD_REQUEST', message: 'JSON이 아니에요' } }, { status: 400, headers: CORS });
  }
  if (!validateBody(body)) {
    return Response.json({ error: { code: 'BAD_REQUEST', message: '질문이 비었거나 너무 길어요' } }, { status: 400, headers: CORS });
  }

  const model = Deno.env.get('OPENAI_MODEL') ?? Deno.env.get('LLM_MODEL') ?? 'gpt-6.1-terra';
  const effort = Deno.env.get('OPENAI_REASONING_EFFORT') ?? 'medium';
  const timeoutMs = Number(Deno.env.get('CHAT_TIMEOUT_MS') ?? 60000);
  const budget = Number(Deno.env.get('CHAT_MAX_OUTPUT_TOKENS') ?? 3500);

  const stream = new ReadableStream({
    async start(ctrl) {
      ctrl.enqueue(sse('thinking', { label: '선배가 고민 중이에요' }));
      const t0 = Date.now();
      let answer = '';
      let proposal: Record<string, unknown> | null = null;
      let error: string | null = null;
      try {
        const courseIds = new Map<string, number>();
        const syllabus = await retrieveSyllabus(body, {
          async lookup(codes) {
            const { data, error } = await admin.from('courses').select('id, course_code').in('course_code', codes).abortSignal(AbortSignal.timeout(5000));
            if (error) throw error;
            for (const row of data ?? []) courseIds.set(row.course_code, Number(row.id));
            return (data ?? []).map(row => Number(row.id));
          },
          async sections(codes) {
            // 비교에서는 벡터 상위 결과에 한 분반만 잡혀도 다른 분반의 공식 자료를 따로 확보한다.
            const groups = await Promise.all(codes.map(async code => {
              const { data, error } = await admin.from('syllabi')
                .select('id,section,term,professor,credits,language,format,schedule,room,textbook,summary,goals,prereq_text,weeks')
                .eq('reviewed', true).like('section', `${code}-%`)
                .order('term', { ascending: false }).order('section').limit(64)
                .abortSignal(AbortSignal.timeout(5000));
              if (error) throw error;
              return (data ?? []).map(row => ({ ...row, syllabus_id: String(row.id), course_id: courseIds.get(code)! })) as SyllabusSection[];
            }));
            return groups.flat();
          },
          async embed(input) {
            const response = await fetch('https://api.openai.com/v1/embeddings', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
              body: JSON.stringify({ model: 'text-embedding-3-small', input, dimensions: 1536 }),
              signal: AbortSignal.timeout(8000),
            });
            if (!response.ok) throw new Error('embedding request failed');
            return (await response.json()).data[0].embedding;
          },
          async match(vector, ids) {
            const { data, error } = await admin.rpc('match_syllabus', { q: JSON.stringify(vector), only_courses: ids, n: 16, min_score: ids ? 0 : 0.25 }).abortSignal(AbortSignal.timeout(5000));
            if (error) throw error;
            const hits = (data ?? []) as Omit<SyllabusHit, 'professor'>[];
            if (!hits.length) return [];
            const syllabusIds = [...new Set(hits.map(hit => hit.syllabus_id))];
            const { data: metadata, error: metadataError } = await admin.from('syllabi')
              .select('id, professor').in('id', syllabusIds).eq('reviewed', true)
              .abortSignal(AbortSignal.timeout(5000));
            if (metadataError) console.warn('SYLLABUS_PROFESSOR_UNAVAILABLE');
            const professors = new Map((metadataError ? [] : metadata ?? []).map(row => [row.id, row.professor] as const));
            return hits.map(hit => ({ ...hit, professor: professors.get(hit.syllabus_id) ?? null }));
          },
        });
        if (syllabus.status === 'unavailable') console.warn('SYLLABUS_RAG_UNAVAILABLE');
        const res = await fetch('https://api.openai.com/v1/responses', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
          body: JSON.stringify(buildChatRequest(body, { model, effort, budget, syllabus })),
          signal: AbortSignal.timeout(timeoutMs),
        });
        const json = await res.json();
        if (!res.ok) throw new ChatError('CHAT_API_ERROR', `API ${res.status} ${json?.error?.code ?? json?.error?.type ?? ''}`.trim());
        ctrl.enqueue(sse('thinking', { label: '선배가 답장을 쓰고 있어요' }));
        const out = parseChatResponse(json);
        answer = out.answer;
        const r = resolveProposal(body, out.proposal);
        proposal = r.proposal;
        if (r.rejected) error = r.rejected; // 답은 보여 주되 제안은 버렸다는 표시
        for (const chunk of answer.match(/.{1,8}/gsu) ?? []) ctrl.enqueue(sse('delta', { text: chunk }));
        if (proposal) ctrl.enqueue(sse('proposal', proposal));
      } catch (e) {
        error = e instanceof ChatError ? `${e.code}: ${e.message}` : `CHAT_FAILED: ${(e as Error).message}`.slice(0, 300);
        console.error(e);
        ctrl.enqueue(sse('error', { code: 'LLM_FAILED', message: '선배가 잠깐 자리를 비웠어요. 다시 물어봐 주세요.' }));
      }
      // 로그를 먼저 저장하고 응답을 닫는다 (응답이 끝난 뒤 남은 작업이 끝까지 도는지 확인하지 못해서, UT 채점 로그를 놓치지 않도록)
      await admin.from('chat_logs').insert({
        user_id: user.id, persona: body.persona, question: body.text, ref_key: body.ref?.key, answer, proposal,
        participant_code: body.participant_code?.slice(0, 40) || null, result_code: body.result?.code ?? null, model, latency_ms: Date.now() - t0, error,
      });
      ctrl.enqueue(sse('done', {}));
      ctrl.close();
    },
  });

  return new Response(stream, { headers: { ...CORS, 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' } });
});
