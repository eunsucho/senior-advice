import { useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { PlanMap } from '../components/PlanMap';
import { Cta, Icon, TopBar, Upper } from '../components/ui';
import { ACTIVITY_BY_ID, finishedReqs } from '../data/catalog';
import { getGraduationRequirement } from '../data/graduation';
import { SENIORS } from '../data/profiles';
import { missingDetails, runAiPlan } from '../lib/aiPlan';
import { placementOf } from '../logic/placement';
import { axisAt } from '../logic/scoring';
import { gradStatus, OFFER_UNCERTAIN_NOTICE, type SeniorPlan } from '../logic/plan';
import { useApp } from '../state/store';

/** 화면 전환을 View Transition으로 이어 붙인다 (지원 안 하는 브라우저는 그냥 이동) */
export function morph(go: () => void) {
  const d = document as Document & { startViewTransition?: (cb: () => void) => unknown };
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches && !document.documentElement.classList.contains('motion-ok');
  if (!d.startViewTransition || reduce) return go();
  d.startViewTransition(() => flushSync(go));
}

/** 내 축 하나: 양 끝 사이에서 내가 어디쯤인지 */
function Axis({ left, right, sum, plus }: { left: string; right: string; sum: number; plus: boolean }) {
  return (
    <div className="so-axis" role="img" aria-label={`${left}, ${right} 사이, ${plus ? left : right} 쪽`}>
      <span className={plus ? 'on' : ''}>{left}</span>
      <div>
        <i style={{ left: `${50 - (axisAt(sum, plus) / 10) * 46}%` }} />
      </div>
      <span className={plus ? '' : 'on'}>{right}</span>
    </div>
  );
}

/** 다른 선배라면 이 학기를 어떻게 다르게 보낼지 */
function Other({ plan, si }: { plan: SeniorPlan; si: number }) {
  const s = plan.semesters[si];
  const other = SENIORS[plan.main === 'industry' ? 'grad' : 'industry'];
  const swaps = s.items.filter((i) => i.alt);
  const more = s.otherOnly ?? [];
  return (
    <div className="so-other">
      <img src={other.face} alt="" />
      <div>
        <h3>{other.name}라면?</h3>
        {swaps.map((i) => (
          <p key={i.key}>
            {i.name} 대신 <b>{i.alt!.name}</b>
            <small>{i.alt!.why}</small>
          </p>
        ))}
        {more.map((a) => (
          <p key={a.id}>
            <b>{a.name}</b>도 함께
            <small>{a.why}</small>
          </p>
        ))}
        {!swaps.length && !more.length && <p>이 학기는 똑같이 골라요.</p>}
      </div>
    </div>
  );
}

/** 이 계획대로 들었을 때 전공 졸업요건이 얼마나 차는지 */
function Requirements({ plan }: { plan: SeniorPlan }) {
  const taken = useApp((s) => s.taken);
  const doneActs = useApp((s) => s.doneActs);
  const entryYear = useApp((s) => s.profile?.entryYear ?? 24);
  const items = plan.semesters.flatMap((s) => s.items);
  const g = gradStatus([...taken, ...items.filter((i) => i.kind === 'course').map((i) => i.id)], entryYear);
  const done = finishedReqs(taken, doneActs).map((id) => ACTIVITY_BY_ID[id].cat);
  const act = (cat: 'intern' | 'industry') => ({ done: Number(done.includes(cat) || items.some((i) => ACTIVITY_BY_ID[i.id]?.cat === cat)), total: 1 });
  const rows = [
    { name: '기초필수', ...g.basics },
    { name: '전공코어', ...g.core },
    { name: '전공심화', ...g.adv },
    { name: '1만라인', ...g.tenK },
    ...(getGraduationRequirement(entryYear)?.internshipRequired ? [{ name: '인턴십', ...act('intern') }] : []),
    ...(entryYear >= 22 ? [{ name: '산학협력', ...act('industry') }] : []),
  ].filter((r) => r.total);
  const short = rows.filter((r) => r.done < r.total);
  return (
    <section className="so-req">
      <h1>{short.length ? `${short.map((r) => `${r.name} ${r.total - r.done}개`).join(', ')}가 더 필요해요` : '이대로 들으면 전공 졸업요건을 다 채워요'}</h1>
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
    </section>
  );
}

/** 한 학기 카드: 무엇인지보다 왜 이때인지를 쓴다 */
function TermCard({ plan, si }: { plan: SeniorPlan; si: number }) {
  const taken = useApp((s) => s.taken);
  const s = plan.semesters[si];
  return (
    <article className="so-card">
      <p className="so-term">
        {s.label}
        {si === 0 && <span>지금</span>}
      </p>
      <h2>{s.title}</h2>
      <ul>
        {s.items.map((it) => {
          const p = placementOf(plan, si, it, taken);
          return (
            <li key={it.key} className={it.kind}>
              <b>{it.name}</b>
              <p>{p.text}</p>
              {it.prereqNotice && <p className="so-note">{it.prereqNotice}</p>}
            </li>
          );
        })}
      </ul>
      <Other plan={plan} si={si} />
      {s.offerNotice && <p className="so-note">{OFFER_UNCERTAIN_NOTICE}</p>}
    </article>
  );
}

/** 15 선배가 추천하는 학기 계획 — 위는 학기 한눈 보기, 아래는 그 학기의 배치 이유 */
export default function SeniorOverview() {
  const nav = useNavigate();
  const plan = useApp((s) => s.plan)!;
  const r = useApp((s) => s.result)!;
  const ai = useApp((s) => s.ai);
  const [page, setPage] = useState(0);
  const [all, setAll] = useState(false);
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
    row.current?.scrollTo({ left: page * step(), behavior: 'smooth' });
  }, [page, all]);

  return (
    <div className="so">
      <TopBar title="선배가 추천하는 학기 계획" wide />
      <div className="so-map">
        <PlanMap plan={plan} page={page} onPage={setPage} />
        <Requirements plan={plan} />
        <div className="so-senior">
          <div className="so-me">
            <h1>나는 이쯤에 있어요</h1>
            <Axis left="취업" right="대학원" sum={r.carSum} plus={r.car === 'J'} />
            <Axis left="문제 정의" right="문제 해결" sum={r.appSum} plus={r.app === 'M'} />
          </div>
          <Upper persona={plan.main} height={112} />
        </div>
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
        <b>{SENIORS[plan.main].name}가 이렇게 놓은 이유</b>
        <button onClick={() => setAll((v) => !v)} aria-expanded={all}>
          {all ? '한 학기씩 보기' : '모두 펼치기'}
        </button>
      </div>
      {all ? (
        <div className="so-all">
          {plan.semesters.map((s, i) => (
            <TermCard key={s.term} plan={plan} si={i} />
          ))}
        </div>
      ) : (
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
      )}
      <Cta>
        <button className="btn btn-primary vt-ask" onClick={() => morph(() => nav('/chat', { state: { vt: true, page } }))}>
          {Icon.chat()} 선배에게 자세히 물어보기
        </button>
      </Cta>
    </div>
  );
}
