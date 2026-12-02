import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { seniorSteps } from '../components/LoadScenes';
import { hold, SceneLoop } from '../components/SceneLoop';
import { AI_ENABLED, hasAiPlan, refreshLikes, runAiPlan } from '../lib/aiPlan';
import { applyLikes } from '../logic/plan';
import { makePlan } from '../logic/rulePlan';
import { getState, setState, useApp } from '../state/store';

/** 14 선배 준비 로딩. 장면을 적어도 한 바퀴 보여 주고, 플랜이 준비될 때까지 되풀이한다.
 *  - 데모 모드(Supabase 미설정): 규칙 엔진이 바로 플랜을 고른다.
 *  - 라이브 모드: AI 추천을 단계별로 부르고, 실패하면 안내와 다시 시도 버튼을 보여 준다 (규칙 엔진으로 몰래 대체하지 않는다). */
export default function SeniorLoading() {
  const nav = useNavigate();
  const [lap, setLap] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [sec, setSec] = useState(0);
  // 결과 화면에서 먼저 시작한 실행을 이어받기도 하므로, 진행은 실행기의 신호가 아니라 저장된 상태로 안다
  const ready = useApp((s) => (AI_ENABLED ? hasAiPlan() : !!s.plan));
  const main = useApp((s) => (s.result?.car === 'G' ? 'grad' : 'industry'));

  // 규칙 엔진 (데모 모드)
  useEffect(() => {
    if (AI_ENABLED) return;
    const s = getState();
    if (s.result && (!s.plan || s.changes.length === 0)) setState({ plan: applyLikes(makePlan(), s.likedActs), changes: [] });
  }, []);

  // AI 추천 (라이브 모드). 실행기는 모듈 전역이라 화면이 다시 그려져도 한 번만 돈다.
  useEffect(() => {
    if (!AI_ENABLED) return;
    setError(null);
    if (hasAiPlan()) refreshLikes();
    setSec(0);
    let alive = true;
    runAiPlan().then(
      () => { if (alive && !hasAiPlan()) setError('추천 결과를 만들지 못했어요. 다시 시도해 주세요.'); },
      (e: Error) => { if (alive && !hasAiPlan()) setError(e.message); },
    );
    const clock = window.setInterval(() => setSec((n) => n + 1), 1000);
    return () => { alive = false; window.clearInterval(clock); };
  }, [attempt]);

  useEffect(() => {
    if (ready && lap && !hold.on) nav('/seniors', { replace: true });
  }, [ready, lap, nav]);

  if (error)
    return (
      <div className="ld">
        <h1 className="ld-title">선배가 아직 준비를 못 했어요</h1>
        <p className="ld-step">{error}</p>
        <p className="ld-note">끝난 단계는 저장돼 있어서, 다시 시도하면 이어서 해요.</p>
        <button className="btn btn-primary" style={{ marginTop: 24 }} onClick={() => setAttempt((n) => n + 1)}>
          다시 시도
        </button>
      </div>
    );

  return (
    <SceneLoop
      steps={seniorSteps(main)}
      title="학기 플랜을 준비하고 있어요"
      note={ready ? undefined : sec < 60 ? '1분쯤 걸려요' : `평소보다 오래 걸리고 있어요 (${Math.floor(sec / 60)}분 ${sec % 60}초)`}
      onLap={() => setLap(true)}
    />
  );
}
