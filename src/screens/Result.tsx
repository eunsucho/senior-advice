import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Cta, Steps, TopBar } from '../components/ui';
import { JobCards } from '../components/JobCards';
import { FIELD_GUIDE, subsOf } from '../data/fieldGuide';
import { FIELDS, ROLES, TYPES } from '../data/profiles';
import { SCENES } from '../data/survey';
import { AI_ENABLED, hasAiPlan, runAiPlan } from '../lib/aiPlan';
import { axisAt, LEVEL_NAME, neighborTypes } from '../logic/scoring';
import { TypeCards } from '../components/TypeCards';
import { useApp } from '../state/store';

/** 10 [1/3] 유형 결과 */
export default function ResultScreen() {
  const nav = useNavigate();
  const r = useApp((s) => s.result)!;
  const t = TYPES[r.type];
  const f = FIELDS[r.field];
  const picked = useApp((s) => s.answers.scenes);
  const subs = subsOf(r.tags, picked);
  const keywords = picked.map((id) => SCENES.find((s) => s.id === id)?.text).filter(Boolean);
  // 사분면 위치: 가로 = 취업(왼쪽)↔대학원(오른쪽), 세로 = 문제 정의(위)↔문제 해결(아래)
  const x = 50 - (axisAt(r.carSum, r.car === 'J') / 10) * 30;
  const y = 50 - (axisAt(r.appSum, r.app === 'M') / 10) * 30;
  const nb = neighborTypes(r);

  // 라이브 모드: 결과를 읽는 동안 AI 1차 선택을 미리 시작한다 (교과목 가이드·선배 플랜이 이어받는다)
  useEffect(() => {
    if (AI_ENABLED && !hasAiPlan()) runAiPlan().catch(() => undefined);
  }, [r.code]);

  return (
    <div className="screen flush">
      <TopBar title="검사 결과" bg={t.heroBg} />
      <Steps step={2} value={0.3} bg={t.heroBg} />
      <div style={{ background: t.heroBg }}>
        <div className="hero">
          <p style={{ color: t.accent, fontSize: 14, fontWeight: 500, marginTop: 6 }}>나의 SW 유형</p>
          <h1 style={{ fontSize: 46, fontWeight: 900, letterSpacing: '-0.02em', display: 'flex', alignItems: 'baseline', gap: 12, marginTop: 4 }}>
            {t.name}
            <span style={{ fontSize: 24, color: t.accent, fontWeight: 700 }}>{t.code}</span>
          </h1>
          <p style={{ fontSize: 14, marginTop: 8 }}>
            관심 분야 <b>{f.name}</b>
          </p>
          <div className="res-stage">
            <div className="quad" aria-label="내 위치">
              <span style={{ position: 'absolute', top: 8, left: 0, right: 0, textAlign: 'center' }}>문제 정의</span>
              <span style={{ position: 'absolute', bottom: 8, left: 0, right: 0, textAlign: 'center' }}>문제 해결</span>
              <span style={{ position: 'absolute', left: 8, top: '50%', transform: 'translateY(-50%)' }}>취업</span>
              <span style={{ position: 'absolute', right: 8, top: '50%', transform: 'translateY(-50%)' }}>대학원</span>
              <i className="vx" />
              <i className="hx" />
              <i className="pt" style={{ left: `${x}%`, top: `${y}%`, background: t.accent }} />
            </div>
            {/* 이름표를 점에 붙이면 축 이름을 가려서 그림 아래에 따로 적는다 */}
            <p className="pt-key">
              <i style={{ background: t.accent }} />
              나의 위치
            </p>
            <div className="res-char">
              <i className="char-shadow" />
              <img src={`img/${t.code}.webp`} alt={t.name} />
            </div>
          </div>
        </div>
      </div>

      <div className="screen" style={{ gap: 14, paddingTop: 22 }}>
        <section className="card card-pad" style={{ padding: 20 }}>
          <h2 className="h3">{t.name}는 어떤 유형인가요?</h2>
          <p className="why" style={{ marginTop: 12, color: 'var(--ink)', fontSize: 15, lineHeight: 1.7, wordBreak: 'keep-all' }}>{t.description}</p>
          {[['강점', t.strength], ['잘 맞는 활동', `${t.activities} · ${r.app === 'M' ? f.activityM : f.activityS}`], ['이렇게 해 보면 좋아요', t.tip]].map(([k, v]) => (
            <div key={k} style={{ marginTop: 16 }}>
              <div style={{ color: t.accent, fontSize: 13, fontWeight: 700 }}>{k}</div>
              <p style={{ fontSize: 15, marginTop: 4, lineHeight: 1.6, wordBreak: 'keep-all' }}>{v}</p>
            </div>
          ))}
        </section>

        <section className="card card-pad" style={{ padding: '4px 20px' }}>
          <div className="kv"><span className="sub" style={{ fontSize: 14 }}>진로</span><b>{r.car === 'J' ? '취업' : '대학원'} · {LEVEL_NAME[r.carLevel]}</b></div>
          <div className="kv"><span className="sub" style={{ fontSize: 14 }}>문제 접근</span><b>{r.app === 'M' ? '문제 정의형' : '문제 해결형'} · {LEVEL_NAME[r.appLevel]}</b></div>
          <div className="kv"><span className="sub" style={{ fontSize: 14 }}>분야</span><b>{f.name}{subs.length ? ` · ${subs.map((s) => s.text).join(', ')}` : ''}</b></div>
          {keywords.length > 0 && (
            <div className="kv"><span className="sub" style={{ fontSize: 14 }}>관심 키워드</span><b>{keywords.map((k, i) => `${i + 1}순위 ${k}`).join(' · ')}</b></div>
          )}
          <div className="kv"><span className="sub" style={{ fontSize: 14 }}>맡고 싶은 역할</span><b>{ROLES[r.role1].name}{r.role2 ? ` · ${ROLES[r.role2].name}` : ''}</b></div>
        </section>
        <button className="btn-link" style={{ textDecoration: 'underline', textUnderlineOffset: 3 }} onClick={() => nav('/survey/field', { state: { edit: true } })}>
          키워드 다시 고르기
        </button>

        {nb.length > 0 && (
          <section className="card card-pad" style={{ padding: 20 }}>
            <h2 className="h3" style={{ fontSize: 15 }}>두 성향이 균형을 이루고 있어요</h2>
            <p className="why" style={{ marginTop: 6 }}>
              {nb.map((c) => TYPES[c].name).join(', ')} 쪽 성향도 비슷하게 나왔어요. 두 선배의 조언을 둘 다 눈여겨보세요.
            </p>
          </section>
        )}

        <section className="card card-pad" style={{ padding: 20 }}>
          <h2 className="h3">{f.name}, 어떤 분야인가요?</h2>
          <p className="fg-what">{FIELD_GUIDE[r.field]}</p>
          {subs.length > 0 && (
            <dl className="fg">
              {subs.map((s) => (
                <div key={s.id}>
                  <dt>{s.text}</dt>
                  <dd>{s.guide}</dd>
                </div>
              ))}
            </dl>
          )}
        </section>

        <JobCards r={r} />

        <TypeCards mine={r.type} />
      </div>
      <Cta>
        <button className="btn btn-primary" onClick={() => nav('/guide/courses')}>
          다음: 추천 과목 보기
        </button>
      </Cta>
    </div>
  );
}
