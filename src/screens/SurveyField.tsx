import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { Cta, Icon, Steps, TopBar } from '../components/ui';
import { FIELD_WORDS, SUB_FIELDS, SUB_GUIDE, SUB_NAME } from '../data/fieldGuide';
import { FIELDS } from '../data/profiles';
import { MAX_SCENES, SCENES, TOTAL_QUESTIONS, type Field } from '../data/survey';
import { setFields, setScenes, useApp } from '../state/store';
import { answeredCount } from './SurveyScale';

const ORDER: Field[] = ['W', 'A', 'S', 'X'];

/** Q6 관심 대분야 (관심 · 부관심 순으로 최대 2개) */
export default function SurveyField() {
  const nav = useNavigate();
  const answers = useApp((s) => s.answers);
  const sel = answers.fields ?? [];
  const [open, setOpen] = useState<Field | null>(null);
  const toggle = (f: Field) => {
    if (sel.includes(f)) setFields(sel.filter((x) => x !== f));
    else setFields([...sel.slice(0, 1), f]);
  };
  return (
    <div className="screen flush">
      <TopBar right={`6 / ${TOTAL_QUESTIONS}`} />
      <Steps step={1} value={answeredCount(answers) / TOTAL_QUESTIONS} />
      <div className="screen">
        <div className="qnum sv-num">Q6</div>
        <h1 className="h1">관심이 가는 분야를 골라 주세요</h1>
        <p className="tk-sub">2개까지 고를 수 있어요. 잘 모르겠으면 화살표를 눌러 보세요.</p>
        <div className="fd-list">
          {ORDER.map((f) => {
            const i = sel.indexOf(f);
            return (
              <div key={f} className={`fd${i >= 0 ? ' on' : ''}`}>
                <div className="fd-row">
                  <button className="fd-main" aria-pressed={i >= 0} onClick={() => toggle(f)}>
                    <span className="fd-no">{i >= 0 ? i + 1 : ''}</span>
                    <span>
                      <b>{FIELDS[f].name}</b>
                      <small>{FIELD_WORDS[f]}</small>
                    </span>
                  </button>
                  <button className="fd-more" aria-label={`${FIELDS[f].name} 설명`} aria-expanded={open === f} aria-controls={`fd-${f}`} onClick={() => setOpen(open === f ? null : f)}>
                    {Icon.down}
                  </button>
                </div>
                <div className={`fd-sub${open === f ? ' open' : ''}`} id={`fd-${f}`}>
                  <dl>
                    {SUB_FIELDS[f].map((t) => (
                      <div key={t}>
                        <dt>{SUB_NAME[t]}</dt>
                        <dd>{SUB_GUIDE[t]}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              </div>
            );
          })}
        </div>
        <Cta flush>
          <button className="btn btn-primary" disabled={!sel.length} onClick={() => nav('/survey/subfield')}>
            다음
          </button>
        </Cta>
      </div>
    </div>
  );
}

/** Q6 소분야 — 대분야로 묶어 보여 주고, 예시로 고른다 (최대 3개) */
export function SurveySubField() {
  const nav = useNavigate();
  const answers = useApp((s) => s.answers);
  const fields = answers.fields ?? [];
  if (!fields.length) return <Navigate to="/survey/field" replace />;
  const sel = answers.scenes;
  const full = sel.length >= MAX_SCENES;
  const inMain = SCENES.some((s) => s.field === fields[0] && sel.includes(s.id));
  const toggle = (id: string) => {
    if (sel.includes(id)) setScenes(sel.filter((x) => x !== id));
    else if (!full) setScenes([...sel, id]);
  };
  return (
    <div className="screen flush">
      <TopBar right={`6 / ${TOTAL_QUESTIONS}`} />
      <Steps step={1} value={answeredCount(answers) / TOTAL_QUESTIONS} />
      <div className="screen">
        <div className="qnum sv-num">Q6</div>
        <h1 className="h1">그중 해 보고 싶은 것을 골라 주세요</h1>
        <p className="tk-sub">3개까지 고를 수 있어요. {FIELDS[fields[0]].name}에서 하나는 골라 주세요.</p>
        {fields.map((f) => {
          const list = SCENES.filter((s) => s.field === f);
          return (
            <section key={f}>
              <h2 className="tk-h">{FIELDS[f].name}</h2>
              <div className="sb">
                {list.map((s) => {
                  const on = sel.includes(s.id);
                  return (
                    <button key={s.id} className={on ? 'on' : ''} disabled={!on && full} aria-pressed={on} onClick={() => toggle(s.id)}>
                      <span>{s.text}</span>
                      <i>{on && Icon.check('#fff', 12)}</i>
                    </button>
                  );
                })}
              </div>
            </section>
          );
        })}
        <Cta flush>
          <button className="btn btn-primary" disabled={!inMain} onClick={() => nav('/survey/career')}>
            {sel.length ? `${sel.length}개 골랐어요` : '다음'}
          </button>
        </Cta>
      </div>
    </div>
  );
}
