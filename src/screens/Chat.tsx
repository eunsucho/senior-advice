import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Avatar, Icon, Sheet, TopBar, Upper } from '../components/ui';
import { SENIORS, type Persona } from '../data/profiles';
import { findItem, sendChat } from '../lib/chat';
import { savePlan } from '../lib/supabase';
import { currentTerm, samePlan, type PlanItem, type SeniorPlan } from '../logic/plan';
import { getState, setState, uid, useApp, type ChatMsg, type Proposal } from '../state/store';

const josaEun = (w: string) => {
  const c = w.charCodeAt(w.length - 1);
  return c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 ? '은' : '는';
};

function applyToPlan(plan: SeniorPlan, term: string, fromKey: string, next: PlanItem): SeniorPlan {
  return {
    ...plan,
    semesters: plan.semesters.map((s) => (s.term !== term ? s : { ...s, items: s.items.map((i) => (i.key === fromKey ? next : i)) })),
  };
}

/** 17–22 선배 상세 + 채팅 · 플랜 고치기 · 저장 */
export default function Chat() {
  const nav = useNavigate();
  const plan = useApp((s) => s.plan)!;
  const result = useApp((s) => s.result)!;
  const changes = useApp((s) => s.changes);
  const saved = useApp((s) => s.saved);
  /** 아직 저장하지 않았거나, 저장한 뒤에 바꾼 것이 있다 */
  const unsaved = !saved || !samePlan(saved.plan, plan);
  const [persona, setPersona] = useState<Persona>(plan.main);
  const msgs = useApp((s) => s.chats[persona]);
  const [expanded, setExpanded] = useState(true);
  // tab: 하단 탭에서 열었다(아래로 닫힌다) · ask: 되짚어 보기에서 가져온 질문
  const from = useLocation().state as { page?: number; tab?: boolean; ask?: { text: string; key?: string; name: string } } | null;
  // 처음 보여 줄 학기: 개요에서 보던 학기 → 물어볼 과목의 학기 → 지금 학기
  const [startPage] = useState(() => {
    const p = getState().profile;
    const at = plan.semesters.findIndex((s) => (from?.ask?.key ? s.items.some((i) => i.key === from.ask!.key) : p && s.term === currentTerm(p)));
    return from?.page ?? Math.max(0, at);
  });
  const [page, setPage] = useState(startPage);
  const [ref, setRef] = useState<{ key: string; name: string } | null>(from?.ask?.key ? { key: from.ask.key, name: from.ask.name } : null);
  const [text, setText] = useState(from?.ask?.text ?? '');
  const [thinking, setThinking] = useState<string | null>(null);
  const [streaming, setStreaming] = useState<string | null>(null);
  const [saveOpen, setSaveOpen] = useState(false);
  const pagerRef = useRef<HTMLDivElement>(null);
  const msgsRef = useRef<HTMLDivElement>(null);
  /** 탭을 눌러 넘어가는 중인 학기 */
  const going = useRef<number | null>(null);
  /** 맨 아래를 보고 있으면 새 글을 따라 내려간다. 위로 올려 읽는 중이면 그대로 둔다 */
  const stick = useRef(true);
  const abortRef = useRef<AbortController | null>(null);
  const other: Persona = persona === 'industry' ? 'grad' : 'industry';

  const setMsgs = (fn: (m: ChatMsg[]) => ChatMsg[]) => setState((s) => ({ chats: { ...s.chats, [persona]: fn(s.chats[persona]) } }));

  // 처음 들어오면 선배가 먼저 인사
  useEffect(() => {
    if (msgs.length) return;
    const s0 = plan.semesters[startPage];
    setMsgs(() => [
      {
        id: uid(),
        role: 'senior',
        text: `${s0.label}${josaEun(s0.label)} ${s0.title.replace(/ 학기$/, '')} 학기예요. 궁금한 과목이나 활동을 위에서 누르면 그 항목으로 이야기할 수 있어요.`,
      },
    ]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [persona]);

  const toEnd = () => {
    const el = msgsRef.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  };
  useLayoutEffect(toEnd, [msgs, streaming, thinking]);
  // 플랜을 펴거나 키보드가 올라와 대화 칸이 낮아질 때만 맞춘다. 높아질 때 맞추면 밀고 있던 스크롤이 끊긴다
  useEffect(() => {
    let h = 0;
    const ro = new ResizeObserver(([e]) => {
      if (e.contentRect.height < h) toEnd();
      h = e.contentRect.height;
    });
    ro.observe(msgsRef.current!);
    return () => ro.disconnect();
  }, []);
  /** 대화를 밀어 읽기 시작하면 플랜을 접는다. 짧아서 밀 것이 없으면 그대로 둔다 */
  const foldOnScroll = () => {
    const el = msgsRef.current;
    if (expanded && el && el.scrollHeight > el.clientHeight + 1) setExpanded(false);
  };

  useEffect(() => () => abortRef.current?.abort(), []);

  // 키보드: 레이아웃을 줄이지 않고 화면을 덮기만 하는 브라우저(iOS 사파리)가 있다.
  // 그때는 visualViewport 로 보이는 만큼만 화면 높이로 쓴다.
  const [kb, setKb] = useState<{ height: number; top: number } | null>(null);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const update = () => {
      // 주소창 접힘 같은 작은 변화와 손가락으로 확대한 경우는 무시
      const open = vv.scale < 1.05 && window.innerHeight - vv.height > 80;
      setKb(open ? { height: Math.round(vv.height), top: Math.round(vv.offsetTop) } : null);
    };
    update();
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    return () => {
      vv.removeEventListener('resize', update);
      vv.removeEventListener('scroll', update);
    };
  }, []);

  // 개요에서 넘겨 본 학기 카드에서 바로 시작한다
  useLayoutEffect(() => {
    const el = pagerRef.current;
    if (el && startPage) el.scrollLeft = (el.firstElementChild as HTMLElement).offsetWidth * startPage + 10 * startPage;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const goPage = (i: number) => {
    if (i === page) return;
    going.current = i;
    setPage(i);
    const el = pagerRef.current;
    if (el) el.scrollTo({ left: (el.firstElementChild as HTMLElement).offsetWidth * i + 10 * i, behavior: 'smooth' });
  };

  const pick = (it: PlanItem) => {
    setRef((p) => (p?.key === it.key ? null : { key: it.key, name: it.name }));
  };

  const send = () => {
    const q = text.trim();
    if (!q || thinking || streaming !== null) return;
    const userMsg: ChatMsg = { id: uid(), role: 'user', text: q, ref: ref ?? undefined };
    const history = [...getState().chats[persona], userMsg];
    stick.current = true;
    setExpanded(false);
    setMsgs((m) => [...m, userMsg]);
    setText('');
    setRef(null);
    setThinking('선배가 고민 중이에요');
    let acc = '';
    let proposal: Proposal | undefined;
    abortRef.current = new AbortController();
    sendChat(
      { persona, text: q, ref: userMsg.ref, plan: getState().plan!, result, history },
      {
        onThinking: (l) => setThinking(l),
        onDelta: (d) => {
          setThinking(null);
          acc += d;
          setStreaming(acc);
        },
        onProposal: (p) => (proposal = p),
        onDone: () => {
          setThinking(null);
          setStreaming(null);
          setMsgs((m) => [...m, { id: uid(), role: 'senior', text: acc || '음, 다시 한 번 물어봐 줄래요?', proposal, proposalState: proposal ? 'open' : undefined }]);
        },
        onError: (e) => {
          setThinking(null);
          setStreaming(null);
          setMsgs((m) => [...m, { id: uid(), role: 'system', text: `답장을 못 받았어요. ${e}` }]);
        },
      },
      abortRef.current.signal,
    );
  };

  const apply = (msg: ChatMsg) => {
    const p = msg.proposal!;
    const cur = getState().plan!;
    const found = findItem(cur, p.fromKey);
    if (!found) return;
    const next: PlanItem = { ...p.to, key: `${p.term}:${p.to.id}`, tag: p.to.kind === 'course' ? '교과' : '비교과', ...(cur.source === 'ai' ? { shared: false } : {}) };
    const changeId = uid();
    setState((s) => ({
      plan: applyToPlan(s.plan!, p.term, p.fromKey, next),
      changes: [...s.changes, { ...p, id: changeId, at: new Date().toISOString(), fromItem: found.item }],
      chats: {
        ...s.chats,
        [persona]: [
          ...s.chats[persona].map((m) => (m.id === msg.id ? { ...m, proposalState: 'applied' as const } : m)),
          { id: uid(), role: 'system' as const, text: `${p.term} ${next.tag}  ${p.from.name} → ${p.to.name}`, changeId },
        ],
      },
    }));
  };

  const revert = (changeId: string) => {
    const c = getState().changes.find((x) => x.id === changeId);
    if (!c) return;
    setState((s) => ({
      plan: applyToPlan(s.plan!, c.term, `${c.term}:${c.to.id}`, c.fromItem),
      changes: s.changes.filter((x) => x.id !== changeId),
      chats: { ...s.chats, [persona]: s.chats[persona].map((m) => (m.changeId === changeId ? { ...m, text: `${m.text} (되돌렸어요)`, changeId: undefined } : m)) },
    }));
  };

  const save = () => {
    savePlan();
    nav(saved ? '/home' : '/done', { replace: true });
  };

  const changedTerms = new Set(changes.map((c) => c.term));

  // 입력창에 흐리게 보이는 질문 예시: 고른 항목에 맞춘다
  const hint = useMemo(() => {
    const it = plan.semesters.flatMap((s) => s.items).find((i) => i.key === ref?.key);
    if (!it) return '선배에게 물어보기';
    return it.kind === 'course' ? '왜 이 학기에 들어요?' : '어떻게 준비해요?';
  }, [plan, ref]);

  return (
    <div className="ch-screen" style={kb ?? undefined}>
      <div className="sheet">
        <TopBar
          transparent
          backIcon={from?.tab ? Icon.down : undefined}
          title={
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
              <Avatar persona={persona} size={26} />
              {SENIORS[persona].name}
            </span>
          }
          right={
            <button
              aria-label={`${SENIORS[other].name}로 바꾸기`}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 2, color: 'var(--why)' }}
              onClick={() => {
                abortRef.current?.abort();
                setThinking(null);
                setStreaming(null);
                setPersona(other);
              }}
            >
              <Avatar persona={other} size={22} />
              {Icon.swap}
            </button>
          }
        />
        {/* 접어도 지우지 않고 높이만 줄인다. 다시 펼쳤을 때 보던 학기가 그대로 있다 */}
        <div className={`ch-fit${expanded ? ' on' : ''}`} {...(expanded ? {} : { inert: '' })}>
          <div>
            <div className="tabs" role="tablist">
              {plan.semesters.map((s, i) => (
                <button key={s.term} role="tab" aria-selected={page === i} className={page === i ? 'on' : ''} onClick={() => goPage(i)}>
                  {s.term}
                </button>
              ))}
            </div>
            <div
              className="pager vt-deck"
              ref={pagerRef}
              onPointerDown={() => (going.current = null)}
              onWheel={() => (going.current = null)}
              onScroll={(e) => {
                const el = e.currentTarget;
                const w = (el.firstElementChild as HTMLElement)?.offsetWidth ?? 1;
                const i = Math.round(el.scrollLeft / (w + 10));
                // 탭을 눌러 넘어가는 동안에는 지나치는 학기를 고르지 않는다
                if (going.current === i) going.current = null;
                else if (going.current === null && i !== page) setPage(i);
              }}
            >
              {plan.semesters.map((s) => (
                <article className="ch-sem" key={s.term}>
                  {(['교과', '비교과'] as const).map((tag) => (
                    <div key={tag}>
                      <span>{tag}</span>
                      <p>
                        {s.items
                          .filter((i) => i.tag === tag)
                          .map((it) => (
                            <button key={it.key} className={`ch-it${tag === '비교과' ? ' act' : ''}${ref?.key === it.key ? ' sel' : ''}`} aria-pressed={ref?.key === it.key} onClick={() => pick(it)}>
                              {it.name}
                            </button>
                          ))}
                      </p>
                    </div>
                  ))}
                </article>
              ))}
            </div>
            <div className="ch-foot">
              <span>{changes.length ? `선배와 바꾼 것 ${changes.length}개` : ''}</span>
              <button className="ch-fold" aria-label="접기" onClick={() => setExpanded(false)}>
                <i />
              </button>
              {unsaved && (
                <button className="ch-save" onClick={() => setSaveOpen(true)}>
                  {saved ? '바꾼 계획 저장' : '계획 저장'}
                </button>
              )}
            </div>
          </div>
        </div>
        <div className={`ch-fit${expanded ? '' : ' on'}`} {...(expanded ? { inert: '' } : {})}>
          <div className="mini">
            <button className="ch-open" aria-label="플랜 펼치기" onClick={() => setExpanded(true)}>
              <b>{plan.semesters[page]?.label}</b>
              <span>{plan.semesters[page]?.items.map((i) => i.name).join(', ')}</span>
              {Icon.down}
            </button>
            {unsaved && (
              <button className="btn-sm btn-primary" onClick={() => setSaveOpen(true)}>
                저장
              </button>
            )}
          </div>
        </div>
      </div>

      <div
        className="msgs"
        ref={msgsRef}
        onWheel={foldOnScroll}
        onTouchMove={foldOnScroll}
        onScroll={(e) => {
          const el = e.currentTarget;
          stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 24;
        }}
      >
        {msgs.map((m) =>
          m.role === 'system' ? (
            <div className="sys" key={m.id}>
              {m.text}
              {m.changeId && <button onClick={() => revert(m.changeId!)}>되돌리기</button>}
            </div>
          ) : (
            <div className={`brow ${m.role}`} key={m.id}>
              <div className="bcol">
            <div className={`bubble ${m.role}`}>
              {m.ref && <div className="quote">{m.ref.name}</div>}
              {m.text}
              {m.proposal && (
                <div className="prop">
                  <div className="t">플랜 바꾸기 제안</div>
                  <div className="w">
                    {plan.semesters.find((s) => s.term === m.proposal!.term)?.label} · {m.proposal.to.kind === 'course' ? '교과' : '비교과'}
                  </div>
                  <div className="ft">
                    <s>{m.proposal.from.name}</s> → <b>{m.proposal.to.name}</b>
                  </div>
                  {m.proposalState === 'open' ? (
                    <div style={{ display: 'flex', gap: 8 }}>
                      <button className="btn-sm btn-primary" style={{ flex: 1, height: 40 }} onClick={() => apply(m)}>
                        바꾸기
                      </button>
                      <button
                        className="btn-sm"
                        style={{ flex: 1, height: 40, background: '#fff', border: '1px solid var(--line2)', whiteSpace: 'nowrap', fontSize: 13 }}
                        onClick={() => setMsgs((ms) => ms.map((x) => (x.id === m.id ? { ...x, proposalState: 'dismissed' } : x)))}
                      >
                        그대로 둘래요
                      </button>
                    </div>
                  ) : (
                    <div className="sub">{m.proposalState === 'applied' ? '플랜에 반영했어요' : '그대로 두었어요'}</div>
                  )}
                </div>
              )}
            </div>
              </div>
            </div>
          ),
        )}
        {streaming !== null && (
          <div className="brow senior">
            <div className="bcol">
              <div className="bubble senior">{streaming}</div>
            </div>
          </div>
        )}
        {thinking && (
          <div className="thinking" aria-live="polite">
            <Upper persona={persona} height={74} style={{ marginLeft: 18, alignSelf: 'flex-start' }} />
            <div className="b">
              <div className="dd">
                <i />
                <i />
                <i />
              </div>
              {thinking}
            </div>
          </div>
        )}
      </div>

      <div className={`composer${kb ? ' kb' : ''}`} >
        {ref && (
          <div className="refchip">
            <div>
              이 항목에 대해 물어보기
              <b>{ref.name}</b>
            </div>
            <button aria-label="취소" onClick={() => setRef(null)} style={{ color: 'var(--sub)' }}>
              {Icon.close}
            </button>
          </div>
        )}
        <form
          className="inputbar vt-ask"
          onSubmit={(e) => {
            e.preventDefault();
            send();
          }}
        >
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            onFocus={() => setExpanded(false)}
            enterKeyHint="send"
            autoComplete="off"
            placeholder={thinking || streaming !== null ? '선배가 답장 쓰는 중…' : hint}
            aria-label="메시지"
          />
          <button type="submit" className={`send${text.trim() ? ' on' : ''}`} aria-label="보내기">
            {Icon.send(text.trim() ? '#fff' : '#8A8E99')}
          </button>
        </form>
      </div>

      {saveOpen && (
        <Sheet onClose={() => setSaveOpen(false)}>
          <h2 className="h2" style={{ marginTop: 6 }}>{saved ? '바꾼 계획을 저장할까요?' : '이 계획으로 저장할까요?'}</h2>
          <p className="sub" style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 8, fontSize: 13 }}>
            <Avatar persona={plan.main} size={20} />
            {SENIORS[plan.main].name}와 만든 플랜{changes.length ? ` · 바꾼 것 ${changes.length}개` : ''}
          </p>
          <div style={{ marginTop: 18 }}>
            {plan.semesters.map((s) => (
              <div key={s.term} style={{ display: 'flex', gap: 16, padding: '12px 0', borderTop: '1px solid var(--line)' }}>
                <b style={{ fontSize: 15, width: 28 }}>{s.term}</b>
                <div style={{ flex: 1, fontSize: 14, lineHeight: 1.5 }}>
                  <div>{s.items.filter((i) => i.kind === 'course').map((i) => i.name).join(' · ')}</div>
                  <div className="sub" style={{ fontSize: 13 }}>{s.items.filter((i) => i.kind === 'activity').map((i) => i.name).join(' · ')}</div>
                  {changedTerms.has(s.term) && <div style={{ color: 'var(--green-text)', fontSize: 12, fontWeight: 700 }}>선배와 바꿈</div>}
                </div>
              </div>
            ))}
          </div>
          <div style={{ height: 16 }} />
          <button className="btn btn-primary" onClick={save}>
            {saved ? '저장하고 홈으로' : '이 계획으로 저장'}
          </button>
          <button className="btn-link sub" onClick={() => setSaveOpen(false)}>
            조금 더 이야기할래요
          </button>
        </Sheet>
      )}
    </div>
  );
}
