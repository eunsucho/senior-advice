import { ACTIVITIES, COURSE_BY_ID } from '../data/catalog';
import { JOBS, type Job } from '../data/jobs';
import { FIELDS, ROLES } from '../data/profiles';
import type { Role } from '../data/survey';
import type { Result } from '../logic/scoring';

/** 관심 분야의 직무를 같은 칸(하는 일 · 먼저 들을 과목 · 해 볼 활동)으로 비교한다. 내 답과 가까운 순서로 놓는다 */
export function JobCards({ r }: { r: Result }) {
  const j = JOBS[r.field];
  const roles = [r.role1, ...(['P', 'U', 'K'] as Role[]).filter((x) => x !== r.role1)];
  const cards: { job: Job; tag?: string }[] =
    r.car === 'J'
      ? [...roles.map((x, i) => ({ job: j.work[x], tag: i === 0 ? `${ROLES[x].name}을 고른 나와 가장 가까워요` : undefined })), { job: j.workAlt, tag: '공부를 더 하면' }]
      : [...j.research.map((job, i) => ({ job, tag: i === 0 ? '대학원에 가까운 나에게' : undefined })), { job: j.researchAlt, tag: '공부한 뒤 취업하면' }, { job: j.work[r.role1], tag: '바로 취업하면' }];
  // 이 분야에서 바로 해 볼 수 있는 활동. 분야 활동이 없으면 진로에 맞는 활동
  const acts = [
    ...ACTIVITIES.filter((a) => a.field === r.field),
    ...ACTIVITIES.filter((a) => !a.field && a.jg === r.car && !a.kind.includes('졸업 요건')),
  ];
  return (
    <section className="jc">
      <h2 className="h3">{FIELDS[r.field].name}에서 하는 일</h2>
      <p className="tk-sub">옆으로 넘기며 비교해 보세요.</p>
      <div className="jc-row">
        {cards.map(({ job, tag }, i) => (
          <article key={job.name} className={i === 0 ? 'mine' : ''}>
            <p className="jc-tag">{tag ?? ' '}</p>
            <h3>{job.name}</h3>
            <p className="jc-desc">{job.desc}</p>
            <dl className="fg">
              <dt>시작하는 때</dt>
              <dd>{job.degree}</dd>
              <dt>먼저 들을 과목</dt>
              <dd>{job.courses.map((id) => COURSE_BY_ID[id]?.name).filter(Boolean).join(', ')}</dd>
              <dt>해 볼 활동</dt>
              <dd>{acts[i % acts.length]?.name ?? "추천 활동은 비교과 화면에서 확인해 주세요."}</dd>
            </dl>
          </article>
        ))}
      </div>
    </section>
  );
}
