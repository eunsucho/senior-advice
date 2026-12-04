import type React from 'react';
import type { ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { SENIORS, type Persona } from '../data/profiles';

export const Icon = {
  back: (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none"><path d="M15 5l-7 7 7 7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
  ),
  chev: (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none"><path d="m9 6 6 6-6 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
  ),
  down: (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none"><path d="m6 9 6 6 6-6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
  ),
  check: (c = '#fff', s = 14) => (
    <svg width={s} height={s} viewBox="0 0 24 24" fill="none"><path d="m5 12.5 4.5 4.5L19 7.5" stroke={c} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /></svg>
  ),
  send: (c = '#8A8E99') => (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none"><path d="M12 19V5m0 0-6 6m6-6 6 6" stroke={c} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>
  ),
  chat: (c = '#fff') => (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v8a2.5 2.5 0 0 1-2.5 2.5H10l-4.5 4v-4A1.5 1.5 0 0 1 4 14.5z" stroke={c} strokeWidth="1.8" strokeLinejoin="round" /></svg>
  ),
  swap: (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none"><path d="M7 7h12m0 0-3-3m3 3-3 3M17 17H5m0 0 3 3m-3-3 3-3" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
  ),
  close: (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none"><path d="M6 6l12 12M18 6 6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
  ),
};

export function TopBar({ title, right, back = true, backIcon = Icon.back, onBack, rightInk, transparent, wide, bg }: { backIcon?: ReactNode; title?: ReactNode; right?: ReactNode; back?: boolean; onBack?: () => void; rightInk?: boolean; transparent?: boolean; wide?: boolean; bg?: string }) {
  const nav = useNavigate();
  return (
    <header className={`topbar${transparent ? ' transparent' : ''}${wide ? ' wide' : ''}`} style={bg ? { background: bg } : undefined}>
      {back ? (
        <button className="icon-btn" aria-label="뒤로" onClick={onBack ?? (() => nav(-1))}>
          {backIcon}
        </button>
      ) : (
        <span />
      )}
      <div className="title">{title}</div>
      <div className={`right${rightInk ? ' ink' : ''}`}>{right}</div>
    </header>
  );
}

const STEPS = ['기본 정보', '검사', '추천', '내 계획'];

/** 처음부터 계획을 저장할 때까지 어디쯤인지. step 은 0부터, value 는 그 단계 안에서 온 만큼(0~1) */
export function Steps({ step, value = 1, bg }: { step: number; value?: number; bg?: string }) {
  return (
    <ol className="stp" style={bg ? { background: bg } : undefined} aria-label={`${STEPS.length}단계 중 ${step + 1}단계`}>
      {STEPS.map((name, i) => (
        <li key={name} className={i === step ? 'on' : i < step ? 'done' : ''} aria-current={i === step ? 'step' : undefined}>
          <i>
            <b style={{ width: `${i < step ? 100 : i > step ? 0 : Math.max(8, Math.min(100, value * 100))}%` }} />
          </i>
          {name}
        </li>
      ))}
    </ol>
  );
}

/** 선배 얼굴만 동그랗게 */
export function Avatar({ persona, size = 22 }: { persona: Persona; size?: number }) {
  return (
    <span className="avatar" style={{ width: size, height: size }}>
      <img src={SENIORS[persona].face} alt="" />
    </span>
  );
}

/** 선배 상반신 */
export function Upper({ persona, height, style }: { persona: Persona; height: number; style?: React.CSSProperties }) {
  // 상반신 이미지는 머리 위 곱슬이 잘려 있어서, 전신 이미지를 위쪽만 보이게 자른다 (전신 170×520 · 상반신 비율 170×292)
  const w = Math.round((height * 170) / 292);
  return (
    <span role="img" aria-label={SENIORS[persona].name} style={{ display: 'block', width: w, height, overflow: 'hidden', flex: 'none', ...style }}>
      {/* .guide img · .thinking img 같은 부모 규칙이 안쪽 이미지를 밀지 않도록 여백·크기를 직접 고정 */}
      <img src={SENIORS[persona].img} alt="" style={{ width: w, height: 'auto', maxWidth: 'none', margin: 0, display: 'block', alignSelf: 'auto' }} />
    </span>
  );
}

export function BranchLine() {
  return (
    <svg width="24" height="34" viewBox="0 0 24 34" fill="none" aria-hidden>
      <path d="M2 0v16a10 10 0 0 0 10 10h10" stroke="#8A8E99" strokeWidth="2" strokeDasharray="4 4" strokeLinecap="round" />
    </svg>
  );
}

export function Sheet({ children, onClose }: { children: ReactNode; onClose?: () => void }) {
  return (
    <div className="scrim" onClick={onClose}>
      <div className="bsheet" onClick={(e) => e.stopPropagation()} role="dialog">
        <div className="handle" style={{ marginTop: 0 }} />
        {children}
      </div>
    </div>
  );
}

export function Cta({ children, flush }: { children: ReactNode; flush?: boolean }) {
  return <div className={`cta${flush ? ' flush-x' : ''}`}>{children}</div>;
}
