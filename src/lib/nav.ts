// 화면 전환. 앞으로·뒤로는 좌우로만 밀고, 아래 탭끼리는 본문만 바꾸고, 채팅은 아래에서 올라온다.
import { useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import type { Location, NavigationType } from 'react-router-dom';
import { reduceMotion } from '../abtest/variant';

export const TAB_PATHS = ['/home', '/plan', '/me'];
const isTab = (p: string) => TAB_PATHS.includes(p);

type Kind = 'fwd' | 'back' | 'tab' | 'up' | 'down' | 'fade';
function kindOf(from: string, to: string, type: string): Kind {
  if (isTab(from) && isTab(to)) return 'tab';
  if (isTab(from) && to === '/chat') return 'up';
  if (from === '/chat' && isTab(to)) return 'down';
  if (type === 'REPLACE') return 'fade';
  return type === 'POP' ? 'back' : 'fwd';
}

type VtDocument = Document & { startViewTransition?: (cb: () => void) => { ready: Promise<void>; finished: Promise<void> } };

// 아이폰에서 화면 끝을 밀어 뒤로 갈 때는 브라우저가 이미 움직여 주므로 겹치지 않게 한다
let swiped = false;
if (typeof window !== 'undefined')
  window.addEventListener(
    'popstate',
    (e) => {
      swiped = !!(e as PopStateEvent & { hasUAVisualTransition?: boolean }).hasUAVisualTransition;
    },
    true,
  );

/** 지금 화면에 그릴 주소. 전환이 시작된 뒤에 바뀐다 */
export function useShownLocation(location: Location, type: NavigationType): Location {
  const [shown, setShown] = useState(location);
  const last = useRef(location);
  const latest = useRef(location);
  const run = useRef(0);
  latest.current = location;
  useLayoutEffect(() => {
    const from = last.current;
    if (from === location) return;
    last.current = location;
    const d = document as VtDocument;
    const moved = from.pathname !== location.pathname;
    const linked = type !== 'POP' && (location.state as { vt?: boolean } | null)?.vt;
    const skip = !moved || linked || swiped || !d.startViewTransition || reduceMotion() || d.visibilityState !== 'visible';
    swiped = false;
    const id = ++run.current;
    if (skip) {
      setShown(location);
      if (moved) window.scrollTo(0, 0);
      return;
    }
    let done = false;
    const swap = () => {
      if (done) return;
      done = true;
      flushSync(() => setShown(latest.current));
      window.scrollTo(0, 0);
    };
    d.documentElement.dataset.nav = kindOf(from.pathname, location.pathname, type);
    const t = d.startViewTransition!(swap);
    // 빠르게 두 번 누르면 앞 전환은 건너뛴다 (오류가 아니다)
    t.ready.catch(() => undefined);
    t.finished
      .catch(() => undefined)
      .finally(() => {
        if (run.current === id) delete d.documentElement.dataset.nav;
      });
    // 화면이 그려지지 않는 상황에서 전환이 멈춰도 이동은 꼭 되게
    window.setTimeout(swap, 700);
  }, [location, type]);
  return shown;
}
