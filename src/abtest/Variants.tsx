// 교과목 가이드 추천 결과의 네 가지 보기. 모두 같은 추천 목록(recs)을 받는다.
import { useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import type { Category, Course } from '../data/catalog';
import { gradStatus, type PreStatus } from '../logic/plan';
import { setReact, toggleReact, useApp } from '../state/store';
import { openCourse, reduceMotion } from './variant';

export interface Rec {
  course: Course;
  rank: number;
  pre: PreStatus[];
  why?: string;
  priority?: string;
}
type Tier = 'core' | 'support' | 'explore';
const TIER_NAME: Record<Tier, string> = { core: '꼭 들을 과목', support: '같이 들으면 좋은 과목', explore: '둘러볼 과목' };
const TIER_SHORT: Record<Tier, string> = { core: '꼭', support: '같이', explore: '둘러보기' };
/** AI 등급이 있으면 그대로, 없으면(규칙 엔진) 순위로 나눈다 */
const tierOf = (r: Rec): Tier =>
  r.priority === 'core' || r.priority === 'support' || r.priority === 'explore' ? r.priority : r.rank <= 5 ? 'core' : r.rank <= 10 ? 'support' : 'explore';

export const CAT_SHORT: Record<Category, string> = {
  '전공코어 기초필수': '기초필수',
  전공코어: '전공코어',
  전공심화: '전공심화',
  전공실험: '전공실험',
  학석공통: '학석공통',
  프로젝트: '프로젝트',
  창업: '창업',
  교양: '교양',
};
const termText = (t: string) => `${t[0]}학년 ${t[2]}학기`;
const whyOf = (r: Rec) => r.why ?? r.course.why;
const missingPre = (r: Rec) => r.pre.filter((p) => p.status !== 'taken');

export const Heart = ({ on, size = 20 }: { on: boolean; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
    <path
      d="M12 20.3s-7.6-4.6-7.6-10.4A4.3 4.3 0 0 1 12 7.4a4.3 4.3 0 0 1 7.6 2.5c0 5.8-7.6 10.4-7.6 10.4z"
      fill={on ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinejoin="round"
    />
  </svg>
);
const Cross = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden>
    <path d="M6.5 6.5l11 11M17.5 6.5l-11 11" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
  </svg>
);
const Chev = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden>
    <path d="m9 6 6 6-6 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

function HeartBtn({ id, label }: { id: string; label: string }) {
  const on = useApp((s) => s.courseReact[id] === 'like');
  return (
    <button
      className={`ab-heart${on ? ' on' : ''}`}
      aria-pressed={on}
      aria-label={`${label} 마음에 들어요`}
      onClick={(e) => {
        e.stopPropagation();
        toggleReact(id, 'like');
      }}
    >
      <Heart on={on} />
    </button>
  );
}

function Tags({ r }: { r: Rec }) {
  const c = r.course;
  return (
    <span className="ab-tags">
      <span>{CAT_SHORT[c.cat]}</span>
      <span>{termText(c.term)}</span>
      {c.tenK && <span>1만라인</span>}
    </span>
  );
}

/* ───────── A 순위 목록 (지금 버전 + 누르면 상세) ───────── */
export function ListView({ recs }: { recs: Rec[] }) {
  const nav = useNavigate();
  return (
    <ol className="ab-list">
      {recs.map((r) => (
        <li key={r.course.id}>
          <div className="ab-row">
          <button className="ab-row-main" onClick={(e) => openCourse(nav, e.currentTarget.parentElement, r.course.id, { why: whyOf(r) })}>
            <span className={`ab-rank${r.rank <= 3 ? ' top' : ''}`}>{r.rank}</span>
            <span className="ab-row-body">
              <b>{r.course.name}</b>
              <Tags r={r} />
              <span className="ab-why">{whyOf(r)}</span>
              {missingPre(r).length > 0 && <span className="ab-pre">먼저 들을 과목 · {missingPre(r).map((p) => p.name).join(', ')}</span>}
            </span>
          </button>
          <span className="ab-row-end">
            <HeartBtn id={r.course.id} label={r.course.name} />
          </span>
          </div>
        </li>
      ))}
    </ol>
  );
}

/* ───────── B 카드 넘기기 ───────── */
type Filter = 'all' | Tier;
const SWIPE = 96;

export function DeckView({ recs }: { recs: Rec[] }) {
  const nav = useNavigate();
  const react = useApp((s) => s.courseReact);
  const [filter, setFilter] = useState<Filter>('all');
  const list = useMemo(() => (filter === 'all' ? recs : recs.filter((r) => tierOf(r) === filter)), [recs, filter]);
  const [idx, setIdx] = useState(0);
  const [dx, setDx] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [fly, setFly] = useState<0 | 1 | -1>(0);
  const [saved, setSaved] = useState(false);
  const start = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const topRef = useRef<HTMLDivElement>(null);
  useEffect(() => setIdx(0), [filter]);

  const liked = recs.filter((r) => react[r.course.id] === 'like');
  const cur = list[idx];
  const done = idx >= list.length;

  const decide = (dir: 1 | -1) => {
    if (!cur || fly) return;
    setReact(cur.course.id, dir === 1 ? 'like' : 'pass');
    if (reduceMotion()) {
      setIdx((i) => i + 1);
      setDx(0);
      return;
    }
    setFly(dir);
    window.setTimeout(() => {
      setIdx((i) => i + 1);
      setFly(0);
      setDx(0);
    }, 280);
  };
  const open = () => cur && openCourse(nav, topRef.current, cur.course.id, { why: whyOf(cur) });

  const down = (e: RPointerEvent) => {
    if (fly) return;
    start.current = { x: e.clientX, y: e.clientY, moved: false };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setDragging(true);
  };
  const move = (e: RPointerEvent) => {
    const s = start.current;
    if (!s) return;
    const x = e.clientX - s.x;
    if (Math.abs(x) > 6 || Math.abs(e.clientY - s.y) > 6) s.moved = true;
    setDx(x);
  };
  const up = () => {
    const s = start.current;
    start.current = null;
    setDragging(false);
    if (!s) return;
    if (!s.moved) {
      setDx(0);
      open();
    } else if (Math.abs(dx) > SWIPE) decide(dx > 0 ? 1 : -1);
    else setDx(0);
  };

  const p = Math.min(1, Math.abs(dx) / SWIPE);
  const counts = { all: recs.length, core: 0, support: 0, explore: 0 } as Record<Filter, number>;
  recs.forEach((r) => counts[tierOf(r)]++);

  return (
    <div className="ab-deck-wrap">
      <div className="ab-deck-top">
        <div className="ab-filters" role="tablist">
          {(['all', 'core', 'support', 'explore'] as Filter[])
            .filter((f) => counts[f] > 0)
            .map((f) => (
              <button key={f} role="tab" aria-selected={filter === f} className={filter === f ? 'on' : ''} onClick={() => setFilter(f)}>
                {f === 'all' ? '전체' : TIER_SHORT[f]} {counts[f]}
              </button>
            ))}
        </div>
        <button className={`ab-saved-btn${saved ? ' on' : ''}`} onClick={() => setSaved((v) => !v)} aria-pressed={saved}>
          <Heart on size={15} /> {liked.length}
        </button>
      </div>

      {saved ? (
        <SavedList recs={liked} empty="아직 마음에 든 과목이 없어요. 카드를 오른쪽으로 넘기면 여기에 모여요." />
      ) : done ? (
        <div className="ab-deck-end">
          <p className="ab-end-title">{list.length}과목을 다 봤어요</p>
          <SavedList recs={liked} empty="마음에 든 과목이 없어요." />
          <button className="ab-ghost" onClick={() => setIdx(0)}>
            처음부터 다시 보기
          </button>
        </div>
      ) : (
        <>
          <div className="ab-deck" aria-live="polite">
            {list
              .slice(idx, idx + 3)
              .map((r, k) => {
                const depth = k === 0 ? 0 : Math.max(0, k - p);
                const style =
                  k === 0
                    ? {
                        transform: fly
                          ? `translate(${fly * 520}px, 40px) rotate(${fly * 22}deg)`
                          : `translateX(${dx}px) rotate(${dx / 16}deg)`,
                        transition: dragging ? 'none' : undefined,
                      }
                    : { transform: `translateY(${depth * 14}px) scale(${1 - depth * 0.05})`, transition: dragging ? 'none' : undefined };
                return (
                  <div
                    key={r.course.id}
                    ref={k === 0 ? topRef : undefined}
                    className={`ab-card${k === 0 ? ' top' : ''}`}
                    style={{ ...style, zIndex: 10 - k }}
                    onPointerDown={k === 0 ? down : undefined}
                    onPointerMove={k === 0 ? move : undefined}
                    onPointerUp={k === 0 ? up : undefined}
                    onPointerCancel={k === 0 ? () => (setDragging(false), setDx(0), (start.current = null)) : undefined}
                    role={k === 0 ? 'button' : undefined}
                    tabIndex={k === 0 ? 0 : -1}
                    aria-hidden={k !== 0}
                    onKeyDown={k === 0 ? (e) => e.key === 'Enter' && open() : undefined}
                  >
                    {k === 0 && (
                      <>
                        <span className="ab-stamp like" style={{ opacity: dx > 0 ? p : fly === 1 ? 1 : 0 }}>마음에 들어요</span>
                        <span className="ab-stamp pass" style={{ opacity: dx < 0 ? p : fly === -1 ? 1 : 0 }}>넘기기</span>
                      </>
                    )}
                    <div className="ab-card-head">
                      <span className="ab-card-rank">{String(r.rank).padStart(2, '0')}</span>
                      <span className="ab-card-tier">{TIER_NAME[tierOf(r)]}</span>
                    </div>
                    <div className="ab-card-mid">
                      {r.course.courseCode && <span className="ab-code">{r.course.courseCode}</span>}
                      <h3>{r.course.name}</h3>
                      <p>{whyOf(r)}</p>
                    </div>
                    <div className="ab-card-foot">
                      <Tags r={r} />
                      {missingPre(r).length > 0 && <span className="ab-card-pre">먼저 · {missingPre(r).map((x) => x.name).join(', ')}</span>}
                      <span className="ab-card-hint">눌러서 강의계획 보기</span>
                    </div>
                  </div>
                );
              })
              .reverse()}
          </div>
          <div className="ab-deck-ctl">
            <button className="ab-round" onClick={() => decide(-1)} aria-label="넘기기">
              <Cross />
            </button>
            <span className="ab-count">
              <b>{idx + 1}</b> / {list.length}
            </span>
            <button className="ab-round ink" onClick={() => decide(1)} aria-label="마음에 들어요">
              <Heart on size={22} />
            </button>
          </div>
        </>
      )}
    </div>
  );
}

function SavedList({ recs, empty }: { recs: Rec[]; empty: string }) {
  const nav = useNavigate();
  if (!recs.length) return <p className="ab-empty">{empty}</p>;
  return (
    <ul className="ab-saved">
      {recs.map((r, i) => (
        <li key={r.course.id} style={{ animationDelay: `${i * 40}ms` }}>
          <button onClick={(e) => openCourse(nav, e.currentTarget, r.course.id, { why: whyOf(r) })}>
            <span className="ab-saved-mark">{String(r.rank).padStart(2, '0')}</span>
            <span className="ab-saved-body">
              <b>{r.course.name}</b>
              <Tags r={r} />
            </span>
            <Chev />
          </button>
        </li>
      ))}
    </ul>
  );
}

/* ───────── C 선배 Pick 3 + 묶음 ───────── */
export function PickView({ recs }: { recs: Rec[] }) {
  const nav = useNavigate();
  const picks = recs.slice(0, 3);
  const rest = recs.slice(3);
  const groups = (['core', 'support', 'explore'] as Tier[]).map((t) => ({ t, list: rest.filter((r) => tierOf(r) === t) })).filter((g) => g.list.length);
  const [open, setOpen] = useState<Tier | null>(null);
  return (
    <div className="ab-pick">
      <p className="ab-sec">선배 Pick</p>
      <ol className="ab-picks">
        {picks.map((r, i) => (
          <li key={r.course.id} style={{ animationDelay: `${i * 70}ms` }}>
            <div className="ab-pick-card">
            <button className="ab-pick-main" onClick={(e) => openCourse(nav, e.currentTarget.parentElement, r.course.id, { why: whyOf(r) })}>
              <span className="ab-pick-n">{i + 1}</span>
              <span className="ab-pick-body">
                <b>{r.course.name}</b>
                <span className="ab-why clamp2">{whyOf(r)}</span>
                <Tags r={r} />
              </span>
            </button>
            <HeartBtn id={r.course.id} label={r.course.name} />
            </div>
          </li>
        ))}
      </ol>
      {groups.map(({ t, list }) => (
        <section key={t} className={`ab-group${open === t ? ' open' : ''}`}>
          <button className="ab-group-head" onClick={() => setOpen((o) => (o === t ? null : t))} aria-expanded={open === t}>
            <span>{t === 'core' ? '이것도 꼭 들을 과목' : TIER_NAME[t]}</span>
            <small>{list.length}</small>
            <span className="ab-group-chev">
              <Chev />
            </span>
          </button>
          <div className="ab-group-body">
            <div>
              {list.map((r) => (
                <div key={r.course.id} className="ab-mini">
                  <button className="ab-mini-main" onClick={(e) => openCourse(nav, e.currentTarget.parentElement, r.course.id, { why: whyOf(r) })}>
                    <b>{r.course.name}</b>
                    <span className="ab-mini-cat">{CAT_SHORT[r.course.cat]}</span>
                  </button>
                  <HeartBtn id={r.course.id} label={r.course.name} />
                </div>
              ))}
            </div>
          </div>
        </section>
      ))}
    </div>
  );
}

/* ───────── D 담으며 채우기 ───────── */
export function BasketView({ recs }: { recs: Rec[] }) {
  const nav = useNavigate();
  const react = useApp((s) => s.courseReact);
  return (
    <div className="ab-grid">
      {recs.map((r, i) => {
        const on = react[r.course.id] === 'like';
        return (
          <div key={r.course.id} className={`ab-tile${on ? ' on' : ''}`} style={{ animationDelay: `${Math.min(i, 8) * 35}ms` }}>
            <button className="ab-tile-body" onClick={(e) => openCourse(nav, e.currentTarget.parentElement, r.course.id, { why: whyOf(r) })}>
              <span className="ab-tile-top">
                <span>{r.rank}</span>
                <span>{CAT_SHORT[r.course.cat]}</span>
              </span>
              <b>{r.course.name}</b>
              <span className="ab-tile-short">{r.course.short}</span>
            </button>
            <button className="ab-add" aria-pressed={on} onClick={() => toggleReact(r.course.id, 'like')}>
              {on ? '담았어요' : '담기'}
            </button>
          </div>
        );
      })}
    </div>
  );
}

/** D 버전 아래 고정 띠: 담은 과목으로 졸업요건이 얼마나 채워지는지 */
export function BasketTray({ recs, taken, entryYear }: { recs: Rec[]; taken: string[]; entryYear: number }) {
  const react = useApp((s) => s.courseReact);
  const picked = recs.filter((r) => react[r.course.id] === 'like').map((r) => r.course.id);
  const before = gradStatus(taken, entryYear);
  const after = gradStatus([...taken, ...picked], entryYear);
  const rows = [
    { k: '전공코어', a: before.core.done + before.basics.done, b: after.core.done + after.basics.done, t: before.core.total + before.basics.total },
    { k: '전공심화', a: before.adv.done, b: after.adv.done, t: before.adv.total },
    ...(before.tenK.total ? [{ k: '1만라인', a: before.tenK.done, b: after.tenK.done, t: before.tenK.total }] : []),
  ];
  return (
    <div className="ab-tray" aria-live="polite">
      <div className="ab-tray-head">
        <b>담은 과목 {picked.length}</b>
        <span>졸업요건에서 채워지는 칸</span>
      </div>
      <div className="ab-tray-bars">
        {rows.map((x) => (
          <div key={x.k} className="ab-bar">
            <span className="ab-bar-k">{x.k}</span>
            <span className="ab-bar-track">
              <i className="done" style={{ width: `${(x.a / x.t) * 100}%` }} />
              <i className="add" style={{ left: `${(x.a / x.t) * 100}%`, width: `${((x.b - x.a) / x.t) * 100}%` }} />
            </span>
            <span className="ab-bar-v">
              {x.b}/{x.t}
              {x.b > x.a && <em> +{x.b - x.a}</em>}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
