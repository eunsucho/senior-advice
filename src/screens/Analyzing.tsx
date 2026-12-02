import { useEffect } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { analyzeSteps } from '../components/LoadScenes';
import { hold, SceneLoop, STEP_MS } from '../components/SceneLoop';
import { computeResult, isComplete } from '../logic/scoring';
import { getState, setState, useApp } from '../state/store';

/** 09 분석 중. 계산은 바로 끝나지만 결과를 볼 준비가 되도록 장면을 한 바퀴 보여 준다 */
export default function Analyzing() {
  const nav = useNavigate();
  const answers = useApp((s) => s.answers);
  const complete = isComplete(answers);

  useEffect(() => {
    if (!complete) return;
    setState({ result: computeResult(getState().answers), plan: null, ai: null, changes: [] });
    if (hold.on) return;
    const go = window.setTimeout(() => nav('/result', { replace: true }), STEP_MS * 2);
    return () => window.clearTimeout(go);
  }, [complete, nav]);

  if (!complete) return <Navigate to="/survey/approach" replace />;
  return <SceneLoop steps={analyzeSteps()} title="결과를 정리하고 있어요" />;
}
