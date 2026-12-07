// 비교과 채팅 전후 비교: 플랜·학생·질문을 r1 결과로 고정하고, 이 작업 트리의 seniorFacts(GUIDE)로 채팅만 다시 부른다.
import { it } from 'vitest';
import fs from 'node:fs';
import { execSync } from 'node:child_process';
import { buildChatRequest, parseChatResponse, resolveProposal, type ChatBody } from '../../supabase/functions/_shared/chat-core.ts';
import { COURSE_BY_ID, ACTIVITY_BY_ID } from '../../src/data/catalog';
import { TYPES, FIELDS } from '../../src/data/profiles';
import { computeResult, emptyAnswers } from '../../src/logic/scoring';
import { swapCandidates } from '../../src/logic/plan';
import { mentioned, seniorFacts } from '../../src/lib/seniorFacts';

const KEY = process.env.OPENAI_API_KEY!, MODEL = process.env.OPENAI_MODEL || 'gpt-6.1-terra', EFFORT = 'medium';
const SRC = process.env.PLAN_SRC!, OUT = process.env.OUT!, REPS = Number(process.env.REPS || 3);
const TAKEN = ['ds', 'sysprog', 'algo', 'arch', 'intro', 'ps', 'logic', 'java', 'oss'];
const ACT_IDS: Record<string, string> = Object.fromEntries(Object.entries(ACTIVITY_BY_ID).map(([id, a]: any) => [a.name, id]));
const DRY = process.env.DRY === '1';

function candidates(plan: any, r: any, text: string) {
  const asked = new Set(mentioned(text).map((c) => c.id));
  const first = (x: any) => Number(asked.has(x.id)) * 2 + Number(COURSE_BY_ID[x.id]?.cat === '전공코어 기초필수');
  const out: Record<string, any[]> = {};
  const max = plan.semesters.flatMap((s: any) => s.items).length > 18 ? 4 : 8;
  for (const s of plan.semesters) for (const it of s.items) {
    const all = swapCandidates(r, plan, s.term, it.kind, asked).filter((x: any) => !TAKEN.includes(x.id) && x.id !== it.alt?.id);
    out[it.key] = [...(it.alt ? [it.alt] : []), ...all.sort((a: any, b: any) => first(b) - first(a)).slice(0, max)];
  }
  return out;
}

it('chat fixed plan', async () => {
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(`${OUT}/meta.json`, JSON.stringify({ commit: execSync('git rev-parse HEAD').toString().trim(), model: MODEL, effort: EFFORT, plan_source: SRC, reps: REPS, syllabus_rag: 'hits 없음 고정', started: new Date().toISOString() }, null, 2));
  await Promise.all(['S1', 'S2', 'S3', 'S4'].map(async (sid) => {
    const d = JSON.parse(fs.readFileSync(`${SRC}/${sid}.json`, 'utf8'));
    const st = d.student;
    const a = emptyAnswers();
    st.ms.forEach((v: number, i: number) => (a.bip[`Q${i + 1}`] = v));
    ['Q7', 'Q8', 'Q9', 'Q10', 'Q11'].forEach((q, i) => (a.bip[q] = st.jg[i]));
    a.scenes = st.scenes; a.roles = { Q12: st.roles[0], Q13: st.roles[1] };
    const r = computeResult(a);
    if (r.code !== d.result_code) throw new Error(`${sid} 유형 불일치 ${r.code} vs ${d.result_code}`);
    const plan = d.plan;
    const scen = [...new Map(d.chats.map((c: any) => [c.scenario, c])).values()] as any[];
    const out: any[] = [];
    for (let rep = 1; rep <= REPS; rep++) for (const c0 of scen) for (const persona of ['industry', 'grad']) {
      const liked = c0.prefs.liked.map((n: string) => ACT_IDS[n] ?? n), passed = c0.prefs.passed.map((n: string) => ACT_IDS[n] ?? n);
      const fs_: any = { profile: { entryYear: 24, grade: 3, semester: 1 }, taken: TAKEN, doneActs: [], likedActs: liked, passedActs: passed, courseReact: {}, answers: { ...a, fieldPick: r.field } };
      const refId = c0.ref && plan.semesters.flatMap((s: any) => s.items).find((i: any) => i.key === c0.ref.key)?.id;
      const body: ChatBody = { persona: persona as any, participant_code: `EVAL-${sid}`, taken: TAKEN.map((id) => COURSE_BY_ID[id]?.name).filter(Boolean) as string[],
        term: seniorFacts(fs_, plan, c0.question, refId), text: c0.question, ref: c0.ref ?? undefined,
        result: { code: r.code, type: TYPES[r.type].name, field: FIELDS[r.field].name, tags: r.tags, levels: { app: r.appLevel, car: r.carLevel } }, plan, candidates: candidates(plan, r, c0.question), history: [] };
      const req = buildChatRequest(body, { model: MODEL, effort: EFFORT, budget: 3500, syllabus: { status: 'ok', hits: [] } as any });
      const t0 = Date.now(); let rec: any;
      if (DRY) rec = { ok: true, dry: true, r1_chars: d.chats.find((x: any) => x.scenario === c0.scenario && x.persona === persona)?.system_prompt_chars }; else try {
        const res = await fetch('https://api.openai.com/v1/responses', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${KEY}` }, body: JSON.stringify(req), signal: AbortSignal.timeout(120000) });
        const j: any = await res.json();
        if (!res.ok) rec = { ok: false, error: `API ${res.status} ${j?.error?.code ?? ''}` };
        else { const o = parseChatResponse(j); const p = resolveProposal(body, o.proposal); rec = { ok: true, answer: o.answer, proposal: p.proposal, proposal_rejected: p.rejected, usage: j.usage, model: j.model }; }
      } catch (e) { rec = { ok: false, error: String((e as Error).message) }; }
      out.push({ rep, scenario: c0.scenario, persona, question: c0.question, ref: c0.ref, prefs: c0.prefs, latency_ms: Date.now() - t0, system_prompt_chars: req.input[0].content.length, ...rec });
      fs.appendFileSync(`${OUT}/progress.log`, `${new Date().toISOString()} ${sid} r${rep} ${c0.scenario} ${persona} ${rec.ok ? 'ok' : 'FAIL ' + rec.error}\n`);
    }
    fs.writeFileSync(`${OUT}/${sid}.json`, JSON.stringify({ student: sid, result_code: r.code, chats: out }, null, 2));
  }));
});
