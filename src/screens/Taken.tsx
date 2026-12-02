import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { Cta, Icon, Progress, TopBar } from '../components/ui';
import { ACTIVITIES, COURSES, REQ_ACTS, type Category } from '../data/catalog';
import { getState, setState, useApp } from '../state/store';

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

/** 이름 · 체크로 된 두 줄짜리 고르기 칸 */
export function PickGrid({ items, sel, onToggle }: { items: { id: string; name: string }[]; sel: string[]; onToggle: (id: string) => void }) {
  return (
    <div className="tk-grid">
      {items.map((c) => (
        <button key={c.id} className={`${sel.includes(c.id) ? 'on' : ''}${/\S{16}/.test(c.name) ? ' w' : /\S{11}/.test(c.name) ? ' l' : ''}`} aria-pressed={sel.includes(c.id)} onClick={() => onToggle(c.id)}>
          <span>{c.name}</span>
          <i>{sel.includes(c.id) && Icon.check('#fff', 10)}</i>
        </button>
      ))}
    </div>
  );
}

/** 과목 고르기 (기본 정보 · 새 학기 점검에서 같이 쓴다) */
export function CoursePicker({ sel, onToggle, hide = [] }: { sel: string[]; onToggle: (id: string) => void; hide?: string[] }) {
  const list = (cats: Category[]) => byTerm(cats).filter((c) => !hide.includes(c.id));
  const [tab, setTab] = useState(0);
  return (
    <>
      <h2 className="tk-h">전공코어</h2>
      <PickGrid items={list(FIXED)} sel={sel} onToggle={onToggle} />
      <h2 className="tk-h">그 밖의 과목</h2>
      <div className="tk-tabs" role="tablist">
        {MORE.map((m, i) => {
          const n = list(m.cats).filter((c) => sel.includes(c.id)).length;
          return (
            <button key={m.name} role="tab" aria-selected={tab === i} className={tab === i ? 'on' : ''} onClick={() => setTab(i)}>
              {m.name}
              {n > 0 && <b>{n}</b>}
            </button>
          );
        })}
      </div>
      <PickGrid items={list(MORE[tab].cats)} sel={sel} onToggle={onToggle} />
    </>
  );
}

/** 04 이미 들은 교과목 */
export default function Taken() {
  const nav = useNavigate();
  const profile = useApp((s) => s.profile);
  const [sel, setSel] = useState<string[]>(getState().taken);
  if (!profile) return <Navigate to="/onboard/grade" replace />;
  const n = sel.filter((id) => COURSES.some((c) => c.id === id)).length;

  return (
    <div className="screen flush">
      <TopBar right="기본 정보 2 / 3" rightInk />
      <Progress value={0.66} />
      <div className="screen">
        <h1 className="h1 tk-title">지금까지 수강한 과목을 모두 골라 주세요</h1>
        <p className="tk-sub">지금 듣고 있는 과목도 함께 골라요.</p>
        <CoursePicker sel={sel} onToggle={(id) => setSel((p) => toggleIn(p, id))} />
        <Cta flush>
          <button
            className="btn btn-primary"
            onClick={() => {
              setState({ taken: sel });
              nav('/onboard/activities');
            }}
          >
            {n ? `${n}과목 선택했어요` : '아직 들은 과목이 없어요'}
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
    setState({ taken: [...rest, ...req, ...(req.includes('req_sanhak') ? [SANHAK_COURSE] : [])], doneActs: done });
    nav('/survey/approach');
  };

  return (
    <div className="screen flush">
      <TopBar right="기본 정보 3 / 3" rightInk />
      <Progress value={1} />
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
