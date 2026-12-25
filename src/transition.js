import { flushSync } from 'react-dom';

/**
 * Animate a change of page or tab with the browser's View Transitions: the old screen
 * cross-fades into the new one while the app bar, tab bar and sidebar stay put (they have a
 * view-transition-name in styles.css). `kind` picks the slide: 'forward' | 'back' | 'none'.
 * `scrollTop` is where the new screen starts.
 * Browsers without support, and people who prefer reduced motion, just get the new screen.
 */
let current = null;

export function transition(kind, update, scrollTop = 0) {
  const render = () => {
    flushSync(update);
    window.scrollTo(0, scrollTop);
  };
  const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  if (!document.startViewTransition || still || kind === 'none') return render();

  const root = document.documentElement;
  root.dataset.nav = kind;
  const vt = document.startViewTransition(render);
  current = vt;
  const done = () => {
    if (current !== vt) return; // a newer one took over
    current = null;
    delete root.dataset.nav;
  };
  vt.ready.catch(() => {}); // skipped by a quicker tap: the update itself still happened
  vt.finished.then(done, done);
  return undefined;
}

export const inTransition = () => current !== null;
