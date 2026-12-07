import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Cta, Steps, TopBar } from '../components/ui';
import { KEYWORD_GROUPS, MAX_SCENES, SCENES, TOTAL_QUESTIONS } from '../data/survey';
import { pickedScenes } from '../logic/scoring';
import { setKeywords, useApp } from '../state/store';
import { answeredCount } from './SurveyScale';

/** Q6 관심 키워드 (최대 3개). 누르면 고르면서 예시가 펼쳐지고, 처음 고른 키워드의 분야가 주 분야가 된다 */
export default function SurveyField() {
  const nav = useNavigate();
  // 결과 화면에서 다시 고르러 온 경우: 확정하기 전에는 저장된 답을 바꾸지 않는다
  const edit = !!(useLocation().state as { edit?: boolean } | null)?.edit;
  const answers = useApp((s) => s.answers);
  const saved = pickedScenes(answers).map((s) => s.id);
  const [draft, setDraft] = useState(saved);
  const sel = edit ? draft : saved;
  const full = sel.length >= MAX_SCENES;
  const [open, setOpen] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  // 펼친 예시가 아래 버튼에 가리면 보이는 데까지만 올린다
  useEffect(() => {
    box.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [open]);

  const toggle = (id: string) => {
    const on = sel.includes(id);
    const next = on ? sel.filter((x) => x !== id) : [...sel, id];
    if (edit) setDraft(next);
    else setKeywords(next);
    setOpen(on ? null : id);
  };
  return (
    <div className="screen flush">
      <TopBar right={edit ? undefined : `6 / ${TOTAL_QUESTIONS}`} />
      <Steps step={1} value={answeredCount(answers) / TOTAL_QUESTIONS} />
      <div className="screen">
        <div className="qnum sv-num">Q6</div>
        <h1 className="h1">관심 가는 키워드를 골라 주세요</h1>
        <p className="kw-sub">{MAX_SCENES}개까지 고를 수 있어요. 먼저 고른 것이 1순위예요. 누르면 예시가 보여요.</p>
        {KEYWORD_GROUPS.map((g) => {
          const list = SCENES.filter((s) => s.field === g.field);
          const shown = list.find((s) => s.id === open);
          return (
            <section className="kw" key={g.field} aria-labelledby={`kw-${g.field}`}>
              <h2 id={`kw-${g.field}`}>{g.name}</h2>
              <div className="kw-row">
                {list.map((s) => {
                  const i = sel.indexOf(s.id);
                  return (
                    <button key={s.id} className={i >= 0 ? 'on' : ''} disabled={i < 0 && full} aria-pressed={i >= 0} onClick={() => toggle(s.id)}>
                      {s.text}
                      {i >= 0 && <i aria-hidden>{i + 1}</i>}
                    </button>
                  );
                })}
              </div>
              <div aria-live="polite">
                {shown && (
                  <div className="kw-ex" key={shown.id} ref={box}>
                    <b>{shown.text}</b>
                    <ul>
                      {shown.examples.map((x) => (
                        <li key={x}>{x}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </section>
          );
        })}
        <Cta flush>
          {edit ? (
            <button
              className="btn btn-primary"
              disabled={!sel.length}
              onClick={() => {
                setKeywords(draft);
                nav('/analyzing', { replace: true });
              }}
            >
              결과 다시 보기
            </button>
          ) : (
            <button className="btn btn-primary" disabled={!sel.length} onClick={() => nav('/survey/career')}>
              다음
            </button>
          )}
        </Cta>
      </div>
    </div>
  );
}
