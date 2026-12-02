import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { Cta, Icon, Progress, Sheet, TopBar } from '../components/ui';
import { fieldCourses, FIELD_GUIDE, linkFromTaken, SUB_GUIDE } from '../data/fieldGuide';
import { FIELDS } from '../data/profiles';
import { MAX_SCENES, SCENES, TOTAL_QUESTIONS, type Field } from '../data/survey';
import { setFields, setScenes, useApp } from '../state/store';
import { answeredCount } from './SurveyScale';

const ORDER: Field[] = ['W', 'A', 'S', 'X'];

/** 분야 설명 창. 이름은 들어 봤지만 잘 모르는 학생이 고르기 전에 읽는다 */
function FieldSheet({ f, picked, full, onPick, onClose }: { f: Field; picked: boolean; full: boolean; onPick: () => void; onClose: () => void }) {
  const g = FIELD_GUIDE[f];
  const link = linkFromTaken(f, useApp((s) => s.taken));
  return (
    <Sheet onClose={onClose}>
      <h2 className="h2">{FIELDS[f].name}</h2>
      <p className="fg-what">{g.what}</p>
      <dl className="fg">
        <dt>이미 쓰고 있는 것</dt>
        <dd>{g.seen.join(', ')}</dd>
        <dt>주로 하는 일</dt>
        <dd>
          {g.work.map((w) => (
            <span key={w}>{w}</span>
          ))}
        </dd>
        <dt>먼저 만나는 과목</dt>
        <dd>{fieldCourses(f).map((c) => c.name).join(', ')}</dd>
        {link && (
          <>
            <dt>내 과목과의 연결</dt>
            <dd>
              이미 들은 {link.from} 다음으로 {link.to} 수업이 이어져요.
            </dd>
          </>
        )}
        <dt>알아 두면 좋은 점</dt>
        <dd>{g.note}</dd>
      </dl>
      <button
        className="btn btn-primary"
        onClick={() => {
          if (!picked && !full) onPick();
          onClose();
        }}
      >
        {picked || full ? '이해했어요' : '관심 분야로 고르기'}
      </button>
      {!picked && !full && (
        <button className="btn-link" onClick={onClose}>
          이해했어요, 더 볼게요
        </button>
      )}
    </Sheet>
  );
}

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
      <Progress value={answeredCount(answers) / TOTAL_QUESTIONS} />
      <div className="screen">
        <div className="qnum sv-num">Q6</div>
        <h1 className="h1">관심이 가는 분야를 골라 주세요</h1>
        <p className="tk-sub">2개까지 고를 수 있고, 먼저 고른 쪽이 1순위예요.</p>
        <div className="fd-list">
          {ORDER.map((f) => {
            const i = sel.indexOf(f);
            return (
              <div key={f} className={`fd${i >= 0 ? ' on' : ''}`}>
                <button className="fd-main" aria-pressed={i >= 0} onClick={() => toggle(f)}>
                  <span className="fd-no">{i >= 0 ? i + 1 : ''}</span>
                  <span>
                    <b>{FIELDS[f].name}</b>
                    <small>{FIELDS[f].desc}</small>
                  </span>
                </button>
                <button className="fd-more" onClick={() => setOpen(f)}>
                  잘 몰라요, 설명 보기
                  {Icon.chev}
                </button>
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
      {open && <FieldSheet f={open} picked={sel.includes(open)} full={sel.length >= 2} onPick={() => toggle(open)} onClose={() => setOpen(null)} />}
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
      <Progress value={answeredCount(answers) / TOTAL_QUESTIONS} />
      <div className="screen">
        <div className="qnum sv-num">Q6</div>
        <h1 className="h1">그중 해 보고 싶은 것을 골라 주세요</h1>
        <p className="tk-sub">3개까지 고를 수 있어요. {FIELDS[fields[0]].name}에서 하나는 골라 주세요.</p>
        {fields.map((f) => {
          const list = SCENES.filter((s) => s.field === f);
          const tags = [...new Set(list.map((s) => s.tag))];
          return (
            <section key={f}>
              <h2 className="tk-h">{FIELDS[f].name}</h2>
              {tags.map((t) => (
                <div className="sb" key={t}>
                  <b>{t}</b>
                  <p>{SUB_GUIDE[t]}</p>
                  {list
                    .filter((s) => s.tag === t)
                    .map((s) => {
                      const on = sel.includes(s.id);
                      return (
                        <button key={s.id} className={on ? 'on' : ''} disabled={!on && full} aria-pressed={on} onClick={() => toggle(s.id)}>
                          <span>{s.text}</span>
                          <i>{on && Icon.check('#fff', 12)}</i>
                        </button>
                      );
                    })}
                </div>
              ))}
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
