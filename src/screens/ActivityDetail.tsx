import { useNavigate, useParams } from 'react-router-dom';
import { Heart } from '../abtest/Variants';
import { Icon } from '../components/ui';
import { ACT_CATS, ACTIVITY_BY_ID, actDue, actTags, REQ_ACTS, type Activity } from '../data/catalog';
import { FIELDS } from '../data/profiles';
import '../detail.css';
import { today } from '../lib/term';
import { reactAct, useApp } from '../state/store';

/** 이 활동이 어떤 사람에게 맞는지. 카탈로그에 적힌 유형·진로·분야만 말한다 */
const fitOf = (a: Activity) => [
  ...(a.ms ? [a.ms === 'M' ? '문제를 직접 찾고 정하는 걸 좋아하는 사람' : '주어진 문제를 끝까지 푸는 걸 좋아하는 사람'] : []),
  ...(a.jg ? [a.jg === 'J' ? '취업을 생각하는 사람' : '대학원을 생각하는 사람'] : []),
  ...(a.field && a.field in FIELDS ? [`${FIELDS[a.field as keyof typeof FIELDS].name} 분야에 관심 있는 사람`] : []),
];

/** 비교과 상세. 공고 주소(url)가 있으면 아래 버튼으로 연다 */
export default function ActivityDetail() {
  const { id = '' } = useParams();
  const nav = useNavigate();
  const a = ACTIVITY_BY_ID[id];
  const liked = useApp((s) => s.likedActs.includes(id));
  if (!a)
    return (
      <div className="dt">
        <p className="dt-empty">활동을 찾지 못했어요.</p>
      </div>
    );
  const cat = ACT_CATS.find((c) => c.id === a.cat)!;
  const tags = actTags(a, today());
  const fit = fitOf(a);
  const req = a.tags.includes('졸업 요건') ? REQ_ACTS.find((x) => x.id === (a.cat === 'intern' ? 'req_intern' : 'req_sanhak')) : undefined;
  const size = tags.includes('팀') ? '팀' : tags.includes('혼자 가능') ? '혼자 가능' : undefined;

  return (
    <div className="dt">
      <header className="dt-hero act" style={{ viewTransitionName: 'course-hero' }}>
        <button className="dt-back" aria-label="뒤로" onClick={() => nav(-1)}>
          {Icon.back}
        </button>
        <img src={`img/act/${a.cat}.webp`} alt="" />
      </header>
      <div className="dt-sheet bar">
        <button className={`dt-like${liked ? ' on' : ''}`} aria-pressed={liked} aria-label={`${a.name} 좋아요`} onClick={() => reactAct(id, liked ? null : 'like')}>
          <Heart on={liked} size={24} />
        </button>
        <h1>{a.name}</h1>
        <p className="dt-tags">
          <span className="key">{cat.name}</span>
          {tags.map((t) => (
            <span key={t}>{t}</span>
          ))}
        </p>
        <section>
          <p>{a.why}</p>
          <dl className="dt-facts">
            <div>
              <dt>{a.deadline ? '마감' : '시기'}</dt>
              <dd>{actDue(a)}</dd>
            </div>
            {size && (
              <div>
                <dt>인원</dt>
                <dd>{size}</dd>
              </div>
            )}
          </dl>
        </section>
        {fit.length > 0 && (
          <section>
            <h2>이런 사람에게 맞아요</h2>
            {fit.map((f) => (
              <p key={f}>{f}</p>
            ))}
          </section>
        )}
        {req && (
          <section>
            <h2>졸업 요건 {req.name}</h2>
            <p>{req.desc}</p>
          </section>
        )}
      </div>
      <div className="dt-bar">
        {a.url ? (
          <a className="btn btn-primary" href={a.url} target="_blank" rel="noopener noreferrer">
            {a.deadline ? '모집 공고 보기' : '사이트 열기'}
          </a>
        ) : (
          <p>아직 등록된 공고 링크가 없어요</p>
        )}
      </div>
    </div>
  );
}
