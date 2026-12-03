import React from 'react';
import ReactDOM from 'react-dom/client';
import { HashRouter } from 'react-router-dom';
import App from './App';
import { ensureSession, startSync } from './lib/supabase';
import './styles.css';
import './key.css';
import './opener.css';
import { readNowParam } from './lib/term';
import { setState } from './state/store';

// 시연용: 주소에 ?motion=1 을 붙이면 OS의 '동작 줄이기' 설정과 관계없이 모션을 켠다 (?motion=0 으로 해제)
try {
  const m = new URLSearchParams(location.search).get('motion');
  if (m === '1') localStorage.setItem('sw-mbti:motion', '1');
  if (m === '0') localStorage.removeItem('sw-mbti:motion');
  if (localStorage.getItem('sw-mbti:motion') === '1') document.documentElement.classList.add('motion-ok');
  readNowParam();
  // 테스트 진행용: 참가자 코드는 화면에서 묻지 않고 주소로 받는다 (?p=P01)
  const code = new URLSearchParams(location.search).get('p');
  if (code) setState({ participantCode: code.trim().toUpperCase().slice(0, 20) });
} catch {
  /* 저장소를 못 쓰면 OS 설정을 따른다 */
}

startSync();
ensureSession();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {/* GitHub Pages는 서버가 없어서 새로고침해도 404가 안 나도록 #/주소를 쓴다 */}
    <HashRouter>
      <App />
    </HashRouter>
  </React.StrictMode>,
);
