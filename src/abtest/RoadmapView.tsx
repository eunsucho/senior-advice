// E 로드맵: 위는 과목 로드맵(층 = 코어 → 심화 → 실험 순, 진할수록 먼저), 아래는 좌우로 넘기는 폴더 카드.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Opener } from '../components/Opener';
import { COURSES, tileName, type Category, type Course, type Term } from '../data/catalog';
import { FIELDS, SENIORS, type Persona } from '../data/profiles';
import { SYLLABI } from '../data/syllabus';
import { currentTerm, termLabel } from '../logic/plan';
import { getState, markGuided, toggleReact, useApp, useTakenAll } from '../state/store';
import { Heart, type Rec } from './Variants';
import { openCourse, reduceMotion } from './variant';

const TERMS: Term[] = ['1-1', '1-2', '2-1', '2-2', '3-1', '3-2', '4-1', '4-2'];
const LAYERS: { id: string; short: string; name: string; cats: Category[]; rows: number }[] = [
  { id: 'core', short: '코어', name: '전공코어', cats: ['전공코어 기초필수', '전공코어'], rows: 3 },
  { id: 'adv', short: '심화', name: '전공심화', cats: ['전공심화'], rows: 3 },
  { id: 'lab', short: '실험', name: '전공실험', cats: ['전공실험'], rows: 2 },
  { id: 'grad', short: '학석', name: '학석공통', cats: ['학석공통'], rows: 2 },
  { id: 'etc', short: '기타', name: '', cats: ['프로젝트', '창업', '교양'], rows: 1 },
];
const layerOf = (c: Course) => LAYERS.find((l) => l.cats.includes(c.cat))!;

// 로드맵 치수(px). 선을 그릴 때도 같은 값을 쓴다
const LEFT = 34;
const CW = 108;
const GAP = 5;
const CH = 27;
const ROW = 32;
const HEAD = 28;

interface Cell {
  course: Course;
  x: number;
  y: number;
}

/** 이미 보이는 과목이면 그대로 두고, 가려졌을 때만 가운데로 (층 순서가 계속 보이게) */
const topFor = (m: HTMLElement, c: Cell) =>
  c.y - HEAD >= m.scrollTop && c.y + CH + 4 <= m.scrollTop + m.clientHeight ? m.scrollTop : c.y - HEAD - (m.clientHeight - HEAD - CH) / 2;

const focusOnce = (el: HTMLElement | null) => el?.focus({ preventScroll: true });

/** 자세히 보기와 좋아요가 무엇인지 한 번만 알려 준다. 두 버튼 자리만 밝게 남긴다 */
function ButtonTips({ card, onClose }: { card: () => HTMLElement | undefined; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<{ w: number; h: number; like: DOMRect; more: DOMRect } | null>(null);
  useLayoutEffect(() => {
    const measure = () => {
      const o = ref.current!.getBoundingClientRect();
      const of = (sel: string) => {
        const b = card()!.querySelector(sel)!.getBoundingClientRect();
        return new DOMRect(b.x - o.x, b.y - o.y, b.width, b.height);
      };
      setAt({ w: o.width, h: o.height, like: of('.rm-like'), more: of('.rm-more-btn') });
    };
    measure();
    // 카드가 아직 올라오는 중이거나 화면 크기가 바뀌면 다시 잰다
    const ro = new ResizeObserver(measure);
    ro.observe(card()!);
    ro.observe(ref.current!);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const hole = (b: DOMRect, pad: number) => {
    const [x, y, w, h] = [b.x - pad, b.y - pad, b.width + pad * 2, b.height + pad * 2];
    const r = h / 2;
    return `M${x + r} ${y}h${w - h}a${r} ${r} 0 0 1 0 ${h}h${h - w}a${r} ${r} 0 0 1 0 ${-h}z`;
  };
  return (
    <div className="rm-tips" ref={ref} role="dialog" aria-label="버튼 안내" onClick={onClose}>
      {at && (
        <>
          <svg width={at.w} height={at.h} aria-hidden>
            <path fillRule="evenodd" d={`M0 0H${at.w}V${at.h}H0Z${hole(at.like, 4)}${hole(at.more, 2)}`} />
          </svg>
          <i className="rm-ring" style={{ left: at.like.x - 4, top: at.like.y - 4, width: at.like.width + 8, height: at.like.height + 8 }} />
          <i className="rm-ring" style={{ left: at.more.x - 2, top: at.more.y - 2, width: at.more.width + 4, height: at.more.height + 4 }} />
          <div className="rm-tip r" style={{ right: at.w - at.like.right - 4, bottom: at.h - at.like.top + 18 }}>
            <i>
              <Heart on size={18} />
            </i>
            <p>
              <b>좋아요</b>
              저장하고 학기 계획에 먼저 넣어요
            </p>
          </div>
          <div className="rm-tip" style={{ left: at.more.left - 2, bottom: at.h - at.more.top + 16 }}>
            <i>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
                <path d="M6 3.5h8.5L19 8v12.5H6zM9.5 12h6M9.5 16h6" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </i>
            <p>
              <b>{card()!.querySelector('.rm-more-btn')!.textContent}</b>
              강의 상세 자료를 볼 수 있어요
            </p>
          </div>
          <button style={{ top: at.more.bottom + 12 > at.h - 48 ? at.more.top - 2 : at.more.bottom + 12 }} ref={focusOnce}>
            확인
          </button>
        </>
      )}
    </div>
  );
}

/** 상세 화면에 다녀와도 보던 카드로 돌아오게 */
let lastIndex = 0;

export function RoadmapView({ recs: ranked, palette }: { recs: Rec[]; palette: string }) {
  const nav = useNavigate();
  // 순위가 아니라 로드맵 순서로 넘긴다: 학기 → 층
  const recs = useMemo(
    () => [...ranked].sort((a, b) => a.course.term.localeCompare(b.course.term) || LAYERS.indexOf(layerOf(a.course)) - LAYERS.indexOf(layerOf(b.course))),
    [ranked],
  );
  const react = useApp((s) => s.courseReact);
  const taken = useTakenAll();
  const profile = useApp((s) => s.profile);
  const details = useApp((s) => s.ai?.details);
  const persona: Persona = useApp((s) => (s.result?.car === 'G' ? 'grad' : 'industry'));
  const now = profile ? currentTerm(profile) : '3-1';
  const result = useApp((s) => s.result);

  // 첫 안내: 학과 로드맵만 크게(intro) → 색칠한 과목을 누르면 줄어들며 카드가 올라오고(shrink) → 버튼 설명(tips)
  const [phase, setPhase] = useState<'intro' | 'shrink' | 'tips' | ''>(() => (getState().guided.includes('roadmap') ? '' : 'intro'));
  const intro = phase === 'intro';
  const [opening] = useState(intro);
  const [covered, setCovered] = useState(intro);
  /** 로드맵을 크게 볼 때의 세로 배율 */
  const [zoom, setZoom] = useState(1);
  useEffect(() => {
    if (phase !== 'shrink') return;
    const t = window.setTimeout(() => setPhase('tips'), reduceMotion() ? 0 : 900);
    return () => window.clearTimeout(t);
  }, [phase]);

  const [idx, setIdx] = useState(() => Math.min(lastIndex, recs.length - 1));
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const at = Math.min(idx, recs.length - 1);
  const cur = recs[at];

  // ── 로드맵 배치 ──
  const { layers, cells, height } = useMemo(() => {
    const row = ROW * zoom;
    const recIds = new Set(recs.map((r) => r.course.id));
    const tk = new Set(taken);
    const cells: Record<string, Cell> = {};
    let top = HEAD;
    const layers = LAYERS.flatMap((l) => {
      const all = COURSES.filter((c) => l.cats.includes(c.cat) && (recIds.has(c.id) || (l.id !== 'etc' && !c.excludeFromRec)));
      if (!all.length) return [];
      const weight = (c: Course) => (recIds.has(c.id) ? 0 : tk.has(c.id) ? 1 : 2);
      const cols = TERMS.map((t) => all.filter((c) => c.term === t).sort((a, b) => weight(a) - weight(b)));
      const most = Math.max(...cols.map((c) => c.length));
      // 추천 과목은 접혀 있어도 모두 보여야 한다
      const needed = Math.max(
        ...cols.map((c) => {
          const n = c.filter((x) => recIds.has(x.id)).length;
          return c.length > n ? n + 1 : n;
        }),
      );
      const limit = open[l.id] ? most : Math.min(most, Math.max(l.rows, needed));
      const more: { x: number; y: number; n: number }[] = [];
      cols.forEach((list, ci) => {
        const x = LEFT + 4 + ci * (CW + GAP);
        const shown = list.length > limit ? list.slice(0, limit - 1) : list;
        shown.forEach((course, ri) => {
          cells[course.id] = { course, x, y: top + 5 + ri * row };
        });
        if (shown.length < list.length) more.push({ x, y: top + 5 + shown.length * row, n: list.length - shown.length });
      });
      const h = limit * row + 5;
      const out = { ...l, top, h, more };
      top += h + 4;
      return [out];
    });
    return { layers, cells, height: top };
  }, [recs, taken, open, zoom]);
  const width = LEFT + 4 + TERMS.length * (CW + GAP);

  /** 지금 과목과 선수과목 관계인 추천·이수 과목을 잇는 선 */
  const links = useMemo(() => {
    const shown = new Set([...recs.map((r) => r.course.id), ...taken]);
    const pairs = [
      ...(cur.course.pre ?? []).map((p) => [p, cur.course.id]),
      ...recs.filter((r) => r.course.pre?.includes(cur.course.id)).map((r) => [cur.course.id, r.course.id]),
    ].filter(([a, b]) => shown.has(a) && shown.has(b));
    return pairs.flatMap(([a, b]) => {
      const p = cells[a];
      const q = cells[b];
      if (!p || !q || p.x >= q.x) return [];
      return [`M${p.x + CW} ${p.y + CH / 2}H${q.x - GAP / 2}V${q.y + CH / 2}H${q.x}`];
    });
  }, [cells, cur, recs, taken]);

  // ── 카드 넘기기: 손가락은 브라우저 스크롤 스냅, 마우스는 아래에서 직접 처리 ──
  const mapRef = useRef<HTMLDivElement>(null);
  const rowRef = useRef<HTMLDivElement>(null);
  /** 코드로 넘기는 중이면 목적지. 지나가는 카드마다 로드맵이 따라 움직이지 않게 한다 */
  const target = useRef<number | null>(null);
  const clamp = (i: number) => Math.max(0, Math.min(recs.length - 1, i));
  const step = () => {
    const [a, b] = Array.from(rowRef.current!.children) as HTMLElement[];
    return b ? b.offsetLeft - a.offsetLeft : a.offsetWidth;
  };
  const go = (i: number, smooth = true) => {
    const n = clamp(i);
    target.current = n;
    setIdx(n);
    rowRef.current!.scrollTo({ left: n * step(), behavior: smooth && !reduceMotion() ? 'smooth' : 'auto' });
  };
  const onScroll = () => {
    const i = clamp(Math.round(rowRef.current!.scrollLeft / step()));
    if (target.current !== null) {
      if (i !== target.current) return;
      target.current = null;
    }
    setIdx(i);
  };
  useLayoutEffect(() => {
    if (idx > 0) go(idx, false);
    // 처음 한 번만
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const mouse = useRef<{ x: number; left: number; from: number; moved: boolean } | null>(null);
  const rowDown = (e: RPointerEvent) => {
    target.current = null;
    if (e.pointerType === 'mouse' && e.button === 0) mouse.current = { x: e.clientX, left: rowRef.current!.scrollLeft, from: at, moved: false };
  };
  useEffect(() => {
    const move = (e: PointerEvent) => {
      const d = mouse.current;
      const el = rowRef.current;
      if (!d || !el || (!d.moved && Math.abs(e.clientX - d.x) < 6)) return;
      d.moved = true;
      el.classList.add('drag');
      el.scrollLeft = d.left - (e.clientX - d.x);
    };
    const up = (e: PointerEvent) => {
      const d = mouse.current;
      mouse.current = null;
      if (!d?.moved) return;
      const dx = e.clientX - d.x;
      go(Math.abs(dx) > 50 ? d.from - Math.sign(dx) : d.from);
      window.setTimeout(() => rowRef.current?.classList.remove('drag'), 420);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
  });

  // ── 폴더 높이: 손잡이나 폴더 머리를 위아래로 끌기 ──
  const boxRef = useRef<HTMLDivElement>(null);
  const [big, setBig] = useState(false);
  const [drag, setDrag] = useState<number | null>(null);
  const [fit, setFit] = useState<{ small: number; large: number } | null>(null);
  const grab = useRef<{ x: number; y: number; h: number; on: boolean } | null>(null);
  const dragged = useRef(false);
  useLayoutEffect(() => {
    const measure = () => {
      const total = boxRef.current!.parentElement!.clientHeight;
      // 기본 높이: 로드맵 층이 다 보이고 남는 만큼. 작은 폰에서도 글이 읽히게 46%와 262px 는 지킨다
      if (intro) setZoom(Math.max(1, Math.min(1.5, (total - 176) / height)));
      setFit({ small: Math.min(400, Math.max(total * 0.46, 262, total - height - 4)), large: total * 0.78 });
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
    // 층을 펼칠 때 폴더 높이가 흔들리지 않게 처음 로드맵 높이만 쓴다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const dragProps = {
    onPointerDown: (e: RPointerEvent) => {
      dragged.current = false;
      grab.current = { x: e.clientX, y: e.clientY, h: boxRef.current!.offsetHeight, on: false };
    },
  };
  // 빠르게 끌면 손이 머리 밖으로 나가므로 창 전체에서 받는다
  useEffect(() => {
    const move = (e: PointerEvent) => {
      const g = grab.current;
      if (!g || !fit || mouse.current?.moved) return;
      const dy = g.y - e.clientY;
      if (!g.on) {
        if (Math.abs(dy) < 8 || Math.abs(dy) < Math.abs(e.clientX - g.x)) return;
        g.on = true;
        dragged.current = true;
        mouse.current = null;
      }
      setDrag(Math.max(fit.small - 24, Math.min(fit.large + 24, g.h + dy)));
    };
    const end = (e: PointerEvent) => {
      const g = grab.current;
      grab.current = null;
      if (!g?.on) return;
      setDrag(null);
      if (e.type === 'pointerup' && Math.abs(g.y - e.clientY) > 40) setBig(g.y > e.clientY);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
    };
  }, [fit]);

  // ── 카드나 크기가 바뀌면 로드맵도 그 과목을 가운데로 ──
  const first = useRef(true);
  useEffect(() => {
    lastIndex = at;
    const c = cells[cur.course.id];
    const show = () => {
      const m = mapRef.current;
      if (!m || !c) return;
      const nowX = TERMS.indexOf(now as Term) * (CW + GAP);
      const inNow = c.x >= nowX + LEFT && c.x + CW <= nowX + m.clientWidth;
      m.scrollTo({
        // 학기 칸에 맞춰 멈춘다 (앞 칸이 잘려 비치지 않게)
        left: first.current && inNow ? nowX : Math.max(0, c.x - LEFT - 4 - (CW + GAP)),
        top: topFor(m, c),
        behavior: first.current || reduceMotion() ? 'auto' : 'smooth',
      });
      first.current = false;
    };
    if (first.current) return show();
    const t = window.setTimeout(show, 60);
    return () => window.clearTimeout(t);
  }, [at, cells, cur, now]);
  useEffect(() => {
    if (!fit) return;
    const t = window.setTimeout(() => {
      const m = mapRef.current;
      const c = cells[cur.course.id];
      if (m && c) m.scrollTo({ top: topFor(m, c), behavior: reduceMotion() ? 'auto' : 'smooth' });
    }, phase === 'shrink' ? 600 : 300);
    return () => window.clearTimeout(t);
    // 크기가 바뀌었을 때만
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [big, fit, phase === 'shrink']);

  /** 학기별 상세 설명이 오면 그것을, 없으면 1차 추천 이유를 보여 준다 */
  const whyOf = (r: Rec): string[] => {
    for (const d of Object.values(details ?? {})) {
      const x = d?.courses.find((c) => c.id === r.course.id && c.persona === persona) ?? d?.courses.find((c) => c.id === r.course.id);
      if (x) return [x.why_course, x.why_you, x.why_now];
    }
    return [r.why ?? r.course.why];
  };

  /** 첫 안내에서 색칠한 과목을 눌렀을 때 */
  const start = (i: number) => {
    markGuided('roadmap');
    go(i, false);
    setZoom(1);
    setPhase('shrink');
  };

  const recAt = new Map(recs.map((r, i) => [r.course.id, i]));
  const tk = new Set(taken);

  return (
    <div className={`rm rm-p${palette}${phase ? ` ${phase}` : ''}`}>
      <div className="rm-map" ref={mapRef} tabIndex={0} role="region" aria-label="과목 로드맵">
        <div className="rm-canvas" style={{ width: `calc(max(100%, ${LEFT + 4 + 3 * (CW + GAP)}px) + ${(TERMS.length - 3) * (CW + GAP)}px)`, height }}>
          <div className="rm-terms">
            {TERMS.map((t, i) => (
              <span key={t} className={t === now ? 'now' : ''} style={{ left: LEFT + 4 + i * (CW + GAP) }}>
                {t === now ? `${t} 지금` : t}
              </span>
            ))}
          </div>
          {layers.map((l) => (
            <div key={l.id} className={`rm-layer ${l.id}`} style={{ top: l.top, height: l.h }}>
              <div className="rm-index">
                {l.short[0]}
                <br />
                {l.short[1]}
              </div>
            </div>
          ))}
          <svg className="rm-links" width={width} height={height} aria-hidden>
            {links.map((d) => (
              <path key={d} d={d} />
            ))}
          </svg>
          {Object.values(cells).map(({ course: c, x, y }) => {
            const i = recAt.get(c.id);
            const name = tileName(c.name);
            const len = name.length > 11 ? ' xl' : name.length > 9 ? ' l' : '';
            if (i === undefined)
              return (
                <div key={c.id} className={`rm-tile${len}${tk.has(c.id) ? ' taken' : ''}`} style={{ left: x, top: y, height: CH * zoom }}>
                  <span>{tk.has(c.id) ? `${name} ✓` : name}</span>
                </div>
              );
            return (
              <button key={c.id} className={`rm-tile rec ${layerOf(c).id}${len}${i === at && !intro ? ' on' : ''}`} style={{ left: x, top: y, height: CH * zoom }} aria-current={i === at && !intro} onClick={() => (intro ? start(i) : go(i))}>
                <span>{name}</span>
                {intro && !covered && i === at && (
                  <svg className="rm-hand" width="38" height="42" viewBox="0 0 38 42" aria-hidden>
                    <path d="M13 4.5a3.6 3.6 0 0 1 7.2 0v12l9.3 2.2a5 5 0 0 1 3.8 5.6l-1.4 9.2a6 6 0 0 1-5.9 5.1h-7.2a7 7 0 0 1-5.5-2.7L4.6 24.8a3.4 3.4 0 0 1 5-4.6l3.4 3z" fill="#fff" stroke="#1d1f24" strokeWidth="2.2" strokeLinejoin="round" />
                  </svg>
                )}
              </button>
            );
          })}
          {layers.flatMap((l) =>
            l.more.map((m) => (
              <button key={`${l.id}${m.x}`} className="rm-more" aria-label={`${m.n}과목 더 보기`} style={{ left: m.x, top: m.y }} onClick={() => setOpen((o) => ({ ...o, [l.id]: true }))}>
                <i />
                <i />
                <i />
              </button>
            )),
          )}
        </div>
      </div>

      <div className={`rm-box${drag !== null ? ' drag' : ''}`} ref={boxRef} style={{ height: intro ? 0 : drag ?? (fit ? (big ? fit.large : fit.small) : '46%') }}>
        <button className="rm-grip" {...dragProps} onClick={() => !dragged.current && setBig((b) => !b)} aria-label={big ? '설명 작게 보기' : '설명 크게 보기'} aria-expanded={big}>
          <i />
        </button>
        <div
          className="rm-row"
          ref={rowRef}
          onScroll={onScroll}
          onPointerDown={rowDown}
          tabIndex={0}
          role="group"
          aria-label="추천 과목 카드, 좌우로 넘기기"
          onKeyDown={(e) => {
            if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
            e.preventDefault();
            go(at + (e.key === 'ArrowRight' ? 1 : -1));
          }}
        >
          {recs.map((r, i) => {
            const l = layerOf(r.course);
            const why = whyOf(r);
            return (
              <article className={`rm-folder ${l.id}`} key={r.course.id} aria-label={r.course.name}>
                <div className="rm-back">{l.name || r.course.cat}</div>
                <div className="rm-front">
                  <svg width="218" height="29" viewBox="0 0 218 29" aria-hidden>
                    <path d="M0 29V18C0 8 8 0 18 0H166C190 0 194 28 218 28V29Z" fill="#fff" />
                  </svg>
                  <div className="rm-paper" />
                </div>
                <div className="rm-in">
                  <div className="rm-top" {...dragProps}>
                    <span className="rm-no">{termLabel(r.course.term)}</span>
                    <button
                      className="rm-name"
                      tabIndex={i === at ? 0 : -1}
                      onClick={(e) => {
                        if (dragged.current || rowRef.current?.classList.contains('drag')) return;
                        openCourse(nav, e.currentTarget.closest('article'), r.course.id, { why: why.join(' ') });
                      }}
                    >
                      <b>{r.course.name}</b>
                    </button>
                  </div>
                  <button
                    className={`rm-like${react[r.course.id] === 'like' ? ' on' : ''}`}
                    tabIndex={i === at ? 0 : -1}
                    aria-pressed={react[r.course.id] === 'like'}
                    aria-label={`${r.course.name} 좋아요`}
                    onClick={() => !rowRef.current?.classList.contains('drag') && toggleReact(r.course.id, 'like')}
                  >
                    <Heart on={react[r.course.id] === 'like'} size={20} />
                  </button>
                  <div className="rm-talk">
                    <div className="rm-say">
                      {why.map((p, k) => (
                        <p key={k}>{p}</p>
                      ))}
                    </div>
                    <button className="rm-more-btn" tabIndex={i === at ? 0 : -1} onClick={(e) => !rowRef.current?.classList.contains('drag') && openCourse(nav, e.currentTarget.closest('article'), r.course.id, { why: why.join(' ') })}>
                      {SYLLABI[r.course.id] ? '강의계획서 보기' : '자세히 보기'}
                      <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden>
                        <path d="m5 2.5 4.5 4.5L5 11.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    </button>
                    <img className="rm-senior" src={SENIORS[persona].lean} alt={SENIORS[persona].name} draggable={false} />
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </div>

      {(intro || phase === 'shrink') && (
        <>
          <div className="rm-mask" />
          {!covered && (
            <div className="rm-hello">
              <div role="status">
                <b>
                  <i>색칠된 과목</i>이<br />제가 추천하는 과목이에요
                </b>
                <p>하나 눌러서 추천한 이유를 보세요</p>
              </div>
              <img src={SENIORS[persona].lean} alt="" />
            </div>
          )}
        </>
      )}
      {opening && result && (
        <Opener icons="course" name={FIELDS[result.field].name} rest={' 분야에 맞는\n과목을 골랐어요'} onOut={() => setCovered(false)} />
      )}
      {phase === 'tips' && <ButtonTips card={() => rowRef.current?.children[at] as HTMLElement | undefined} onClose={() => setPhase('')} />}
    </div>
  );
}
