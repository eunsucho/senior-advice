// A/B 테스트: 같은 추천 결과를 다르게 보여 주는 버전 고르기.
// - 주소 뒤에 ?v=b 처럼 붙이면 그 버전으로 바뀌고 이 기기에 기억된다 (#/guide/courses?v=c 도 된다).
// - 현장에서는 교과목 가이드 제목을 길게(0.6초) 누르면 버전 고르는 창이 뜬다.
import { flushSync } from 'react-dom';
import type { NavigateFunction } from 'react-router-dom';

export type Variant = 'a' | 'b' | 'c' | 'd' | 'e';
export const VARIANTS: { id: Variant; name: string; desc: string }[] = [
  { id: 'a', name: 'A 순위 목록', desc: '지금 버전. 1위부터 한 줄 이유와 함께' },
  { id: 'b', name: 'B 카드 넘기기', desc: '한 장씩 넘기며 마음에 들어요 · 넘기기' },
  { id: 'c', name: 'C 선배 Pick 3', desc: '세 과목을 크게, 나머지는 묶어서 접기' },
  { id: 'd', name: 'D 담으며 채우기', desc: '담을수록 졸업요건이 채워지는 게 보임' },
  { id: 'e', name: 'E 로드맵', desc: '로드맵 아래에서 폴더 카드를 좌우로 넘김' },
];
const KEY = 'kz:variant';
const isVariant = (v: unknown): v is Variant => v === 'a' || v === 'b' || v === 'c' || v === 'd' || v === 'e';

export function readVariant(search?: string): Variant {
  try {
    const fromUrl = new URLSearchParams(search ?? '').get('v') ?? new URLSearchParams(location.search).get('v');
    if (isVariant(fromUrl)) {
      localStorage.setItem(KEY, fromUrl);
      return fromUrl;
    }
    const saved = localStorage.getItem(KEY);
    if (isVariant(saved)) return saved;
  } catch {
    /* 저장소를 못 쓰면 기본값 */
  }
  return 'e';
}
export function saveVariant(v: Variant) {
  try {
    localStorage.setItem(KEY, v);
  } catch {
    /* 무시 */
  }
}

/** E 로드맵 색 (1~6). ?c=2 처럼 붙이거나 진행자 창에서 고른다 */
const COLOR_KEY = 'kz:color';
export const COLORS = ['1', '2', '3', '4', '5', '6'];
export function readColor(search?: string): string {
  try {
    const c = new URLSearchParams(search ?? '').get('c') ?? localStorage.getItem(COLOR_KEY);
    if (c && COLORS.includes(c)) {
      localStorage.setItem(COLOR_KEY, c);
      return c;
    }
  } catch {
    /* 무시 */
  }
  return '1';
}
export function saveColor(c: string) {
  try {
    localStorage.setItem(COLOR_KEY, c);
  } catch {
    /* 무시 */
  }
}

/** 동작 줄이기 설정이면 모션을 끈다 (?motion=1 로 켠 시연 기기는 예외) */
export const reduceMotion = () =>
  !document.documentElement.classList.contains('motion-ok') && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/**
 * 상세 화면으로 이동. 누른 요소가 상세 화면 맨 위 블록으로 커지며 이어진다 (View Transition).
 * 지원하지 않는 브라우저는 그냥 이동한다.
 */
export function openDetail(nav: NavigateFunction, el: HTMLElement | null, path: string, state: object = {}) {
  let moved = false;
  const go = () => {
    if (moved) return;
    moved = true;
    nav(path, { state: { ...state, vt: true } });
  };
  const d = document as Document & { startViewTransition?: (cb: () => void) => { finished: Promise<void> } };
  if (!d.startViewTransition || reduceMotion() || !el || document.visibilityState !== 'visible') return nav(path, { state });
  el.style.viewTransitionName = 'course-hero';
  const t = d.startViewTransition(() => flushSync(go));
  t.finished.catch(() => undefined).finally(() => {
    el.style.viewTransitionName = '';
  });
  // 화면이 그려지지 않는 상황(창이 가려짐 등)에서 전환이 멈춰도 이동은 꼭 되게
  window.setTimeout(go, 900);
}
export const openCourse = (nav: NavigateFunction, el: HTMLElement | null, id: string, state: { why?: string } = {}) => openDetail(nav, el, `/course/${id}`, state);
