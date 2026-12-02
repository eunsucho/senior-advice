import { useEffect, useState } from 'react';

export interface SceneStep {
  text: string;
  /** public/img/story 의 장면 이름 */
  scene: string;
}

/** 주석을 보며 로딩 화면에 머무를 때 켠다 (review.tsx) */
export const hold = { on: false };

/** 장면 하나를 보여 주는 시간 */
export const STEP_MS = 2400;

/**
 * 로딩 화면. 노트북을 든 새싹이 선배를 찾아가는 이야기를 한 장면씩 넘기고, 아래에 지금 하는 일을 한 줄로 쓴다.
 * 끝날 때까지 장면이 처음부터 되풀이된다. 한 바퀴를 다 돌면 onLap 을 부른다.
 */
export function SceneLoop({ steps, title, note, onLap }: { steps: SceneStep[]; title: string; note?: string; onLap?: () => void }) {
  const [n, setN] = useState(0);
  useEffect(() => {
    const t = window.setTimeout(() => setN((x) => x + 1), STEP_MS);
    if (n > 0 && n % steps.length === 0) onLap?.();
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [n]);
  const cur = n % steps.length;
  return (
    <div className="ld">
      <div className="ld-stage" aria-hidden>
        {steps.map((s, i) => (
          <div key={i} className={`ld-hero ${i === cur ? 'on' : n > 0 && i === (cur + steps.length - 1) % steps.length ? 'past' : 'wait'}`}>
            <img src={`img/story/${s.scene}.webp`} alt="" />
          </div>
        ))}
      </div>
      <h1 className="ld-title">{title}</h1>
      <p className="ld-step" aria-live="polite" key={cur}>
        {steps[cur].text}
      </p>
      {note && <p className="ld-note">{note}</p>}
    </div>
  );
}
