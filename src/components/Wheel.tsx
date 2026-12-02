import { useEffect, useRef, useState } from 'react';

const ROW = 44;
const VISIBLE = 5;

/** iOS식 돌려서 고르는 휠. 스크롤이 멈춘 자리의 값이 골라진다 */
export function Wheel<T extends string | number>({ options, value, onChange, label }: { options: { value: T; label: string }[]; value: T; onChange: (v: T) => void; label: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState(() => Math.max(0, options.findIndex((o) => o.value === value)) * ROW);
  const timer = useRef<number>();
  const top = useRef(pos);
  /** 눌러서 고른 줄. 거기까지 굴러가는 동안에만 있다 */
  const goal = useRef<number | null>(null);
  const commit = (i: number) => {
    const o = options[Math.max(0, Math.min(options.length - 1, i))];
    if (o.value !== value) {
      onChange(o.value);
      navigator.vibrate?.(8);
    }
  };
  const latest = useRef(commit);
  latest.current = commit;

  // 처음 열 때 지금 값 자리로
  useEffect(() => {
    const el = ref.current;
    if (el) el.scrollTop = Math.max(0, options.findIndex((o) => o.value === value)) * ROW;
    // 멈추기 전에 확인을 눌러 닫혀도 고른 값을 남긴다. 닫힌 뒤에는 스크롤 위치가 0으로 읽혀서 맨 위 값이 되므로 미리 적어 둔 위치를 쓴다
    return () => {
      if (!timer.current) return;
      window.clearTimeout(timer.current);
      latest.current(goal.current ?? Math.round(top.current / ROW));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onScroll = () => {
    top.current = ref.current!.scrollTop;
    setPos(top.current);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      timer.current = undefined;
      goal.current = null;
      latest.current(Math.round(top.current / ROW));
    }, 90);
  };

  const pick = (i: number) => {
    goal.current = i;
    latest.current(i);
    ref.current?.scrollTo({ top: i * ROW, behavior: 'smooth' });
  };

  return (
    <div className="wheel" style={{ height: ROW * VISIBLE }}>
      <div className="wheel-band" style={{ top: ROW * 2, height: ROW }} />
      <div
        ref={ref}
        className="wheel-list"
        role="listbox"
        aria-label={label}
        tabIndex={0}
        onScroll={onScroll}
        onPointerDown={() => (goal.current = null)}
        onKeyDown={(e) => {
          const i = options.findIndex((o) => o.value === value);
          if (e.key === 'ArrowDown') pick(Math.min(options.length - 1, i + 1));
          if (e.key === 'ArrowUp') pick(Math.max(0, i - 1));
        }}
        style={{ paddingTop: ROW * 2, paddingBottom: ROW * 2 }}
      >
        {options.map((o, i) => {
          const d = (i * ROW - pos) / ROW; // 가운데에서 몇 칸 떨어졌는지
          const a = Math.max(-1, Math.min(1, d / 2.6));
          return (
            <div
              key={String(o.value)}
              role="option"
              aria-selected={o.value === value}
              className={`wheel-item${Math.abs(d) < 0.5 ? ' on' : ''}`}
              style={{ height: ROW, transform: `rotateX(${-a * 62}deg)`, opacity: 1 - Math.min(0.75, Math.abs(d) * 0.28) }}
              onClick={() => pick(i)}
            >
              {o.label}
            </div>
          );
        })}
      </div>
    </div>
  );
}
