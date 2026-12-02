import { useRef, useState } from 'react';
import { TYPES, type TypeCode } from '../data/profiles';

const ORDER: TypeCode[] = ['JM', 'JS', 'GM', 'GS'];

/** 카드에 쓰는 한 줄 소개 */
const ONE_LINE: Record<TypeCode, string> = {
  JM: '불편한 점을 직접 찾아\n서비스로 만들어요',
  JS: '주어진 요구사항을\n빈틈없이 돌아가게 만들어요',
  GM: '아무도 묻지 않은 질문을\n연구 주제로 다듬어요',
  GS: '주어진 연구 문제를\n끝까지 파고들어요',
};

/** 결과 화면 아래 「4가지 유형」 — 옆으로 넘기는 카드. 내 유형이 맨 앞에 오고 테두리로 표시 */
export function TypeCards({ mine }: { mine: TypeCode }) {
  const list = [mine, ...ORDER.filter((c) => c !== mine)];
  const [page, setPage] = useState(0);
  const ref = useRef<HTMLDivElement>(null);

  return (
    <section className="types">
      <div className="types-head">
        <h2 className="h3">4가지 유형</h2>
        <span className="sub">옆으로 넘겨 보기</span>
      </div>
      <div
        className="types-pager"
        ref={ref}
        onScroll={(e) => {
          const el = e.currentTarget;
          const w = (el.firstElementChild as HTMLElement)?.offsetWidth ?? 1;
          setPage(Math.round(el.scrollLeft / (w + 12)));
        }}
      >
        {list.map((code) => {
          const t = TYPES[code];
          return (
            <article key={code} className={`type-card${code === mine ? ' mine' : ''}`}>
              <div className="type-art" style={{ background: t.heroBg }}>
                <img src={`img/${code}.webp`} alt="" />
              </div>
              <div className="type-name">
                <b>{t.name}</b>
                <span className="type-code" style={{ color: t.accent }}>{code}</span>
                {code === mine && <span className="type-mine">내 유형</span>}
              </div>
              <p className="type-axis">{t.axis}</p>
              <p className="type-one">{ONE_LINE[code]}</p>
              <p className="type-str">
                <b style={{ color: t.accent }}>강점</b>
                {t.strength.split('·')[0].trim()}
              </p>
            </article>
          );
        })}
      </div>
      <div className="dots">
        {list.map((c, i) => (
          <i key={c} className={i === page ? 'on' : ''} />
        ))}
      </div>
    </section>
  );
}
