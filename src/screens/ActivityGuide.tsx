import { useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Heart } from '../abtest/Variants';
import { openDetail, reduceMotion } from '../abtest/variant';
import { Opener } from '../components/Opener';
import { Cta, Icon, Sheet, Steps, TopBar } from '../components/ui';
import { ACT_CATS, ACT_TAGS, ACTIVITIES, ACTIVITY_BY_ID, actDue, actTags, finishedReqs, type ActCat, type Activity, type ActTag } from '../data/catalog';
import { TYPES } from '../data/profiles';
import { today } from '../lib/term';
import { recommendActivities } from '../logic/plan';
import { getState, markGuided, reactAct, setState, useApp, useTakenAll } from '../state/store';

const Cross = () => (
  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden>
    <path d="m6.5 6.5 11 11m0-11-11 11" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
  </svg>
);
const Undo = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden>
    <path d="M8 5 4 9l4 4M4.5 9H14a5.5 5.5 0 0 1 0 11H9" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);
const Sliders = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
    <path d="M4 7h8m6 0h2M4 17h2m6 0h8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    <circle cx="15" cy="7" r="2.6" stroke="currentColor" strokeWidth="2" />
    <circle cx="9" cy="17" r="2.6" stroke="currentColor" strokeWidth="2" />
  </svg>
);

const SORTS = ['추천순', '졸업 요건 먼저', '마감 임박순', '가나다순'] as const;
type Sort = (typeof SORTS)[number];
/** 정렬. 같은 자리끼리는 추천 순서를 지킨다 */
const sorted = (list: Activity[], by: Sort) => {
  if (by === '가나다순') return [...list].sort((a, b) => a.name.localeCompare(b.name, 'ko'));
  if (by === '졸업 요건 먼저') return [...list].sort((a, b) => Number(b.tags.includes('졸업 요건')) - Number(a.tags.includes('졸업 요건')));
  if (by === '마감 임박순') return [...list].sort((a, b) => (a.deadline ?? '9').localeCompare(b.deadline ?? '9'));
  return list;
};
/** 마감일이 하나도 없으면 마감 임박순은 보여 주지 않는다 */
const SORT_LIST = SORTS.filter((s) => s !== '마감 임박순' || ACTIVITIES.some((a) => a.deadline));

/** 상세 화면에 다녀와도 고르던 조건과 되돌리기가 남게 */
const keep: { cat: ActCat | null; tags: ActTag[]; sort: Sort; history: string[]; y: number } = { cat: null, tags: [], sort: '추천순', history: [], y: 0 };
/** 첫 안내에서 카드가 날아오는 자리 (가로, 세로, 기울기). 맨 위 카드부터 */
const FROM = [
  ['-70%', '-70%', '-26deg'],
  ['75%', '-55%', '22deg'],
  ['-80%', '45%', '18deg'],
  ['78%', '60%', '-20deg'],
  ['10%', '-95%', '12deg'],
  ['-10%', '95%', '-14deg'],
];
/** 이만큼(px) 끌면 카드가 넘어간다 */
const THROW = 84;

/** 13 [3/3] 비교과 — 추천 카드 5장을 왼쪽(좋아요)·오른쪽(별로)으로 넘기고, 아래 목록에서 전체를 한눈에 본다 */
export default function ActivityGuide() {
  const nav = useNavigate();
  const r = useApp((s) => s.result)!;
  const taken = useTakenAll();
  const done = useApp((s) => s.doneActs);
  const liked = useApp((s) => s.likedActs);
  const passed = useApp((s) => s.passedActs);
  const [cat, setCat] = useState(keep.cat);
  const [tags, setTags] = useState(keep.tags);
  const [sort, setSort] = useState(keep.sort);
  const [history, setHistory] = useState(keep.history);
  const [sheet, setSheet] = useState<'tags' | 'sort' | 'liked' | null>(null);
  Object.assign(keep, { cat, tags, sort, history });
  const screen = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => void screen.current?.scrollTo(0, keep.y), []);

  // 유형 추천을 앞에, 아직 안 한 졸업 요건을 그다음에, 나머지는 뒤에. 해 본 활동은 끝낸 졸업 요건만 뺀다. 다른 분야 활동은 빼지 않고 맨 뒤로
  const { all, recs } = useMemo(() => {
    const skip = finishedReqs(taken, done);
    const recs = recommendActivities(r, skip, 5);
    const ids = new Set(recs.map((a) => a.id));
    const rank = (a: Activity) => (ids.has(a.id) ? -10 + recs.indexOf(a) : a.tags.includes('졸업 요건') ? (a.jg === r.car || a.ms === r.app ? 0 : 1) : a.field && a.field !== r.field ? 3 : 2);
    return { all: ACTIVITIES.filter((a) => !skip.includes(a.id)).sort((a, b) => rank(a) - rank(b)), recs };
  }, [r, done, taken]);

  const inCat = all.filter((a) => !cat || a.cat === cat);
  const match = (a: Activity, ts: ActTag[]) => ts.every((t) => actTags(a, today()).includes(t));
  const list = sorted(inCat.filter((a) => match(a, tags)), sort);
  const deck = recs.filter((a) => !liked.includes(a.id) && !passed.includes(a.id));
  const passedRecs = recs.filter((a) => passed.includes(a.id));
  const top = deck[0];

  // ── 카드 넘기기 ──
  const card = useRef<HTMLElement>(null);
  const drag = useRef<{ x: number; y: number; dx: number; moved: boolean } | null>(null);
  const busy = useRef(false);
  const [dx, setDx] = useState(0);
  const [out, setOut] = useState<'like' | 'pass' | null>(null);

  // ── 첫 안내: 표지(title) → 카드가 모여 쌓임(gather) → 양옆으로 한 번씩 움직여 넘기는 법을 보여 줌(hint). 누르면 건너뛴다 ──
  const [phase, setPhase] = useState<'title' | 'gather' | 'hint' | ''>(() => (getState().guided.includes('deck') ? '' : 'title'));
  const [first] = useState(phase === 'title');
  const skipped = useRef(false);
  useEffect(() => {
    if (phase === 'title') return;
    if (!phase) return markGuided('deck');
    if (reduceMotion()) return setPhase('');
    const steps: [number, () => void][] =
      phase === 'gather'
        ? [[1250, () => setPhase('hint')]]
        : [
            [100, () => setDx(-72)],
            [950, () => setDx(72)],
            [1800, () => setDx(0)],
            [2300, () => setPhase('')],
          ];
    const ts = steps.map(([ms, f]) => window.setTimeout(f, ms));
    return () => ts.forEach(window.clearTimeout);
  }, [phase]);
  const skip = () => {
    skipped.current = !!phase;
    if (!phase || phase === 'title') return;
    setDx(0);
    setPhase('');
  };
  const send = (to: 'like' | 'pass') => {
    if (!top || busy.current) return;
    busy.current = true;
    setOut(to);
    window.setTimeout(
      () => {
        reactAct(top.id, to);
        setHistory((h) => [...h, top.id]);
        setOut(null);
        setDx(0);
        busy.current = false;
      },
      reduceMotion() ? 0 : 240,
    );
  };
  const undo = () => {
    const last = history[history.length - 1];
    if (!last || busy.current) return;
    reactAct(last, null);
    setHistory((h) => h.slice(0, -1));
  };
  const down = (e: RPointerEvent<HTMLElement>) => {
    if (busy.current || (e.pointerType === 'mouse' && e.button !== 0)) return;
    drag.current = { x: e.clientX, y: e.clientY, dx: 0, moved: false };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const move = (e: RPointerEvent) => {
    const d = drag.current;
    if (!d) return;
    d.dx = e.clientX - d.x;
    if (Math.hypot(d.dx, e.clientY - d.y) > 6) d.moved = true;
    if (d.moved) setDx(d.dx);
  };
  const open = () => top && openDetail(nav, card.current?.querySelector<HTMLElement>('.ac-th') ?? null, `/activity/${top.id}`);
  const up = () => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    if (!d.moved) return skipped.current ? undefined : open();
    if (Math.abs(d.dx) > THROW) return send(d.dx < 0 ? 'like' : 'pass');
    setDx(0);
  };

  const lean = out ? (out === 'like' ? -1 : 1) : Math.max(-1, Math.min(1, dx / THROW));
  const style = out
    ? { transform: `translateX(${out === 'like' ? -125 : 125}%) rotate(${out === 'like' ? -14 : 14}deg)`, transition: 'transform .24s ease-in' }
    : { transform: `translateX(${dx}px) rotate(${dx / 22}deg)`, transition: drag.current?.moved ? 'none' : phase === 'hint' ? 'transform .6s cubic-bezier(.45, .05, .3, 1)' : undefined };

  const tagList = (['모집 중', ...ACT_TAGS] as ActTag[]).filter((t) => tags.includes(t) || inCat.some((a) => match(a, [...tags, t])));

  return (
    <div ref={screen} className={`ac-screen${phase ? ` ${phase}` : ''}`} onPointerDownCapture={skip} onScroll={(e) => (keep.y = e.currentTarget.scrollTop)}>
      <TopBar title="비교과 추천" />
      <Steps step={2} value={0.9} />
      <div className="ac-head">
        <h1 className="h1">
          <em style={{ color: TYPES[r.type].accent }}>{TYPES[r.type].name}</em> 유형에 맞는 활동을 모았어요
        </h1>
        <p className="tk-sub">좋아요를 누른 활동은 학기 플랜에 먼저 넣어요.</p>
      </div>
      {top ? (
        <div className="ac-deck">
          {deck
            .slice(0, phase === 'title' || phase === 'gather' ? FROM.length : 3)
            .map((a, i) => {
              const c = ACT_CATS.find((x) => x.id === a.cat)!;
              const first = i === 0;
              return (
                <article
                  key={a.id}
                  ref={first ? card : undefined}
                  className={`ac p${Math.min(i, 2)}`}
                  style={{ ...(first ? style : { '--up': Math.abs(lean) }), ...(phase ? { '--fx': FROM[i][0], '--fy': FROM[i][1], '--fr': FROM[i][2], '--n': FROM.length - 1 - i } : {}) } as React.CSSProperties}
                  {...(first
                    ? {
                        role: 'button',
                        tabIndex: 0,
                        'aria-label': `${a.name} 자세히 보기`,
                        onPointerDown: down,
                        onPointerMove: move,
                        onPointerUp: up,
                        onPointerCancel: () => {
                          drag.current = null;
                          setDx(0);
                        },
                        onKeyDown: (e: React.KeyboardEvent) => {
                          if (e.key === 'Enter') open();
                          if (e.key === 'ArrowLeft') send('like');
                          if (e.key === 'ArrowRight') send('pass');
                        },
                      }
                    : { 'aria-hidden': true })}
                >
                  <div className="ac-body">
                    <p className="ac-cat">
                      {c.name}
                    </p>
                    <h2>{a.name}</h2>
                    <p className="ac-why">{a.why}</p>
                    <p className="ac-when">{actDue(a)}</p>
                  </div>
                  <img className="ac-th" src={`img/act/${a.cat}.webp`} alt="" draggable={false} />
                  {first && (
                    <>
                      <b className="ac-mark like" style={{ opacity: Math.max(0, -lean) }}>
                        좋아요
                      </b>
                      <b className="ac-mark pass" style={{ opacity: Math.max(0, lean) }}>
                        별로
                      </b>
                    </>
                  )}
                </article>
              );
            })
            .reverse()}
        </div>
      ) : (
        <div className="ac-end">
          <img src="img/story/climb.webp" alt="" />
          <h2>추천 카드를 다 봤어요</h2>
          {passedRecs.length > 0 && (
            <button onClick={() => setState((s) => ({ passedActs: s.passedActs.filter((id) => !passedRecs.some((a) => a.id === id)) }))}>별로였던 {passedRecs.length}개 다시 보기</button>
          )}
        </div>
      )}

      <div className="ac-act">
        {top && (
          <button className="like" onClick={() => send('like')}>
            <i>
              <Heart on size={26} />
            </i>
            <span>
              <span aria-hidden>← </span>좋아요
            </span>
          </button>
        )}
        <button className="undo" disabled={!history.length} onClick={undo}>
          <i>
            <Undo />
          </i>
          되돌리기
        </button>
        {top && (
          <button className="pass" onClick={() => send('pass')}>
            <i>
              <Cross />
            </i>
            <span>
              별로<span aria-hidden> →</span>
            </span>
          </button>
        )}
      </div>

      <section className="ac-all" aria-label="전체 활동">
        <h2 className="h2">
          {cat ? ACT_CATS.find((c) => c.id === cat)!.name : '전체 활동'} <span>{list.length}</span>
        </h2>
        <div className="tk-tabs ac-cats">
          <button className={`ac-filter${tags.length ? ' on' : ''}`} aria-label={`조건 고르기${tags.length ? `, ${tags.length}개 고름` : ''}`} onClick={() => setSheet('tags')}>
            <Sliders />
            {tags.length > 0 && <b>{tags.length}</b>}
          </button>
          <button className="ac-sort" aria-haspopup="dialog" onClick={() => setSheet('sort')}>
            {sort}
            <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden>
              <path d="m2.5 4.5 3.5 3.5 3.5-3.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
          {[{ id: null, name: '전체' }, ...ACT_CATS].map((c) => (
            <button
              key={c.name}
              aria-pressed={cat === c.id}
              className={cat === c.id ? 'on' : ''}
              onClick={() => {
                setCat(c.id);
                setTags([]);
              }}
            >
              {c.name}
            </button>
          ))}
        </div>
        <ul>
          {list.map((a) => {
            const on = liked.includes(a.id);
            return (
              <li key={a.id}>
                <button className="ac-row" onClick={(e) => openDetail(nav, e.currentTarget.querySelector('img'), `/activity/${a.id}`)}>
                  <img src={`img/act/${a.cat}.webp`} alt="" loading="lazy" />
                  <span>
                    <b>{a.name}</b>
                    <small>
                      {recs.includes(a) && <em>추천</em>}
                      {ACT_CATS.find((c) => c.id === a.cat)!.name} · {actDue(a)}
                    </small>
                  </span>
                </button>
                <button className={`ac-heart${on ? ' on' : ''}`} aria-pressed={on} aria-label={`${a.name} 좋아요`} onClick={() => reactAct(a.id, on ? null : 'like')}>
                  <Heart on={on} size={20} />
                </button>
              </li>
            );
          })}
        </ul>
        {!list.length && <p className="ac-none">이 조건에 맞는 활동이 없어요</p>}
      </section>

      <Cta>
        <div className="ac-cta">
          {liked.length > 0 && (
            <button className="ac-liked" aria-label={`좋아요한 활동 ${liked.length}개 보기`} onClick={() => setSheet('liked')}>
              <Heart on size={18} />
              {liked.length}
            </button>
          )}
          <button className="btn btn-primary" onClick={() => nav('/seniors/loading')}>
            다음: 학기 계획 보기
          </button>
        </div>
      </Cta>

      {first && <Opener icons="act" name={TYPES[r.type].name} color={TYPES[r.type].accent} rest={' 유형에 맞는\n비교과 활동들을 모았어요'} onOut={() => setPhase('gather')} />}
      {sheet === 'tags' && (
        <Sheet onClose={() => setSheet(null)}>
          <h2 className="h2">조건으로 좁히기</h2>
          <p className="tk-sub">여러 개 고르면 모두 맞는 활동만 남아요.</p>
          <div className="ac-tags" role="group" aria-label="조건">
            {tagList.map((t) => (
              <button key={t} aria-pressed={tags.includes(t)} className={tags.includes(t) ? 'on' : ''} onClick={() => setTags((p) => (p.includes(t) ? p.filter((x) => x !== t) : [...p, t]))}>
                {t}
              </button>
            ))}
          </div>
          <button className="btn btn-primary" onClick={() => setSheet(null)}>
            활동 {list.length}개 보기
          </button>
        </Sheet>
      )}
      {sheet === 'sort' && (
        <Sheet onClose={() => setSheet(null)}>
          <h2 className="h2">정렬</h2>
          <div className="ac-sorts" role="radiogroup" aria-label="정렬">
            {SORT_LIST.map((s) => (
              <button
                key={s}
                role="radio"
                aria-checked={sort === s}
                onClick={() => {
                  setSort(s);
                  setSheet(null);
                }}
              >
                {s}
                {sort === s && Icon.check('var(--key)', 18)}
              </button>
            ))}
          </div>
        </Sheet>
      )}
      {sheet === 'liked' && (
        <Sheet onClose={() => setSheet(null)}>
          <h2 className="h2">좋아요한 활동</h2>
          <ul className="ac-likes">
            {liked.map((id) => (
              <li key={id}>
                <button onClick={() => nav(`/activity/${id}`)}>{ACTIVITY_BY_ID[id]?.name}</button>
                <button onClick={() => reactAct(id, null)}>빼기</button>
              </li>
            ))}
          </ul>
          {!liked.length && <p className="tk-sub">아직 없어요.</p>}
          <button className="btn btn-primary" onClick={() => setSheet(null)}>
            확인
          </button>
        </Sheet>
      )}
    </div>
  );
}
