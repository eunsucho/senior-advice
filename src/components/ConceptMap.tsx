import { useMemo, useState } from 'react';
import { COURSE_BY_ID } from '../data/catalog';
import { conceptsOf, recapQuestion } from '../data/concepts';
import type { TypeCode } from '../data/profiles';
import type { PlanItem, SeniorPlan } from '../logic/plan';
import { setState, useApp } from '../state/store';
import { Icon, Sheet } from './ui';

export interface Topic {
  /** 플랜 항목의 key. 이미 들은 과목은 없다 */
  key?: string;
  id: string;
  name: string;
  concepts: string[];
  done: boolean;
}
const ck = (id: string, c: string) => `${id}:${c}`;
export const setConcept = (id: string, c: string, on: boolean) => setState((s) => ({ concepts: { ...s.concepts, [ck(id, c)]: on } }));
export const topicOfTaken = (id: string): Topic | null => {
  const c = COURSE_BY_ID[id];
  return c ? { id, name: c.name, concepts: conceptsOf(id, c.field), done: true } : null;
};
export const topicOf = (it: PlanItem, checks: Record<string, boolean>): Topic => ({
  key: it.key,
  id: it.id,
  name: it.name,
  concepts: it.kind === 'course' ? conceptsOf(it.id, COURSE_BY_ID[it.id]?.field) : [],
  done: !!checks[it.key],
});

/** 과목 하나: 다 들었는지, 어떤 개념이 기억나는지 */
function TopicSheet({ t, onClose, onAsk }: { t: Topic; onClose: () => void; onAsk: (t: Topic, concept: string) => void }) {
  const known = useApp((s) => s.concepts);
  const checked = useApp((s) => (t.key ? !!s.checks[t.key] : true));
  return (
    <Sheet onClose={onClose}>
      <h2 className="h2">{t.name}</h2>
      {t.key && (
        <button className={`cm-done${checked ? ' on' : ''}`} aria-pressed={checked} onClick={() => setState((s) => ({ checks: { ...s.checks, [t.key!]: !checked } }))}>
          <span>{t.concepts.length ? '이 과목을 다 들었어요' : '이 활동을 마쳤어요'}</span>
          <i>{checked && Icon.check('#fff', 12)}</i>
        </button>
      )}
      {t.concepts.length > 0 && (
        <>
          <h3 className="tk-h">기억나는 개념을 눌러 칠해 보세요</h3>
          <div className="cm-list">
            {t.concepts.map((c, i) => {
              const on = !!known[ck(t.id, c)];
              return (
                <div key={c} className={on ? 'on' : ''}>
                  <button aria-pressed={on} onClick={() => setConcept(t.id, c, !on)}>
                    <b>{c}</b>
                    <small>{recapQuestion(c, i)}</small>
                  </button>
                  {!on && (
                    <button className="cm-ask" onClick={() => onAsk(t, c)}>
                      선배에게 묻기
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}
      <button className="btn btn-primary" style={{ marginTop: 16 }} onClick={onClose}>
        확인
      </button>
    </Sheet>
  );
}

const W = 342;
const BOX = 138;
const BOX_H = 46;
const PILL_H = 27;
const COURSE_H = 118;
const ACT_H = 78;
const TERM_H = 40;

/** 개념 지도. 들은 과목과 기억나는 개념이 칠해지고(컬러) 도장이 찍힌다(도장) */
export function ConceptMap({ plan, taken, checks, type, onAsk }: { plan: SeniorPlan; taken: string[]; checks: Record<string, boolean>; type: TypeCode; onAsk: (t: Topic, concept: string) => void }) {
  const known = useApp((s) => s.concepts);
  const [open, setOpen] = useState<Topic | null>(null);
  const [look, setLook] = useState<'color' | 'stamp'>(() => {
    try {
      return localStorage.getItem('kz:map') === 'stamp' ? 'stamp' : 'color';
    } catch {
      return 'color';
    }
  });
  const pickLook = (v: 'color' | 'stamp') => {
    setLook(v);
    try {
      localStorage.setItem('kz:map', v);
    } catch {
      /* 이번에만 적용 */
    }
  };

  // 과목은 좌우로 번갈아 놓고, 반대쪽에 개념 세 개를 매단다
  const { nodes, terms, height } = useMemo(() => {
    let y = 0;
    let left = true;
    const nodes: { t: Topic; act: boolean; left: boolean; x: number; y: number }[] = [];
    const terms: { label: string; y: number }[] = [];
    for (const s of plan.semesters) {
      terms.push({ label: s.label, y });
      y += TERM_H;
      for (const it of s.items) {
        const act = it.kind === 'activity';
        const h = act ? ACT_H : COURSE_H;
        nodes.push({ t: topicOf(it, checks), act, left, x: act ? (W - BOX) / 2 : left ? 0 : W - BOX, y: y + (h - BOX_H) / 2 });
        y += h;
        if (!act) left = !left;
      }
    }
    return { nodes, terms, height: y + 6 };
  }, [plan, checks]);

  const past = taken.map(topicOfTaken).filter((t): t is Topic => !!t);
  const total = [...past, ...nodes.map((n) => n.t)].flatMap((t) => t.concepts.map((c) => ck(t.id, c)));
  const got = total.filter((k) => known[k]).length;
  const Stamp = ({ big }: { big?: boolean }) => (
    <i className={`cm-stamp${big ? ' big' : ''}`} aria-hidden>
      {big ? <img src={`img/${type}.webp`} alt="" /> : Icon.check('currentColor', 11)}
    </i>
  );

  return (
    <section className={`cm ${look}`}>
      <div className="cm-top">
        <div>
          <h2 className="h3">개념 지도</h2>
          <p>
            개념 {total.length}개 중 <b>{got}개</b>를 기억해요
          </p>
        </div>
        <div className="cm-look" role="group" aria-label="표시 방법">
          <button aria-pressed={look === 'color'} className={look === 'color' ? 'on' : ''} onClick={() => pickLook('color')}>
            컬러
          </button>
          <button aria-pressed={look === 'stamp'} className={look === 'stamp' ? 'on' : ''} onClick={() => pickLook('stamp')}>
            도장
          </button>
        </div>
      </div>

      {past.length > 0 && (
        <>
          <p className="cm-term">지금까지 들은 과목</p>
          <div className="cm-past">
            {past.map((t) => {
              const n = t.concepts.filter((c) => known[ck(t.id, c)]).length;
              return (
                <button key={t.id} className={`k${n}`} onClick={() => setOpen(t)}>
                  {t.name}
                  <small>
                    {n}/{t.concepts.length}
                  </small>
                </button>
              );
            })}
          </div>
        </>
      )}

      <div className="cm-map" style={{ width: W, height }}>
        <svg width={W} height={height} aria-hidden>
          {nodes.slice(1).map((n, i) => {
            const p = nodes[i];
            const [ax, ay, bx, by] = [p.x + BOX / 2, p.y + BOX_H, n.x + BOX / 2, n.y];
            const m = (ay + by) / 2;
            return <path key={n.t.key} className={`road${p.t.done ? ' on' : ''}`} d={`M${ax} ${ay}C${ax} ${m} ${bx} ${m} ${bx} ${by}`} />;
          })}
          {nodes.flatMap((n) =>
            n.t.concepts.map((c, i) => {
              const x1 = n.left ? n.x + BOX : n.x;
              const x2 = n.left ? x1 + 34 : x1 - 34;
              const y1 = n.y + BOX_H / 2;
              const y2 = y1 + (i - 1) * (PILL_H + 7);
              return <path key={`${n.t.key}${c}`} className={known[ck(n.t.id, c)] ? 'on' : ''} d={`M${x1} ${y1}C${(x1 + x2) / 2} ${y1} ${(x1 + x2) / 2} ${y2} ${x2} ${y2}`} />;
            }),
          )}
        </svg>
        {terms.map((t) => (
          <p className="cm-term at" key={t.label} style={{ top: t.y }}>
            {t.label}
          </p>
        ))}
        {nodes.map((n) => (
          <div key={n.t.key}>
            <button className={`cm-box${n.act ? ' act' : ''}${n.t.done ? ' on' : ''}`} style={{ left: n.x, top: n.y, width: BOX, height: BOX_H }} onClick={() => setOpen(n.t)}>
              <span>{n.t.name}</span>
              {look === 'stamp' && n.t.done && <Stamp big />}
            </button>
            {n.t.concepts.map((c, i) => {
              const on = !!known[ck(n.t.id, c)];
              return (
                <button
                  key={c}
                  className={`cm-pill${on ? ' on' : ''}`}
                  style={{ [n.left ? 'left' : 'right']: BOX + 34, top: n.y + BOX_H / 2 - PILL_H / 2 + (i - 1) * (PILL_H + 7), height: PILL_H }}
                  onClick={() => setOpen(n.t)}
                >
                  {c}
                  {look === 'stamp' && on && <Stamp />}
                </button>
              );
            })}
          </div>
        ))}
      </div>
      {open && <TopicSheet t={open} onClose={() => setOpen(null)} onAsk={onAsk} />}
    </section>
  );
}

/** 되짚어 보기: 들은 과목의 개념을 한 번에 하나씩 묻는다 */
export function Recap({ topics, onAsk }: { topics: Topic[]; onAsk: (t: Topic, concept: string) => void }) {
  const known = useApp((s) => s.concepts);
  // 이번에 넘긴 질문은 뒤로 보낸다
  const [later, setLater] = useState<string[]>([]);
  const [faint, setFaint] = useState(false);
  const all = topics.flatMap((t) => t.concepts.map((c, i) => ({ t, c, i, k: ck(t.id, c) })));
  const left = all.filter((q) => !known[q.k]);
  const q = left.find((x) => !later.includes(x.k)) ?? left[0];
  if (!all.length) return null;
  const next = () => {
    if (q) setLater((p) => [...p.filter((k) => k !== q.k), q.k]);
    setFaint(false);
  };
  return (
    <section className="rc">
      <div className="rc-h">
        <h2 className="h3">되짚어 보기</h2>
        <span>
          {all.length - left.length} / {all.length}
        </span>
      </div>
      {!q ? (
        <p className="rc-q">들은 과목의 개념을 모두 떠올렸어요.</p>
      ) : (
        <div key={q.k} className="rc-in">
          <p className="rc-c">{q.t.name}</p>
          <p className="rc-q">{recapQuestion(q.c, q.i)}</p>
          {faint ? (
            <div className="rc-b">
              <button onClick={() => onAsk(q.t, q.c)}>선배에게 물어보기</button>
              <button onClick={next}>다음 질문</button>
            </div>
          ) : (
            <div className="rc-b">
              <button className="yes" onClick={() => setConcept(q.t.id, q.c, true)}>
                기억나요
              </button>
              <button onClick={() => setFaint(true)}>가물가물해요</button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
