import type React from 'react';
import { useEffect, useState } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { Cta, Icon, TopBar } from '../components/ui';
import { googleEnabled, LIVE, signInWithGoogle, signInWithPassword, signUpWithEmail } from '../lib/supabase';
import { useApp } from '../state/store';

type Mode = 'pick' | 'signup' | 'login' | 'confirm';

function Field({ label, error, ...p }: React.InputHTMLAttributes<HTMLInputElement> & { label: string; error?: string | null }) {
  return (
    <label className="fld">
      <span className="fld-l">{label}</span>
      <input className={error ? 'bad' : ''} {...p} />
      {error && <span className="fld-e">{error}</span>}
    </label>
  );
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** 02 회원가입 · 로그인 (필수) — 가입해야 검사와 플랜을 계정에 저장할 수 있다 */
export default function Login() {
  const nav = useNavigate();
  const [sp] = useSearchParams();
  const next = sp.get('next') ?? '/onboard/grade';
  const user = useApp((s) => s.user);
  const [mode, setMode] = useState<Mode>((sp.get('mode') as Mode) ?? 'pick');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [agree, setAgree] = useState(false);
  const [touched, setTouched] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [google, setGoogle] = useState(!LIVE);
  useEffect(() => {
    if (LIVE) void googleEnabled().then(setGoogle);
  }, []);

  if (user && mode !== 'confirm') return <Navigate to={next} replace />;

  const e = {
    name: !name.trim() ? '이름을 적어 주세요' : name.trim().length > 20 ? '20자 안으로 적어 주세요' : null,
    email: !EMAIL.test(email.trim()) ? '이메일 형식을 확인해 주세요' : null,
    pw: pw.length < 8 ? '8자 이상으로 정해 주세요' : null,
    pw2: pw2 !== pw ? '비밀번호가 서로 달라요' : null,
  };
  const signupOk = !e.name && !e.email && !e.pw && !e.pw2 && agree;
  const loginOk = !e.email && pw.length > 0;

  const submit = async () => {
    setTouched(true);
    setErr(null);
    if (mode === 'signup' && !signupOk) return;
    if (mode === 'login' && !loginOk) return;
    setBusy(true);
    const r = mode === 'signup' ? await signUpWithEmail(name.trim(), email.trim(), pw) : await signInWithPassword(email.trim(), pw);
    setBusy(false);
    if (r === 'confirm') setMode('confirm');
    else if (r) setErr(r);
    else nav(next, { replace: true });
  };

  const back = mode === 'pick' ? undefined : () => (mode === 'confirm' ? setMode('login') : setMode('pick'));

  return (
    <div className="screen flush">
      <TopBar onBack={back} />
      <div className="screen">
        {mode === 'pick' && (
          <>
            <img src="img/intro-char.webp" alt="" style={{ width: 170, margin: '12px auto 0' }} />
            <h1 className="h1" style={{ marginTop: 28 }}>{'선배의 조언을 시작하려면\n가입해 주세요'}</h1>
            <p style={{ marginTop: 14, fontSize: 15, lineHeight: 1.6 }}>
              가입하면 검사 결과와 선배와 만든 플랜을
              <br />
              언제든 다시 볼 수 있어요.
            </p>
          </>
        )}

        {(mode === 'signup' || mode === 'login') && (
          <>
            <h1 className="h1" style={{ marginTop: 20 }}>{mode === 'signup' ? '회원가입' : '로그인'}</h1>
            <form
              className="auth-form"
              onSubmit={(ev) => {
                ev.preventDefault();
                submit();
              }}
            >
              {mode === 'signup' && (
                <Field label="이름" autoComplete="name" placeholder="선배가 부를 이름" value={name} onChange={(ev) => setName(ev.target.value)} error={touched ? e.name : null} />
              )}
              <Field label="이메일" type="email" inputMode="email" autoComplete="email" placeholder="name@skku.edu" value={email} onChange={(ev) => setEmail(ev.target.value)} error={touched ? e.email : null} />
              <Field
                label="비밀번호"
                type="password"
                autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                placeholder={mode === 'signup' ? '8자 이상' : ''}
                value={pw}
                onChange={(ev) => setPw(ev.target.value)}
                error={touched && mode === 'signup' ? e.pw : null}
              />
              {mode === 'signup' && (
                <>
                  <Field label="비밀번호 확인" type="password" autoComplete="new-password" value={pw2} onChange={(ev) => setPw2(ev.target.value)} error={touched ? e.pw2 : null} />
                  <button type="button" className={`agree${agree ? ' on' : ''}`} onClick={() => setAgree((v) => !v)} aria-pressed={agree}>
                    <span className="box">{agree && Icon.check('#fff', 12)}</span>
                    <span>
                      <b>[필수]</b> 검사 응답·이수 과목을 추천에 쓰는 데 동의해요
                    </span>
                  </button>
                  {touched && !agree && <span className="fld-e">동의해야 가입할 수 있어요</span>}
                </>
              )}
              {err && <p className="auth-err">{err}</p>}
              <button type="submit" hidden />
            </form>
          </>
        )}

        {mode === 'confirm' && (
          <>
            <h1 className="h1" style={{ marginTop: 20 }}>{'메일함을\n확인해 주세요'}</h1>
            <p className="card card-pad" style={{ marginTop: 20, fontSize: 15, lineHeight: 1.6 }}>
              <b>{email}</b>로 가입 확인 메일을 보냈어요. 메일의 링크를 누르면 가입이 끝나요.
            </p>
          </>
        )}

        <Cta flush>
          {mode === 'pick' && (
            <>
              {google && (
                <>
                  <button className="btn btn-primary" onClick={() => signInWithGoogle().then(() => !LIVE && nav(next, { replace: true }))}>
                    학교 계정으로 시작하기
                  </button>
                  <div style={{ height: 10 }} />
                </>
              )}
              <button className={`btn ${google ? 'btn-white' : 'btn-primary'}`} onClick={() => setMode('signup')}>
                이메일로 가입하기
              </button>
              <button className="btn-link" onClick={() => setMode('login')}>
                이미 계정이 있어요
              </button>
            </>
          )}
          {mode === 'signup' && (
            <>
              <button className="btn btn-primary" disabled={busy} onClick={submit}>
                {busy ? '가입하는 중…' : '가입하기'}
              </button>
              <button className="btn-link" onClick={() => setMode('login')}>
                이미 계정이 있어요
              </button>
            </>
          )}
          {mode === 'login' && (
            <>
              <button className="btn btn-primary" disabled={busy} onClick={submit}>
                {busy ? '로그인하는 중…' : '로그인'}
              </button>
              <button className="btn-link" onClick={() => setMode('signup')}>
                처음이에요 · 회원가입
              </button>
            </>
          )}
          {mode === 'confirm' && (
            <button className="btn btn-primary" onClick={() => setMode('login')}>
              확인했어요 · 로그인
            </button>
          )}
        </Cta>
      </div>
    </div>
  );
}
