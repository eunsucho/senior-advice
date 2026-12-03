import { useEffect, useRef } from 'react';
import { COURSE_BY_ID } from '../data/catalog';
import type { SeniorPlan } from '../logic/plan';
import { reduceMotion } from '../abtest/variant';

const CW = 104;
const GAP = 10;
const PAD = 24;
const CH = 26;
const ROW = 31;
const HEAD = 32;

/** 학기를 옆으로 늘어놓은 한눈 보기. 색은 지금 보는 학기에만 쓴다. 그 학기의 교과는 파란 테두리, 비교과는 흰 칸으로 아래 카드와 맞춘다. 학기를 누르면 아래 카드가 그 학기로 바뀐다 */
export function PlanMap({ plan, page, onPage }: { plan: SeniorPlan; page: number; onPage: (i: number) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const rows = Math.max(...plan.semesters.map((s) => s.items.length));
  const width = PAD * 2 + plan.semesters.length * CW + (plan.semesters.length - 1) * GAP;
  const height = HEAD + rows * ROW;
  const at: Record<string, { x: number; y: number }> = {};
  plan.semesters.forEach((s, i) => s.items.forEach((it, k) => (at[it.key] = { x: PAD + i * (CW + GAP), y: HEAD + k * ROW })));

  // 지금 학기 과목과 앞뒤로 이어지는 과목을 선으로 잇는다
  const all = plan.semesters.flatMap((s, i) => s.items.filter((x) => x.kind === 'course').map((it) => ({ it, i })));
  const links = all.flatMap((a) =>
    all
      .filter((b) => b.i > a.i && (a.i === page || b.i === page) && COURSE_BY_ID[b.it.id]?.pre?.includes(a.it.id))
      .map((b) => {
        const p = at[a.it.key];
        const q = at[b.it.key];
        return `M${p.x + CW} ${p.y + CH / 2}H${q.x - GAP / 2}V${q.y + CH / 2}H${q.x}`;
      }),
  );

  useEffect(() => {
    const el = ref.current;
    if (el) el.scrollTo({ left: PAD + page * (CW + GAP) + CW / 2 - el.clientWidth * 0.36, behavior: reduceMotion() ? 'auto' : 'smooth' });
  }, [page]);

  return (
    <div className="pm" ref={ref}>
      <div style={{ position: 'relative', width, height }}>
        <i className="pm-now" style={{ width: CW + 8, transform: `translateX(${PAD - 4 + page * (CW + GAP)}px)` }} />
        <svg width={width} height={height} aria-hidden>
          {links.map((d) => (
            <path key={d} d={d} />
          ))}
        </svg>
        {plan.semesters.map((s, i) => (
          <button key={s.term} className={`pm-term${i === page ? ' on' : ''}`} style={{ left: PAD + i * (CW + GAP), width: CW, height }} aria-pressed={i === page} aria-label={s.label} onClick={() => onPage(i)}>
            {s.term}
          </button>
        ))}
        {plan.semesters.flatMap((s, i) =>
          s.items.map((it) => (
            <span key={it.key} className={`pm-box ${it.kind}${i === page ? ' on' : ''}`} style={{ left: at[it.key].x, top: at[it.key].y, width: CW, height: CH }}>
              <em>{it.name}</em>
            </span>
          )),
        )}
      </div>
    </div>
  );
}
