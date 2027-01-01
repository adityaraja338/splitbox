import { flushSync } from 'react-dom';

/**
 * Animate a change of page or tab with the browser's View Transitions: the old screen
 * cross-fades into the new one while the app bar, tab bar and sidebar stay put (they have a
 * view-transition-name in styles.css). `kind` picks the slide: 'forward' | 'back' | 'none'.
 * `scrollTop` is where the new screen starts. `carries`: what moves from one page to the other
 * (home.css): 'opens' = from the home page to a trip or back, the bill turns into the balance card; 'home' = between the home page, a
 * new trip, How it works and privacy: the bill and the two halves come along.
 * Browsers without support, and people who prefer reduced motion, just get the new screen.
 */
let current = null;
const waiting = new Set();

export function transition(kind, update, scrollTop = 0, carries = null) {
  const render = () => {
    flushSync(update);
    window.scrollTo(0, scrollTop);
  };
  const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  if (!document.startViewTransition || still || kind === 'none') return render();

  const root = document.documentElement;
  root.dataset.nav = kind;
  root.toggleAttribute('data-opens', carries === 'opens');
  root.toggleAttribute('data-home', carries === 'home');
  const vt = document.startViewTransition(() => {
    root.dataset.arrived = ''; // the new page is there: its bill's lines fade in (home.css)
    render();
  });
  current = vt;
  const done = () => {
    if (current !== vt) return; // a newer one took over
    current = null;
    delete root.dataset.nav;
    delete root.dataset.arrived;
    root.removeAttribute('data-opens');
    root.removeAttribute('data-home');
    for (const fn of [...waiting]) fn();
    waiting.clear();
  };
  vt.ready.catch(() => {}); // skipped by a quicker tap: the update itself still happened
  vt.finished.then(done, done);
  return undefined;
}

/** Call `fn` when the change under way starts to move (until then the screen stands still), or now if there is none. */
export function whenMoving(fn) {
  if (current) current.ready.then(fn, fn); else fn();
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
