import { useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { PlanMap } from '../components/PlanMap';
import { Avatar, Cta, Icon, Steps, TopBar } from '../components/ui';
import { COURSE_BY_ID, completedActivityRequirements, type ActivityRequirementId } from '../data/catalog';
import { getGraduationRequirement } from '../data/graduation';
import { SENIORS } from '../data/profiles';
import { missingDetails, runAiPlan } from '../lib/aiPlan';
import { savePlan } from '../lib/supabase';
import { placementOf } from '../logic/placement';
import { gradStatus, OFFER_UNCERTAIN_NOTICE, samePlan, type Ref, type SeniorPlan } from '../logic/plan';
import { useApp, useTakenAll } from '../state/store';

/** 화면 전환을 View Transition으로 이어 붙인다 (지원 안 하는 브라우저는 그냥 이동) */
export function morph(go: () => void) {
  const d = document as Document & { startViewTransition?: (cb: () => void) => unknown };
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches && !document.documentElement.classList.contains('motion-ok');
  if (!d.startViewTransition || reduce) return go();
  d.startViewTransition(() => flushSync(go));
}

/** 이 계획대로 들었을 때 전공 졸업요건이 얼마나 차는지 */
function Requirements({ plan }: { plan: SeniorPlan }) {
  const taken = useTakenAll();
  const doneActs = useApp((s) => s.doneActs);
  const entryYear = useApp((s) => s.profile?.entryYear ?? 24);
  const [open, setOpen] = useState(false);
  const items = plan.semesters.flatMap((s) => s.items);
  const g = gradStatus([...taken, ...items.filter((i) => i.kind === 'course').map((i) => i.id)], entryYear);
  const plannedActs = items.filter((i) => i.kind === 'activity').map((i) => i.id);
  const done = completedActivityRequirements(taken, [...doneActs, ...plannedActs]);
  const act = (id: ActivityRequirementId) => ({ done: Number(done.includes(id)), total: 1 });
  const rows = [
    { name: '기초필수', ...g.basics },
    { name: '전공코어', ...g.core },
    { name: '전공심화', ...g.adv },
    { name: '1만라인', ...g.tenK },
    ...(getGraduationRequirement(entryYear)?.internshipRequired ? [{ name: '인턴십', ...act('req_intern') }] : []),
    ...(entryYear >= 22 ? [{ name: '산학협력', ...act('req_sanhak') }] : []),
  ].filter((r) => r.total);
  const short = rows.filter((r) => r.done < r.total);
  return (
    <section className="so-req">
      <button onClick={() => setOpen((v) => !v)} aria-expanded={open}>
        {short.length ? `${short.map((r) => `${r.name} ${r.total - r.done}개`).join(', ')}가 더 필요해요` : '이대로 들으면 전공 졸업요건을 다 채워요'}
        {Icon.down}
      </button>
      {open && (
        <>
          <dl>
            {rows.map((r) => (
              <div key={r.name}>
                <dt>{r.name}</dt>
                <dd className={r.done < r.total ? 'less' : ''}>
                  {r.done}/{r.total}
                </dd>
              </div>
            ))}
          </dl>
          <p>이미 들은 과목까지 센 숫자예요. 교양과 총 학점은 세지 않았어요.</p>
        </>
      )}
    </section>
  );
}

/** 이유는 한 문장만. AI 가 쓴 글은 첫 문장이 결론이고, 규칙으로 만든 글은 뒤로 갈수록 구체적이다 */
const brief = (text: string, ai: boolean) => {
  const all = text.split(/(?<=[.!?])\s+/).filter(Boolean);
  return (ai ? all[0] : all[all.length - 1]) ?? '';
};

/** 한 학기 카드: 교과(파란 테두리)와 비교과(흰 칸)를 나눠 묶고, 맨 아래에 다른 선배의 추천. 고른 과목만 이유를 한 줄 쓴다 */
function TermCard({ plan, si }: { plan: SeniorPlan; si: number }) {
  const taken = useTakenAll();
  const s = plan.semesters[si];
  const other = plan.main === 'industry' ? 'grad' : 'industry';
  // 다른 선배의 추천: 바꿔 넣은 것은 무엇 대신인지 같이, 더한 것은 이름만
  const others: { r: Ref; instead?: string }[] = [...s.items.flatMap((i) => (i.alt ? [{ r: i.alt, instead: i.name }] : [])), ...(s.otherOnly ?? []).map((r) => ({ r }))];
  const before = new Set([...taken, ...plan.semesters.slice(0, si).flatMap((x) => x.items.map((i) => i.id))]);
  const names = (list: { name: string }[]) => list.map((i) => i.name).join(', ');
  const picks = s.items.filter((i) => i.kind === 'course' && !i.fills);
  const fills = names(s.items.filter((i) => i.fills));
  const acts = names(s.items.filter((i) => i.kind === 'activity'));
  return (
    <article className="so-card">
      <p className="so-term">{s.label}</p>
      <h2>{s.title}</h2>
      {(picks.length > 0 || fills) && (
        <section className="so-box course">
          <h3>교과</h3>
          {picks.length > 0 && (
            <ul>
              {picks.map((it) => {
                const miss = (COURSE_BY_ID[it.id]?.pre ?? []).filter((id) => !before.has(id)).map((id) => COURSE_BY_ID[id]?.name ?? id);
                return (
                  <li key={it.key}>
                    <b>{it.name}</b>
                    <p>{brief(placementOf(plan, si, it, taken).text, !!it.whyNow)}</p>
                    {miss.length > 0 && <small>아직 안 들은 선이수: {miss.join(', ')}</small>}
                  </li>
                );
              })}
            </ul>
          )}
          {fills && (
            <p className="so-fill">
              <small>졸업요건을 채우는 과목</small>
              {fills}
            </p>
          )}
        </section>
      )}
      {acts && (
        <section className="so-box">
          <h3>비교과</h3>
          <b>{acts}</b>
        </section>
      )}
      {others.length > 0 && (
        <section className="so-alt">
          <p>
            <Avatar persona={other} size={24} />
            {SENIORS[other].name}라면?
          </p>
          <ul>
            {others.map(({ r, instead }) => (
              <li key={r.id}>
                <b>{r.name}</b>
                {instead && <small>{instead} 대신</small>}
                <p>{brief(r.why, plan.source === 'ai')}</p>
              </li>
            ))}
          </ul>
        </section>
      )}
    </article>
  );
}

// 채팅이나 과목 상세에 다녀와도 보던 학기로 돌아오게 기억한다
const keep = { page: 0 };

/** 15 선배가 추천하는 학기 계획 — 위는 학기 한눈 보기, 아래는 그 학기의 배치 이유 */
export default function SeniorOverview() {
  const nav = useNavigate();
  const plan = useApp((s) => s.plan)!;
  const ai = useApp((s) => s.ai);
  const saved = useApp((s) => s.saved);
  const [page, setPage] = useState(() => Math.min(keep.page, Math.max(0, plan.semesters.length - 1)));
  keep.page = page;
  const first = useRef(true);
  const missing = missingDetails(ai);
  const row = useRef<HTMLDivElement>(null);
  const fromScroll = useRef(false);

  const step = () => {
    const [a, b] = Array.from(row.current?.children ?? []) as HTMLElement[];
    return b ? b.offsetLeft - a.offsetLeft : (a?.offsetWidth ?? 1);
  };
  // 위에서 학기를 누르면 카드도 그 학기로 넘긴다
  useLayoutEffect(() => {
    if (fromScroll.current) {
      fromScroll.current = false;
      return;
    }
    row.current?.scrollTo({ left: page * step(), behavior: first.current ? 'auto' : 'smooth' });
    first.current = false;
  }, [page]);

  return (
    <div className="so">
      <TopBar title="선배가 추천하는 학기 계획" wide />
      <Steps step={3} value={0.5} />
      <div className="so-map">
        <PlanMap plan={plan} page={page} onPage={setPage} />
        <Requirements plan={plan} />
      </div>
      {plan.source === 'ai' && missing.length > 0 && (
        <p className="so-wait">
          {ai?.error ? (
            <>
              학기별 이유 {missing.length}개를 아직 못 만들었어요.
              <button onClick={() => runAiPlan().catch(() => undefined)}>다시 시도</button>
            </>
          ) : (
            `학기별 이유를 쓰는 중이에요 (${(ai?.terms.length ?? 0) - missing.length}/${ai?.terms.length ?? 0})`
          )}
        </p>
      )}
      <div className="so-head">
        <img src={SENIORS[plan.main].face} alt="" />
        <b>{SENIORS[plan.main].name}가 이렇게 짠 이유</b>
      </div>
      <div
        className="so-row vt-deck"
        ref={row}
        onScroll={() => {
          const i = Math.max(0, Math.min(plan.semesters.length - 1, Math.round(row.current!.scrollLeft / step())));
          if (i !== page && Math.abs(row.current!.scrollLeft - i * step()) < 24) {
            fromScroll.current = true;
            setPage(i);
          }
        }}
      >
        {plan.semesters.map((s, i) => (
          <TermCard key={s.term} plan={plan} si={i} />
        ))}
      </div>
      {plan.semesters[page]?.offerNotice && <p className="so-note">{OFFER_UNCERTAIN_NOTICE}</p>}
      <Cta>
        <div className="so-go">
          <button className="btn vt-ask" onClick={() => morph(() => nav('/chat', { state: { vt: true, page } }))}>
            선배에게 묻기
          </button>
          {saved && samePlan(saved.plan, plan) ? (
            <button className="btn btn-primary" onClick={() => nav('/home')}>
              홈으로
            </button>
          ) : (
            <button
              className="btn btn-primary"
              onClick={() => {
                savePlan();
                nav('/done', { replace: true });
              }}
            >
              이 계획으로 저장
            </button>
          )}
        </div>
      </Cta>
    </div>
  );
}
