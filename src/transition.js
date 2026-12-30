import { flushSync } from 'react-dom';

/**
 * Animate a change of page or tab with the browser's View Transitions: the old screen
 * cross-fades into the new one while the app bar, tab bar and sidebar stay put (they have a
 * view-transition-name in styles.css). `kind` picks the slide: 'forward' | 'back' | 'none'.
 * `scrollTop` is where the new screen starts. `opens`: from the home page to a trip or back, where the
 * bill turns into the balance card (home.css).
 * Browsers without support, and people who prefer reduced motion, just get the new screen.
 */
let current = null;
const waiting = new Set();

export function transition(kind, update, scrollTop = 0, opens = false) {
  const render = () => {
    flushSync(update);
    window.scrollTo(0, scrollTop);
  };
  const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  if (!document.startViewTransition || still || kind === 'none') return render();

  const root = document.documentElement;
  root.dataset.nav = kind;
  root.toggleAttribute('data-opens', opens);
  const vt = document.startViewTransition(render);
  current = vt;
  const done = () => {
    if (current !== vt) return; // a newer one took over
    current = null;
    delete root.dataset.nav;
    root.removeAttribute('data-opens');
    for (const fn of [...waiting]) fn();
    waiting.clear();
  };
  vt.ready.catch(() => {}); // skipped by a quicker tap: the update itself still happened
  vt.finished.then(done, done);
  return undefined;
}

export const inTransition = () => current !== null;

/**
 * Call `fn` once nothing is moving. The browser drops a transition as soon as one of the elements in
 * it is replaced, so a page must not swap its loading shapes for the real thing halfway. Returns a cancel.
 */
export function afterTransition(fn) {
  if (!current) { fn(); return () => {}; }
  waiting.add(fn);
  return () => waiting.delete(fn);
}
