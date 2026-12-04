import { useSyncExternalStore } from 'react';
import { getSyncError, resync, subscribeSyncError } from './lib/supabase';
import { Navigate, Route, Routes, useLocation, useNavigationType } from 'react-router-dom';
import { TAB_PATHS, useShownLocation } from './lib/nav';
import { useApp } from './state/store';
import Intro from './screens/Intro';
import Login from './screens/Login';
import Grade from './screens/Grade';
import Taken, { TakenActivities } from './screens/Taken';
import { SurveyApproach, SurveyCareer } from './screens/SurveyScale';
import SurveyField, { SurveySubField } from './screens/SurveyField';
import SurveyRole from './screens/SurveyRole';
import Analyzing from './screens/Analyzing';
import ResultScreen from './screens/Result';
import CourseGuide from './screens/CourseGuide';
import ActivityGuide from './screens/ActivityGuide';
import ActivityDetail from './screens/ActivityDetail';
import CourseDetail from './screens/CourseDetail';
import SeniorLoading from './screens/SeniorLoading';
import SeniorOverview from './screens/SeniorOverview';
import Chat from './screens/Chat';
import Done from './screens/Done';
import Home, { MyPage, PlanTab, TabBar } from './screens/Home';

/** 회원가입은 필수: 로그인하지 않았으면 가입·로그인 화면으로 보낸다 */
function Auth({ children }: { children: JSX.Element }) {
  const user = useApp((s) => s.user);
  const { pathname } = useLocation();
  if (!user) return <Navigate to={`/login?next=${encodeURIComponent(pathname)}`} replace />;
  return children;
}

/** 앞 단계 결과가 없으면 처음으로 보낸다 */
function Need({ result, plan, children }: { result?: boolean; plan?: boolean; children: JSX.Element }) {
  const r = useApp((s) => s.result);
  const p = useApp((s) => s.plan);
  if (result && !r) return <Navigate to="/" replace />;
  if (plan && !p) return <Navigate to="/guide/activities" replace />;
  return children;
}

export default function App() {
  const syncError = useSyncExternalStore(subscribeSyncError, getSyncError);
  const user = useApp((s) => s.user);
  // 화면 전환은 lib/nav.ts 가 맡는다. 하단 탭은 화면 밖에 두어 탭을 옮겨도 움직이지 않는다
  const location = useShownLocation(useLocation(), useNavigationType());
  return (
    <div className="app">
      {syncError && (
        <aside role="alert" style={{ padding: '12px 16px', background: '#fff3e0', color: '#794300', fontSize: 14 }}>
          {syncError}{' '}
          {user && <button className="btn-link" onClick={() => void resync()}>다시 시도</button>}
        </aside>
      )}
      <div key={location.pathname} className="route">
      <Routes location={location}>
        <Route path="/" element={<Intro />} />
        <Route path="/intro" element={<Intro replay />} />
        <Route path="/login" element={<Login />} />
        <Route path="/onboard/grade" element={<Auth><Grade /></Auth>} />
        <Route path="/onboard/taken" element={<Auth><Taken /></Auth>} />
        <Route path="/onboard/activities" element={<Auth><TakenActivities /></Auth>} />
        <Route path="/survey/approach" element={<Auth><SurveyApproach /></Auth>} />
        <Route path="/survey/field" element={<Auth><SurveyField /></Auth>} />
        <Route path="/survey/subfield" element={<Auth><SurveySubField /></Auth>} />
        <Route path="/survey/career" element={<Auth><SurveyCareer /></Auth>} />
        <Route path="/survey/role/:q" element={<Auth><SurveyRole /></Auth>} />
        <Route path="/analyzing" element={<Auth><Analyzing /></Auth>} />
        <Route path="/result" element={<Auth><Need result><ResultScreen /></Need></Auth>} />
        <Route path="/guide/courses" element={<Auth><Need result><CourseGuide /></Need></Auth>} />
        <Route path="/course/:id" element={<Auth><CourseDetail /></Auth>} />
        <Route path="/guide/activities" element={<Auth><Need result><ActivityGuide /></Need></Auth>} />
        <Route path="/activity/:id" element={<Auth><ActivityDetail /></Auth>} />
        <Route path="/seniors/loading" element={<Auth><Need result><SeniorLoading /></Need></Auth>} />
        <Route path="/seniors" element={<Auth><Need result plan><SeniorOverview /></Need></Auth>} />
        <Route path="/done" element={<Auth><Need result plan><Done /></Need></Auth>} />
        <Route path="/chat" element={<Auth><Need result plan><Chat /></Need></Auth>} />
        <Route path="/home" element={<Auth><Need result plan><Home /></Need></Auth>} />
        <Route path="/plan" element={<Auth><Need result plan><PlanTab /></Need></Auth>} />
        <Route path="/me" element={<Auth><MyPage /></Auth>} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      </div>
      {TAB_PATHS.includes(location.pathname) && <TabBar path={location.pathname} />}
    </div>
  );
}
