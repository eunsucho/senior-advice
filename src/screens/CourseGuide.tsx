import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { BasketTray, BasketView, DeckView, ListView, PickView, type Rec } from '../abtest/Variants';
import { RoadmapView } from '../abtest/RoadmapView';
import { COLORS, readColor, readVariant, saveColor, saveVariant, VARIANTS, type Variant } from '../abtest/variant';
import '../abtest/abtest.css';
import '../abtest/roadmap.css';
import { courseSteps } from '../components/LoadScenes';
import { SceneLoop } from '../components/SceneLoop';
import { Cta, Icon, Sheet, Steps, TopBar } from '../components/ui';
import { CATEGORY_ORDER, COURSE_BY_ID, type Course } from '../data/catalog';
import { FIELDS } from '../data/profiles';
import { AI_ENABLED, hasAiPlan, runAiPlan } from '../lib/aiPlan';
import { aiCourseRecs } from '../logic/aiPlan';
import { gradStatus, recommendCourses } from '../logic/plan';
import { displayName, getState, useApp, useTakenAll } from '../state/store';



interface Seg {
  on: boolean;
  tone: 'base' | 'pick' | 'adv';
}

/** 칸 나눈 도넛: 채운 칸 = 들은 과목. 기초필수와 선택 칸을 다른 색으로 */
function Ring({ segs, label }: { segs: Seg[]; label: string }) {
  const done = segs.filter((s) => s.on).length;
  const full = done === segs.length;
  const r = 38;
  const c = 2 * Math.PI * r;
  const gap = segs.length > 1 ? 5 : 0;
  const len = c / segs.length - gap;
  return (
    <div className="ring">
      <svg width="104" height="104" viewBox="0 0 104 104" aria-hidden>
        <g transform="rotate(-90 52 52)">
          {segs.map((s, i) => (
            <circle
              key={i}
              cx="52"
              cy="52"
              r={r}
              fill="none"
              strokeWidth="12"
              strokeLinecap="butt"
              className={`seg ${s.on ? `on ${s.tone}` : 'off'}`}
              strokeDasharray={`${len} ${c - len}`}
              strokeDashoffset={-(i * (c / segs.length)) - gap / 2}
              style={{ animationDelay: `${i * 70}ms` }}
            />
          ))}
        </g>
      </svg>
      <div className="ring-c">
        {full ? (
          <span className="ring-ok">{Icon.check('#fff', 18)}</span>
        ) : (
          <b>
            {done}
            <small>/{segs.length}</small>
          </b>
        )}
      </div>
      <div className="ring-l">{label}</div>
    </div>
  );
}

/** 들어올 때 보여 주는 준비 장면은 검사 결과마다 한 번만 */
let seenFor = '';
/** 로딩을 건너뛰고 로드맵부터 보기 (review.tsx) */
export const skipCourseLoading = () => {
  seenFor = getState().result?.code ?? '';
};

/** 12 [2/3] 교과 가이드 — 추천 순위 · 과목명 · 분류 · 한 줄 이유 */
export default function CourseGuide() {
  const nav = useNavigate();
  const r = useApp((s) => s.result)!;
  const taken = useTakenAll();
  const profile = useApp((s) => s.profile) ?? { entryYear: 24, grade: 3, semester: 1 as const };
  const [open, setOpen] = useState(false);
  const name = useApp((s) => displayName(s.user));
  // A/B 버전: ?v=a~d 또는 제목 길게 누르기
  const { search } = useLocation();
  const [variant, setVariant] = useState<Variant>(() => readVariant(search));
  const [color, setColor] = useState(() => readColor(search));
  const [picker, setPicker] = useState(false);
  useEffect(() => {
    if (new URLSearchParams(search).get('v')) setVariant(readVariant(search));
  }, [search]);
  const press = useRef<number>();
  const pressOn = () => {
    press.current = window.setTimeout(() => setPicker(true), 600);
  };
  const pressOff = () => window.clearTimeout(press.current);
  // 라이브 모드: AI 1차 선택 결과를 그대로 보여 준다 (결과 화면에서 미리 시작해 둔 실행을 이어받는다)
  const ai = useApp((s) => s.ai);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (AI_ENABLED && !hasAiPlan()) runAiPlan({ fresh: retry > 0 }).catch(() => undefined);
  }, [retry]);
  // 기다리는 시간 표시 (무한 로딩처럼 보이지 않게)
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!AI_ENABLED || ai?.select) return;
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [ai?.select]);
  const waitSec = ai?.stageAt ? Math.max(0, Math.round((now - ai.stageAt) / 1000)) : 0;
  const ruleRecs = useMemo(() => (AI_ENABLED ? [] : recommendCourses(r, taken, profile)), [r, taken, profile]);
  const aiRecs = useMemo(() => (ai?.select ? aiCourseRecs(ai.select, taken) : null), [ai?.select, taken]);
  const recs: Rec[] = aiRecs ?? ruleRecs;
  const aiWaiting = AI_ENABLED && !aiRecs;
  const aiError = aiWaiting && ai?.error ? ai.error.message : null;
  // 추천은 결과 화면에서 미리 부르기 시작한다. 여기서는 준비 장면을 한 바퀴 보여 주고, 아직이면 되풀이한다
  const [lap, setLap] = useState(seenFor === r.code);
  const loading = !aiError && (aiWaiting || !lap);
  const g = gradStatus(taken, profile.entryYear);

  const coreSegs: Seg[] = [
    ...Array.from({ length: g.basics.total }, (_, i) => ({ on: i < g.basics.done, tone: 'base' as const })),
    ...Array.from({ length: g.core.total }, (_, i) => ({ on: i < g.core.done, tone: 'pick' as const })),
  ];
  const tenKSegs: Seg[] = Array.from({ length: g.tenK.total }, (_, i) => ({ on: i < g.tenK.done, tone: 'pick' as const }));
  const advSegs: Seg[] = Array.from({ length: g.adv.total }, (_, i) => ({ on: i < g.adv.done, tone: 'adv' as const }));

  const takenByCat = CATEGORY_ORDER.map((cat) => ({ cat, list: taken.map((id) => COURSE_BY_ID[id]).filter((c): c is Course => !!c && c.cat === cat) })).filter((x) => x.list.length);

  const again = (
    <button className="btn btn-primary" onClick={() => setRetry((n) => n + 1)}>
      처음부터 다시
    </button>
  );
  if (loading)
    return (
      <div className="ld-wrap">
        <SceneLoop
          steps={courseSteps()}
          title="내 로드맵을 준비하고 있어요"
          note={aiWaiting && waitSec >= 20 ? '1분쯤 걸려요' : undefined}
          onLap={() => {
            seenFor = r.code;
            setLap(true);
          }}
        />
        {aiWaiting && waitSec >= 90 && <div className="ld-again">{again}</div>}
      </div>
    );
  if (aiError)
    return (
      <div className="ld">
        <h1 className="ld-title">과목을 고르지 못했어요</h1>
        <p className="ld-note">{aiError}</p>
        <div className="ld-again">{again}</div>
      </div>
    );
  const pickerSheet = picker && (
        <Sheet onClose={() => setPicker(false)}>
          <p className="ab-picker-t">보기 버전 (진행자용)</p>
          <div className="ab-picker">
            {VARIANTS.map((v) => (
              <button
                key={v.id}
                className={variant === v.id ? 'on' : ''}
                onClick={() => {
                  saveVariant(v.id);
                  setVariant(v.id);
                  setPicker(false);
                  nav(`/guide/courses?v=${v.id}`, { replace: true });
                }}
              >
                <b>{v.name}</b>
                <span>{v.desc}</span>
              </button>
            ))}
          </div>
          {variant === 'e' && (
            <div className="rm-colors">
              {COLORS.map((c) => (
                <button
                  key={c}
                  className={`rm-p${c}${c === color ? ' on' : ''}`}
                  aria-label={`색 ${c}`}
                  aria-pressed={c === color}
                  onClick={() => {
                    saveColor(c);
                    setColor(c);
                  }}
                />
              ))}
            </div>
          )}
        </Sheet>
      );

  if (variant === 'e')
    return (
      <div className="rm-screen">
        <TopBar
          title={
          <span className="ab-title-press" onPointerDown={pressOn} onPointerUp={pressOff} onPointerLeave={pressOff} onContextMenu={(e) => e.preventDefault()}>
            내 로드맵
          </span>
          }
        />
        <Steps step={2} value={0.6} />
        <RoadmapView recs={recs} palette={color} />
        <div className="rm-next">
          <button className="btn btn-primary" onClick={() => nav('/guide/activities')}>
            다음: 비교과 고르기
          </button>
        </div>
        {pickerSheet}
      </div>
    );

  return (
    <div className="screen flush ab-white">
      <TopBar
        title={
          <span className="ab-title-press" onPointerDown={pressOn} onPointerUp={pressOff} onPointerLeave={pressOff} onContextMenu={(e) => e.preventDefault()}>
            교과목 가이드
          </span>
        }
      />
      <Steps step={2} value={0.6} />
      <div className="screen" style={{ gap: 14 }}>
        <div className="ab-h" style={{ marginTop: 10 }}>
          {/* 교과는 Layer 2(분야·직무)로 고르므로 관심 분야로 부른다 */}
          <h1 className="h1">{`${FIELDS[r.field].name}에 관심 있는\n${name}님께 이 과목을 추천해요`}</h1>
        </div>

        <section className="card card-pad">
          <h2 className="h3" style={{ fontSize: 16, display: 'flex', alignItems: 'baseline', gap: 8 }}>
            졸업요건 충족현황
            <span className="sub" style={{ fontWeight: 500 }}>{profile.entryYear}학번 기준</span>
          </h2>
          <div className="rings">
            <Ring segs={coreSegs} label="전공코어" />
            <Ring segs={advSegs} label="전공심화" />
            {g.tenK.total > 0 && <Ring segs={tenKSegs} label="1만라인" />}
          </div>
          <div className="legend">
            {g.basics.total > 0 && <span><i className="base" />전공코어 기초필수</span>}
            <span><i className="pick" />{g.basics.total > 0 ? '전공코어 선택과목' : '전공코어'}</span>
            <span><i className="adv" />전공심화</span>
          </div>
        </section>

        <button className="card card-pad taken-toggle" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
          <span style={{ flex: 1, fontSize: 15, fontWeight: 700 }}>지금까지 들은 과목 <span className="sub" style={{ fontSize: 14, fontWeight: 500 }}>{taken.filter((id) => COURSE_BY_ID[id]).length}</span></span>
          <span style={{ transform: open ? 'rotate(180deg)' : undefined, transition: 'transform .25s', color: 'var(--sub)' }}>{Icon.down}</span>
        </button>
        {open && (
          <div className="taken-groups">
            {takenByCat.length === 0 && <p className="sub" style={{ padding: '0 4px' }}>아직 들은 전공과목이 없어요.</p>}
            {takenByCat.map(({ cat, list }) => (
              <section key={cat}>
                <div className="tg-label">{cat}</div>
                <div className="tg-grid">
                  {list.map((c, i) => (
                    <div className="tg-card" key={c.id} style={{ animationDelay: `${i * 40}ms` }}>
                      <b>{c.name}</b>
                      {c.tenK && <small>1만라인</small>}
                    </div>
                  ))}
                </div>
              </section>
            ))}
          </div>
        )}

        <section className={`ab-recs v-${variant}`}>
          {variant === 'a' && <ListView recs={recs} />}
          {variant === 'b' && <DeckView recs={recs} />}
          {variant === 'c' && <PickView recs={recs} />}
          {variant === 'd' && <BasketView recs={recs} />}
        </section>
      </div>
      <Cta>
        {variant === 'd' && <BasketTray recs={recs} taken={taken} entryYear={profile.entryYear} />}
        <button className="btn btn-primary" onClick={() => nav('/guide/activities')}>
          다음: 비교과 고르기
        </button>
      </Cta>
      {pickerSheet}
    </div>
  );
}
