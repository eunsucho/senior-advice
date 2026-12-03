// 추천 화면을 처음 열 때 잠깐 나오는 표지. 흰 화면에 문장이 타이핑되고 둘레에 메모지와 아이디어 아이콘이 하나씩 나온다.
import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { reduceMotion } from '../abtest/variant';

const FIRST = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
/** 한 글자를 치는 순서: 맞 → ㅁ, 마, 맞 */
const strokes = (ch: string) => {
  const c = ch.charCodeAt(0) - 0xac00;
  if (c < 0 || c > 11171) return [ch];
  const open = String.fromCharCode(0xac00 + c - (c % 28));
  return [FIRST[Math.floor(c / 588)], open, ...(c % 28 ? [ch] : [])];
};

const line = { fill: 'none', strokeWidth: 3, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
const ART = {
  memo: (
    <>
      <path d="M11 8h42a4 4 0 0 1 4 4v29L42 56H11a4 4 0 0 1-4-4V12a4 4 0 0 1 4-4z" fill="#ffe390" />
      <path d="M57 41 42 56V45a4 4 0 0 1 4-4z" fill="#f3c64f" />
      <path d="M18 22h28M18 32h20" stroke="#c4922a" {...line} />
    </>
  ),
  trophy: (
    <>
      <path d="M17 15H8c0 11 4 17 12 18M47 15h9c0 11-4 17-12 18" stroke="#f0b73a" {...line} strokeWidth={4} />
      <path d="M16 8h32v15c0 11-7 18-16 18S16 34 16 23z" fill="#ffd257" />
      <path d="M29 40h6v9h-6z" fill="#f0b73a" />
      <path d="M22 48h20a3 3 0 0 1 3 3v6H19v-6a3 3 0 0 1 3-3z" fill="#8f7bd1" />
      <path d="m32 15 2.600 5.200 5.700.8-4.100 4 1 5.700-5.200-2.700-5.200 2.700 1-5.700-4.100-4 5.700-.8z" fill="#fff" />
    </>
  ),
  flag: (
    <>
      <path d="M16 11c10-6 18 6 34 0-3 8-3 14 0 22-16 6-24-6-34 0z" fill="#ff9d8a" />
      <path d="M16 8v49" stroke="#8b93a7" {...line} strokeWidth={4} />
    </>
  ),
  cap: (
    <>
      <path d="M16 29v15c9 7 23 7 32 0V29z" fill="#5a6fc4" />
      <path d="M32 11 60 25 32 39 4 25z" fill="#7d92e6" />
      <path d="M32 25 54 29v16" stroke="#f3b51f" {...line} />
      <path d="M51 44h6l1 9h-8z" fill="#f3b51f" />
    </>
  ),
  code: (
    <>
      <path d="M10 9h44a5 5 0 0 1 5 5v36a5 5 0 0 1-5 5H10a5 5 0 0 1-5-5V14a5 5 0 0 1 5-5z" fill="#e3e8f5" />
      <path d="M10 9h44a5 5 0 0 1 5 5v7H5v-7a5 5 0 0 1 5-5z" fill="#8b9ac4" />
      <path d="M13 15h.01M20 15h.01M27 15h.01" stroke="#fff" {...line} strokeWidth={4} />
      <path d="m23 31-7 7 7 7M41 31l7 7-7 7M35 29l-6 18" stroke="#4d6bd6" {...line} />
    </>
  ),
  note: (
    <>
      <path d="M16 6h34a5 5 0 0 1 5 5v42a5 5 0 0 1-5 5H16z" fill="#ffc9a8" />
      <path d="M16 6h4v52h-4a5 5 0 0 1-5-5V11a5 5 0 0 1 5-5z" fill="#f09a6a" />
      <path d="M28 15h19v13H28z" fill="#fff" />
      <path d="M33 21.500h9" stroke="#f09a6a" {...line} />
      <path d="M7 17h8M7 27h8M7 37h8M7 47h8" stroke="#8b93a7" {...line} />
    </>
  ),
  bulb: (
    <>
      <path d="M32 13a17 17 0 0 0-10 30.800c1.800 1.400 3 3.300 3 5.200h14c0-1.900 1.200-3.800 3-5.200A17 17 0 0 0 32 13z" fill="#ffd257" />
      <path d="M27 33l5 4 5-4M32 37v11" stroke="#fff" {...line} />
      <path d="M26 54h12M29 60h6" stroke="#8b93a7" {...line} />
      <path d="M32 3v3M10 12l2.500 2.500M54 12l-2.500 2.500M5 31h3M56 31h3" stroke="#f3b51f" {...line} />
    </>
  ),
  pencil: (
    <>
      <path d="m42 9 13 13-32 32-16 3 3-16z" fill="#ffb38a" />
      <path d="m42 9 4-4a4 4 0 0 1 5.700 0l7.300 7.300a4 4 0 0 1 0 5.700l-4 4z" fill="#f58d8d" />
      <path d="m10 41 13 13-16 3z" fill="#fbe6d2" />
      <path d="m8.500 49 6.500 6.500-8 1.500z" fill="#4a4f5c" />
    </>
  ),
  chat: (
    <>
      <path d="M14 10h36a8 8 0 0 1 8 8v18a8 8 0 0 1-8 8H31L19 55V44h-5a8 8 0 0 1-8-8V18a8 8 0 0 1 8-8z" fill="#c9ecd6" />
      <path d="M20 27h.01M32 27h.01M44 27h.01" stroke="#3f9a66" {...line} strokeWidth={6} />
    </>
  ),
  book: (
    <>
      <path d="M32 16C25 10 15 9 6 11v39c9-2 19-1 26 5z" fill="#c9ecd6" />
      <path d="M32 16c7-6 17-7 26-5v39c-9-2-19-1-26 5z" fill="#a4dcb9" />
      <path d="M13 22c4-.4 8 .2 12 2M13 32c4-.4 8 .2 12 2M51 22c-4-.4-8 .2-12 2M51 32c-4-.4-8 .2-12 2" stroke="#3f9a66" {...line} />
    </>
  ),
} satisfies Record<string, ReactNode>;
/** 교과는 공부 도구, 비교과는 아이디어와 활동. 놓는 자리도 다르다 */
const SETS: Record<'course' | 'act', [keyof typeof ART, CSSProperties][]> = {
  course: [
    ['book', { left: '17%', top: 16, width: 64, rotate: '-6deg' }],
    ['cap', { right: '15%', top: 8, width: 66, rotate: '7deg' }],
    ['note', { left: '7%', bottom: 14, width: 54, rotate: '-8deg' }],
    ['code', { left: '50%', bottom: 0, width: 60, marginLeft: -30 }],
    ['pencil', { right: '7%', bottom: 20, width: 52, rotate: '6deg' }],
  ],
  act: [
    ['memo', { left: '7%', top: 22, width: 58, rotate: '-9deg' }],
    ['bulb', { left: '50%', top: 0, width: 62, marginLeft: -31 }],
    ['chat', { right: '7%', top: 30, width: 54, rotate: '9deg' }],
    ['trophy', { left: '17%', bottom: 8, width: 58, rotate: '-6deg' }],
    ['flag', { right: '15%', bottom: 8, width: 56, rotate: '7deg' }],
  ],
};

/** name 만 색을 넣는다. 다 치고 1초 뒤 걷힌다. 누르면 바로 넘어간다. onOut 은 걷히기 시작할 때 부른다 */
export function Opener({ name, color, rest, icons, onOut }: { name: string; color?: string; rest: string; icons: 'course' | 'act'; onOut: () => void }) {
  const text = name + rest;
  const frames = useMemo(() => [...text].flatMap((ch, i) => strokes(ch).map((s) => text.slice(0, i) + s)), [text]);
  const [at, setAt] = useState(() => (reduceMotion() ? frames.length : 0));
  const [step, setStep] = useState<'show' | 'out' | 'gone'>('show');
  const done = at >= frames.length;
  useEffect(() => {
    if (step === 'gone') return;
    const t =
      step === 'out'
        ? window.setTimeout(() => setStep('gone'), reduceMotion() ? 0 : 320)
        : done
          ? window.setTimeout(() => setStep('out'), reduceMotion() ? 1800 : 1000)
          : window.setTimeout(() => setAt(at + 1), at ? 36 : 350);
    return () => window.clearTimeout(t);
  }, [step, at, done]);
  useEffect(() => {
    if (step === 'out') onOut();
    // 걷히기 시작할 때 한 번만
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);
  if (step === 'gone') return null;
  const now = at ? frames[Math.min(at, frames.length) - 1] : '';
  return (
    <div className={`op ${step}`} style={{ '--name': color ?? 'var(--key-text)' } as CSSProperties} onClick={() => setStep('out')}>
      <div className="op-box">
        {SETS[icons].map(([k, spot], i) => (
          <svg key={k} viewBox="0 0 64 64" style={{ ...spot, '--i': i } as CSSProperties} aria-hidden>
            {ART[k]}
          </svg>
        ))}
        <h1 aria-label={text.replace('\n', ' ')}>
          {/* 다 친 글자를 숨겨서 깔아 두면 치는 동안 자리가 움직이지 않는다 */}
          <span className="op-ghost" aria-hidden>
            {text}
          </span>
          <span aria-hidden>
            <b>{now.slice(0, name.length)}</b>
            {now.slice(name.length)}
            <i className={done ? 'rest' : ''} />
          </span>
        </h1>
      </div>
    </div>
  );
}
