import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { Cta, Icon, Steps, TopBar } from '../components/ui';
import { ACTIVITIES, COURSES, REQ_ACTS, type Category } from '../data/catalog';
import { pickCourse, normalizeTaking, type CourseStatus } from '../logic/taking';
import { getState, setState, useApp, type TakenReaction } from '../state/store';

/** 늘 보이는 과목과, 버튼으로 골라 보는 과목. 산학협력프로젝트는 비교과 화면에서 묻는다 */
const FIXED: Category[] = ['전공코어 기초필수', '전공코어'];
const MORE: { name: string; cats: Category[] }[] = [
  { name: '전공심화', cats: ['전공심화'] },
  { name: '전공실험', cats: ['전공실험'] },
  { name: '학석공통', cats: ['학석공통'] },
  { name: '교양·창업', cats: ['교양', '창업'] },
];
/** 산학협력프로젝트의 과목 id. 비교과에서 고르면 과목도 들은 것으로 본다 */
const SANHAK_COURSE = 'swe2028';
const byTerm = (cats: Category[]) => COURSES.filter((c) => cats.includes(c.cat)).sort((a, b) => a.term.localeCompare(b.term));

export const toggleIn = (list: string[], id: string) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);

/** 이름 · 체크로 된 두 줄짜리 고르기 칸. cur 에 있는 과목은 '수강 중'으로 따로 표시한다 */
export function PickGrid({ items, sel, cur = [], onToggle }: { items: { id: string; name: string }[]; sel: string[]; cur?: string[]; onToggle: (id: string) => void }) {
  return (
    <div className="tk-grid">
      {items.map((c) => {
        const on = sel.includes(c.id);
        const now = !on && cur.includes(c.id);
        return (
          <button key={c.id} className={`${on ? 'on' : now ? 'cur' : ''}${/\S{16}/.test(c.name) ? ' w' : /\S{11}/.test(c.name) ? ' l' : ''}`} aria-pressed={on || now} onClick={() => onToggle(c.id)}>
            <span>
              {c.name}
              {now && <em>수강 중</em>}
            </span>
            <i>{(on || now) && Icon.check(now ? '#14235c' : '#fff', 10)}</i>
          </button>
        );
      })}
    </div>
  );
}

/** 과목 고르기 (기본 정보 · 새 학기 점검에서 같이 쓴다) */
export function CoursePicker({ sel, cur = [], onToggle, hide = [] }: { sel: string[]; cur?: string[]; onToggle: (id: string) => void; hide?: string[] }) {
  const list = (cats: Category[]) => byTerm(cats).filter((c) => !hide.includes(c.id));
  const [tab, setTab] = useState(0);
  return (
    <>
      <h2 className="tk-h">전공코어</h2>
      <PickGrid items={list(FIXED)} sel={sel} cur={cur} onToggle={onToggle} />
      <h2 className="tk-h">그 밖의 과목</h2>
      <div className="tk-tabs" role="tablist">
        {MORE.map((m, i) => {
          const n = list(m.cats).filter((c) => sel.includes(c.id) || cur.includes(c.id)).length;
          return (
            <button key={m.name} role="tab" aria-selected={tab === i} className={tab === i ? 'on' : ''} onClick={() => setTab(i)}>
              {m.name}
              {n > 0 && <b>{n}</b>}
            </button>
          );
        })}
      </div>
      <PickGrid items={list(MORE[tab].cats)} sel={sel} cur={cur} onToggle={onToggle} />
    </>
  );
}

/** 04 이미 들은 교과목 */
export default function Taken() {
  const nav = useNavigate();
  const profile = useApp((s) => s.profile);
  // 이수 완료(taken)와 수강 중(taking)을 따로 고른다. 한 과목은 둘 중 하나에만 들어간다
  const [lists, setLists] = useState(() => ({ taken: getState().taken, taking: normalizeTaking(getState().taken, getState().taking) }));
  const [mode, setMode] = useState<CourseStatus>('taken');
  const [preferences, setPreferences] = useState(() => getState().takenPreference ?? {});
  if (!profile) return <Navigate to="/onboard/grade" replace />;
  const n = lists.taken.filter((id) => COURSES.some((c) => c.id === id)).length;
  const m = lists.taking.length;

  return (
    <div className="screen flush">
      <TopBar />
      <Steps step={0} value={0.66} />
      <div className="screen">
        <h1 className="h1 tk-title">지금까지 수강한 과목을 모두 골라 주세요</h1>
        <p className="tk-sub">끝낸 과목은 '들은 과목'에서, 이번 학기에 듣고 있는 과목은 '지금 듣는 과목'에서 골라요.</p>
        <div className="tk-mode" role="tablist" aria-label="고르는 과목 종류">
          {(
            [
              ['taken', '들은 과목', n],
              ['taking', '지금 듣는 과목', m],
            ] as const
          ).map(([k, label, count]) => (
            <button key={k} role="tab" aria-selected={mode === k} className={mode === k ? 'on' : ''} onClick={() => setMode(k)}>
              {label}
              {count > 0 && <b>{count}</b>}
            </button>
          ))}
        </div>
        <CoursePicker sel={lists.taken} cur={lists.taking} onToggle={(id) => setLists((p) => pickCourse(p, id, mode))} />
        {mode === 'taken' && n > 0 && (
          <section className="tk-preferences" aria-label="이수 과목 학습 선호">
            <h2 className="tk-h">들은 과목은 어땠나요?</h2>
            <p className="tk-sub">선택 사항이에요. 다음 과목을 추천할 때 참고해요. 같은 답을 다시 누르면 지워져요.</p>
            {COURSES.filter(c => lists.taken.includes(c.id)).map(c => (
              <div className="tk-preference" key={c.id}>
                <b>{c.name}</b>
                <div role="group" aria-label={`${c.name} 학습 선호`}>
                  {([['like', '좋아요'], ['neutral', '보통'], ['dislike', '별로예요']] as [TakenReaction, string][]).map(([value, label]) => (
                    <button key={value} className={preferences[c.id] === value ? 'on' : ''} aria-pressed={preferences[c.id] === value} onClick={() => setPreferences(previous => {
                      const next = { ...previous };
                      if (next[c.id] === value) delete next[c.id]; else next[c.id] = value;
                      return next;
                    })}>{label}</button>
                  ))}
                </div>
              </div>
            ))}
          </section>
        )}
        <Cta flush>
          <button
            className="btn btn-primary"
            onClick={() => {
              setState({ taken: lists.taken, taking: lists.taking, takenPreference: Object.fromEntries(Object.entries(preferences).filter(([id]) => lists.taken.includes(id))) });
              nav('/onboard/activities');
            }}
          >
            {n || m ? `${n}과목 선택했어요${m ? ` · 수강 중 ${m}과목` : ''}` : '아직 들은 과목이 없어요'}
          </button>
        </Cta>
      </div>
    </div>
  );
}

/** 05 해 본 비교과 */
export function TakenActivities() {
  const nav = useNavigate();
  const profile = useApp((s) => s.profile);
  const [req, setReq] = useState<string[]>(() => getState().taken.filter((id) => REQ_ACTS.some((a) => a.id === id)));
  const [done, setDone] = useState<string[]>(getState().doneActs);
  if (!profile) return <Navigate to="/onboard/grade" replace />;
  const n = req.length + done.length;

  const save = () => {
    const rest = getState().taken.filter((id) => !REQ_ACTS.some((a) => a.id === id) && id !== SANHAK_COURSE);
    const taken = [...rest, ...req, ...(req.includes('req_sanhak') ? [SANHAK_COURSE] : [])];
    setState({ taken, takenPreference: Object.fromEntries(Object.entries(getState().takenPreference ?? {}).filter(([id]) => taken.includes(id))), doneActs: done });
    nav('/survey/approach');
  };

  return (
    <div className="screen flush">
      <TopBar />
      <Steps step={0} value={0.9} />
      <div className="screen">
        <h1 className="h1 tk-title">해 본 비교과 활동이 있나요?</h1>
        <p className="tk-sub">이미 끝낸 졸업 요건만 추천에서 빼요. 다른 활동은 해 봤어도 그대로 추천해요.</p>
        <h2 className="tk-h">졸업 요건</h2>
        <div className="tk-req">
          {REQ_ACTS.map((a) => (
            <button key={a.id} className={req.includes(a.id) ? 'on' : ''} aria-pressed={req.includes(a.id)} onClick={() => setReq((p) => toggleIn(p, a.id))}>
              <span>
                <b>{a.name}</b>
                <small>{a.desc}</small>
              </span>
              <i>{req.includes(a.id) && Icon.check('#fff', 12)}</i>
            </button>
          ))}
        </div>
        <h2 className="tk-h">그 밖의 활동</h2>
        <PickGrid items={ACTIVITIES.filter((a) => !a.kind.includes('졸업 요건'))} sel={done} onToggle={(id) => setDone((p) => toggleIn(p, id))} />
        <Cta flush>
          <button className="btn btn-primary" onClick={save}>
            {n ? `${n}개 선택했어요` : '아직 없어요'}
          </button>
        </Cta>
      </div>
    </div>
  );
}
