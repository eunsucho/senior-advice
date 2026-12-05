import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { ConceptMap, Recap, topicOf, topicOfTaken, type Topic } from '../components/ConceptMap';
import { TermCheckin, useCheckinDue } from '../components/TermCheckin';
import { Avatar, Icon, TopBar } from '../components/ui';
import { SENIORS, TYPES } from '../data/profiles';
import { LIVE, loadSavedPlan, signOut } from '../lib/supabase';
import { currentTerm, termLabel } from '../logic/plan';
import { resetAll, resetSurvey, setState, useApp, useTakenAll } from '../state/store';

const TABS = [
  { to: '/home', name: '홈', d: 'M4 10.2 12 4l8 6.2V19a1 1 0 0 1-1 1h-4.5v-5.5h-5V20H5a1 1 0 0 1-1-1z' },
  { to: '/plan', name: '플랜', d: 'M6.5 5h11A2.5 2.5 0 0 1 20 7.5v10a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 17.5v-10A2.5 2.5 0 0 1 6.5 5zM8 3v4M16 3v4M4 10h16' },
  { to: '/chat', name: '선배', d: 'M4 6.5A2.5 2.5 0 0 1 6.5 4h11A2.5 2.5 0 0 1 20 6.5v8a2.5 2.5 0 0 1-2.5 2.5H10l-4.5 3.5V17A1.5 1.5 0 0 1 4 15.5z' },
  { to: '/me', name: '마이', d: 'M12 12.3a3.8 3.8 0 1 0 0-7.6 3.8 3.8 0 0 0 0 7.6zM4.5 20c.8-3.6 3.9-5.8 7.5-5.8s6.7 2.2 7.5 5.8' },
];

/** 하단 탭. 화면 밖에 있어서 탭을 옮겨도 그대로 있다 */
export function TabBar({ path }: { path: string }) {
  return (
    <nav className="tabbar" aria-label="하단 탭">
      {TABS.map((t) => {
        const on = path === t.to;
        return (
          <Link key={t.to} to={t.to} state={t.to === '/chat' ? { tab: true } : undefined} className={on ? 'on' : ''} aria-current={on ? 'page' : undefined}>
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
              <path d={t.d} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            {t.name}
          </Link>
        );
      })}
    </nav>
  );
}

const fmtDate = (iso: string) => {
  const d = new Date(iso);
  return `${d.getMonth() + 1}월 ${d.getDate()}일`;
};

/** '나중에'를 누르면 앱을 다시 열 때까지 창을 띄우지 않는다 */
let later = false;
export const openCheckinAgain = () => {
  later = false;
};

/** 23 홈 */
export default function Home() {
  const r = useApp((s) => s.result)!;
  const saved = useApp((s) => s.saved);
  const checks = useApp((s) => s.checks);
  const profile = useApp((s) => s.profile);
  const due = useCheckinDue();
  const [checkin, setCheckin] = useState(!!due && !later);
  if (!saved) return <Navigate to="/seniors" replace />;
  const p = saved.plan;
  const now = profile ? currentTerm(profile) : p.semesters[0].term;
  const thisSem = p.semesters.find((s) => s.term === now) ?? p.semesters[0];
  const t = TYPES[r.type];
  const toggle = (k: string) => setState((s) => ({ checks: { ...s.checks, [k]: !s.checks[k] } }));

  return (
    <div className="screen flush">
      <div className="home-hero">
        <img className="bg" src="img/home-bg.webp" alt="" />
        <div className="fade-top" />
        <div className="fade-bot" />
        <div className="char-wrap">
          <i className="ground-shadow" />
          <img src={`img/${t.code}.webp`} alt={t.name} />
        </div>
        <div style={{ position: 'absolute', left: 24, top: 40 }}>
          <div style={{ fontSize: 13, fontWeight: 700 }}>{t.code}</div>
          <div style={{ fontSize: 32, fontWeight: 900, letterSpacing: '-0.02em' }}>{t.name}</div>
          <div style={{ fontSize: 13, fontWeight: 500 }}>{profile ? (profile.grade >= 5 ? '5학년 이상' : termLabel(now)) : ''}</div>
        </div>
      </div>
      <div className="screen" style={{ gap: 12, marginTop: -8, position: 'relative', paddingBottom: 20 }}>
        {due && (
          <button className="hm-due" onClick={() => setCheckin(true)}>
            <span>
              <b>새 학기 점검</b>
              지난 학기에 들은 과목과 활동을 알려 주세요
            </span>
            {Icon.chev}
          </button>
        )}
        <section className="card card-pad">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 8 }}>
            <h2 className="h3">이번 학기에 할 것</h2>
            <span className="sub">{thisSem.label}</span>
          </div>
          {thisSem.items.map((it) => (
            <button key={it.key} className={`todo-row${checks[it.key] ? ' on' : ''}`} onClick={() => toggle(it.key)}>
              <span className="box">{checks[it.key] && Icon.check('#fff', 12)}</span>
              <span>{it.name}</span>
              <small>{it.tag}</small>
            </button>
          ))}
        </section>
        <section className="card card-pad">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
            <h2 className="h3">내 플랜</h2>
            <Link to="/plan" className="sub" style={{ textDecoration: 'none', display: 'inline-flex', alignItems: 'center' }}>
              전체 보기 {Icon.chev}
            </Link>
          </div>
          <div className="timeline">
            {p.semesters.map((s) => (
              <div key={s.term} className={`t${s.term === thisSem.term ? ' now' : ''}`}>
                <i />
                {s.term}
              </div>
            ))}
          </div>
          <p className="sub" style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 12 }}>
            <Avatar persona={saved.persona} size={18} />
            {SENIORS[saved.persona].name}와 제작 · {fmtDate(saved.at)} 저장
          </p>
        </section>
      </div>
      {checkin && (
        <TermCheckin
          plan={p}
          onClose={() => {
            later = true;
            setCheckin(false);
          }}
        />
      )}
    </div>
  );
}

/** 하단 탭 · 플랜 — 들은 과목의 개념을 되짚고, 떠올린 만큼 개념 지도가 채워진다 */
export function PlanTab() {
  const nav = useNavigate();
  const r = useApp((s) => s.result)!;
  const saved = useApp((s) => s.saved);
  const plan = useApp((s) => s.plan)!;
  const checks = useApp((s) => s.checks);
  const taken = useTakenAll();
  const [busy, setBusy] = useState(false);
  const base = saved?.plan ?? plan;

  // 저장한 플랜(DB)을 기준으로 채팅을 새로 시작한다
  const talk = async () => {
    setBusy(true);
    const fromDb = await loadSavedPlan().catch(() => null);
    setState({ plan: fromDb ?? base, changes: [], chats: { industry: [], grad: [] } });
    setBusy(false);
    nav('/chat', { state: { tab: true } });
  };
  const ask = (t: Topic, concept: string) => nav('/chat', { state: { tab: true, ask: { text: `${t.key ? '' : `${t.name}의 `}'${concept}' 개념을 다시 설명해 주세요`, key: t.key, name: t.name } } });

  // 최근에 들은 과목부터 묻는다
  const inPlan = base.semesters.flatMap((s) => s.items);
  const done = inPlan.filter((i) => i.kind === 'course' && checks[i.key]).map((i) => topicOf(i, checks));
  const before = taken.filter((id) => !inPlan.some((i) => i.id === id));
  const topics = [...done.reverse(), ...before.map(topicOfTaken).filter((t): t is Topic => !!t).reverse()];

  return (
    <div className="screen flush">
      <TopBar back={false} title="내 플랜" />
      <div className="screen" style={{ paddingTop: 4 }}>
        {!saved && <p className="tk-sub">아직 저장하지 않은 플랜이에요.</p>}
        <Recap topics={topics} onAsk={ask} />
        <ConceptMap plan={base} taken={before} checks={checks} type={r.type} onAsk={ask} />
        <button className="btn btn-white" disabled={busy} style={{ margin: '20px 0 24px' }} onClick={talk}>
          {Icon.chat('currentColor')} {busy ? '플랜 불러오는 중…' : '선배와 이 플랜 다시 짜기'}
        </button>
      </div>
    </div>
  );
}

/** 하단 탭 · 마이 */
export function MyPage() {
  const nav = useNavigate();
  const r = useApp((s) => s.result);
  const user = useApp((s) => s.user);
  return (
    <div className="screen flush">
      <TopBar back={false} title="마이" />
      <div className="screen" style={{ gap: 12, paddingTop: 8 }}>
        {r && (
          <button className="card card-pad" style={{ display: 'flex', alignItems: 'center', gap: 14, textAlign: 'left' }} onClick={() => nav('/result')}>
            <img src={`img/${r.type}.webp`} alt="" style={{ height: 64 }} />
            <span style={{ flex: 1 }}>
              <span className="sub">내 유형</span>
              <b style={{ display: 'block', fontSize: 18 }}>
                {TYPES[r.type].name} <span style={{ color: 'var(--sub)', fontSize: 14 }}>{r.code}</span>
              </b>
            </span>
            {Icon.chev}
          </button>
        )}
        <section className="card card-pad">
          <div className="kv" style={{ paddingTop: 0 }}>
            <span>계정</span>
            <b>{user ? user.email ?? '로그인됨' : '로그인 안 함'}</b>
          </div>
          <div className="kv">
            <span>저장 위치</span>
            <b>{LIVE && user && !user.demo ? '내 계정 (Supabase)' : '이 기기 (브라우저)'}</b>
          </div>
        </section>
        <button
          className="btn btn-white"
          onClick={() => {
            if (window.confirm('검사를 다시 할까요? 지금 플랜은 저장된 채로 남아요.')) {
              resetSurvey();
              nav('/survey/approach');
            }
          }}
        >
          검사 다시 하기
        </button>
        <button className="btn btn-white" onClick={() => nav('/intro')}>
          서비스 소개 다시 보기
        </button>
        {user ? (
          <button className="btn btn-white" onClick={() => signOut()}>
            로그아웃
          </button>
        ) : (
          <button className="btn btn-primary" onClick={() => nav('/login?next=/me')}>
            로그인
          </button>
        )}
        <button
          className="btn-link sub"
          onClick={() => {
            if (window.confirm('이 기기에 저장된 검사·플랜을 모두 지울까요?')) {
              resetAll();
              nav('/');
            }
          }}
        >
          처음부터 다시 하기
        </button>
      </div>
    </div>
  );
}
