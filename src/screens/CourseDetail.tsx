// 과목 상세. 모든 과목이 같은 틀을 쓴다:
//   맨 위(학기·과목명·선배) → 선배가 고른 이유 → 무엇을 배우나 → 한 학기 흐름 → 먼저 알고 가면 좋은 것 → 수업 정보 → 출처
// 강의계획서를 정리한 과목(data/syllabus.ts)만 다 채워지고, 나머지는 학과 개요와 선수과목만 보여 준다.
import { useEffect, useState } from 'react';
import { LIVE } from '../lib/supabase';
import { fetchSyllabi, weekLabel, type SyllabusRow } from '../lib/syllabus';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { CAT_SHORT, Heart } from '../abtest/Variants';
import { Icon } from '../components/ui';
import { COURSE_BY_ID } from '../data/catalog';
import { SENIORS } from '../data/profiles';
import { SYLLABI, type Syllabus } from '../data/syllabus';
import '../detail.css';
import { termLabel } from '../logic/plan';
import { toggleReact, useApp, useTakenAll } from '../state/store';

const OFFERED: Record<string, string> = { confirmed: '2026-2 개설', not_offered: '2026-2 미개설', unconfirmed: '개설 미확인' };

/** 한 학기 흐름: 몇 주 동안 다루는지를 막대 길이로 보여 준다 */
function Flow({ syl }: { syl: Syllabus }) {
  const most = Math.max(...syl.parts.flatMap((p) => p.topics.map((t) => t.n)));
  return (
    <>
      {syl.parts.map((part) => {
        let week = part.from ?? 0;
        return (
          <div key={part.title} className="dt-part">
            <h3>{part.title}</h3>
            <ul>
              {part.topics.map((t) => {
                const a = week;
                week += t.n;
                const when = part.from ? `${a}${t.n > 1 ? `–${week - 1}` : ''}주` : `${t.n}번`;
                return (
                  <li key={t.name}>
                    <small>{when}</small>
                    <span>{t.name}</span>
                    <i aria-hidden>
                      <b style={{ width: `${(t.n / most) * 100}%` }} />
                    </i>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </>
  );
}

const Chips = ({ list }: { list: { name: string; ok: boolean }[] }) => (
  <div className="dt-chips">
    {list.map((p) => (
      <span key={p.name} className={p.ok ? 'ok' : ''}>
        {p.ok && Icon.check('currentColor', 11)}
        {p.name}
        {p.ok && <small>들었어요</small>}
      </span>
    ))}
  </div>
);

export default function CourseDetail() {
  const { id = '' } = useParams();
  const nav = useNavigate();
  const st = (useLocation().state ?? {}) as { why?: string };
  const c = COURSE_BY_ID[id];
  const liked = useApp((s) => s.courseReact[id] === 'like');
  const taken = useTakenAll();
  const persona = useApp((s) => (s.result?.car === 'G' ? 'grad' : 'industry'));
  const userId = useApp((s) => s.user?.id);
  const demo = useApp((s) => s.user?.demo);
  const live = LIVE && !demo;
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ key: string; rows: SyllabusRow[]; error: boolean } | null>(null);
  const [selection, setSelection] = useState<{ key: string; id: string } | null>(null);
  const key = `${id}:${userId ?? ''}:${attempt}:${live}`;
  useEffect(() => {
    if (!live || !c) return;
    const controller = new AbortController();
    fetchSyllabi(c.courseCode, controller.signal).then(
      (rows) => { if (!controller.signal.aborted) setResult({ key, rows, error: false }); },
      () => { if (!controller.signal.aborted) setResult({ key, rows: [], error: true }); },
    );
    return () => controller.abort();
  }, [key, live, c]);
  const current = result?.key === key ? result : null;
  const rows = current?.rows ?? [];
  const db = rows.find((r) => selection?.key === key && r.id === selection.id) ?? rows[0];
  if (!c) {
    return (
      <div className="dt">
        <p className="dt-empty">과목을 찾지 못했어요.</p>
      </div>
    );
  }
  const syl: Syllabus | undefined = live ? undefined : SYLLABI[id];
  const takenNames = taken.map((t) => COURSE_BY_ID[t]?.name).filter((n): n is string => !!n);
  const pre = (c.pre ?? []).map((p) => ({ name: COURSE_BY_ID[p]?.name ?? p, ok: taken.includes(p) }));
  // 계획서 표기와 과목명이 조금 달라서 앞부분으로 맞춘다
  const preText = syl?.prereqText.map((p) => ({ name: p, ok: takenNames.some((n) => n.startsWith(p) || p.startsWith(n.replace(/(개론|실습)$/, ''))) }));
  const info: [string, string | undefined][] = syl
    ? [
        ['교수', syl.professor],
        ['시간', syl.schedule],
        ['강의실', syl.room],
        ['방식', syl.format],
        ['언어', syl.language],
        ['교재', syl.textbook],
      ]
    : [];

  return (
    <div className="dt">
      <header className="dt-hero course" style={{ viewTransitionName: 'course-hero' }}>
        <button className="dt-back" aria-label="뒤로" onClick={() => nav(-1)}>
          {Icon.back}
        </button>
        <div className="dt-hero-t">
          <p>{termLabel(c.term)}</p>
          <h1 className={c.name.length > 11 ? 'long' : ''}>{c.name}</h1>
        </div>
        <img src={SENIORS[persona].img} alt={SENIORS[persona].name} />
      </header>

      <div className="dt-sheet">
        <button className={`dt-like${liked ? ' on' : ''}`} aria-pressed={liked} aria-label={`${c.name} 좋아요`} onClick={() => toggleReact(id, 'like')}>
          <Heart on={liked} size={24} />
        </button>
        <p className="dt-tags">
          <span>{CAT_SHORT[c.cat]}</span>
          {(db?.credits ?? syl?.credits) != null && <span>{db?.credits ?? syl?.credits}학점</span>}
          {c.tenK && <span>1만라인</span>}
          {c.offered && <span>{OFFERED[c.offered]}</span>}
        </p>

        {/* 이유 문구가 따로 없는 과목은 아래 학과 소개와 같은 글이 되므로 뺀다 */}
        {(st.why || c.webInfo !== false) && (
          <section>
            <h2>선배가 고른 이유</h2>
            <p>{st.why ?? c.why}</p>
          </section>
        )}

        {live && !current ? (
          <p role="status">강의계획서를 불러오는 중이에요.</p>
        ) : live && current?.error ? (
          <section><p role="alert">강의계획서를 불러오지 못했어요.</p><button onClick={() => setAttempt((n) => n + 1)}>다시 시도</button></section>
        ) : db ? (
          <>
            <section>
              <h2>강의계획서 · {db.term}</h2>
              <label htmlFor="syllabus-section">교수 / 분반</label>
              <select id="syllabus-section" className="dt-section-select" value={db.id} onChange={(e) => setSelection({ key, id: e.target.value })}>
                {rows.map((r) => <option key={r.id} value={r.id}>{r.section} · {r.professor ?? '교수 미확인'}</option>)}
              </select>
            </section>
            {(db.summary || db.goals.length > 0) && <section>
              <h2>무엇을 배우나요</h2>
              {db.summary && <p>{db.summary}</p>}
              {db.goals.length > 0 && <ol className="dt-goals">{db.goals.map((g, i) => <li key={i}>{g}</li>)}</ol>}
            </section>}
            <section><h2>한 학기 흐름</h2>
              {db.weeks.length ? <div className="dt-part dt-db-flow"><ul>{db.weeks.map((w, i) => <li key={i}><small>{weekLabel(w)}</small><span>{w.topic}</span></li>)}</ul></div> : <p>강의계획서에 정리된 일정 정보가 없어요.</p>}
            </section>
            <section><h2>먼저 알고 가면 좋은 것</h2>
              {db.prereq_text.length ? <Chips list={db.prereq_text.map((p) => ({ name: p, ok: takenNames.some((n) => n === p) }))} /> : <p>확인된 선이수과목 정보가 없어요.</p>}
            </section>
            <section><h2>수업 정보</h2><dl className="dt-info">
              {([['교수', db.professor], ['시간', db.schedule], ['강의실', db.room], ['방식', db.format], ['언어', db.language], ['교재', db.textbook]]).map(([k, v]) => v ? <div key={k}><dt>{k}</dt><dd>{v}</dd></div> : null)}
            </dl></section>
            <p className="dt-src">{db.term} {db.section} 검수된 강의계획서 요약 기준</p>
          </>
        ) : syl ? (
          <>
            {syl.summary && (
              <section>
                <h2>무엇을 배우나요</h2>
                <p>{syl.summary}</p>
                {syl.goals && (
                  <ol className="dt-goals">
                    {syl.goals.map((g) => (
                      <li key={g}>{g}</li>
                    ))}
                  </ol>
                )}
              </section>
            )}
            <section>
              <h2>한 학기 흐름</h2>
              <Flow syl={syl} />
            </section>
            <section>
              <h2>먼저 알고 가면 좋은 것</h2>
              <Chips list={preText!} />
            </section>
            <section>
              <h2>수업 정보</h2>
              <dl className="dt-info">
                {info.map(([k, v]) =>
                  v ? (
                    <div key={k}>
                      <dt>{k}</dt>
                      <dd>{v}</dd>
                    </div>
                  ) : null,
                )}
              </dl>
            </section>
            <p className="dt-src">{syl.source} 기준</p>
          </>
        ) : (
          <>
            {pre.length > 0 && (
              <section>
                <h2>먼저 들으면 좋은 과목</h2>
                <Chips list={pre} />
              </section>
            )}
            {c.description && (
              <section>
                <h2>학과 과목 소개</h2>
                <p>{c.description}</p>
              </section>
            )}
            <p className="dt-src">이 과목 강의계획서는 아직 정리하지 않았어요.</p>
          </>
        )}
      </div>
    </div>
  );
}
