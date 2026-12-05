import { Navigate, useNavigate } from 'react-router-dom';
import { Cta, Steps, TopBar } from '../components/ui';
import { TYPES } from '../data/profiles';
import { useApp } from '../state/store';

/** 계획을 저장한 뒤 한 번 보이는 끝 화면 */
export default function Done() {
  const nav = useNavigate();
  const r = useApp((s) => s.result)!;
  const saved = useApp((s) => s.saved);
  if (!saved) return <Navigate to="/seniors" replace />;
  const t = TYPES[r.type];
  return (
    <div className="screen flush dn">
      <TopBar back={false} />
      <Steps step={3} />
      <div className="dn-body">
        <img src={`img/${t.code}.webp`} alt={t.name} />
        <h1 className="h1">학기 계획이 완성됐어요</h1>
        <p>홈에서 이번 학기에 할 것부터 확인해 보세요.</p>
      </div>
      <Cta>
        <button className="btn btn-primary" onClick={() => nav('/home', { replace: true })}>
          홈으로 가기
        </button>
      </Cta>
    </div>
  );
}
