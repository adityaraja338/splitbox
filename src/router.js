import { useEffect, useRef, useState } from 'react';
import { transition } from './transition.js';

const scrolls = {}; // where each page was when we left it, for going back

export function navigate(path, { replace = false } = {}) {
  scrolls[location.pathname] = window.scrollY;
  if (replace) history.replaceState(null, '', path);
  else history.pushState(null, '', path);
  window.dispatchEvent(new PopStateEvent('popstate'));
}

/** Next time, this page starts at the top. */
export const forgetScroll = (path) => { delete scrolls[path]; };

const isTrip = (path) => /^\/[tv]\//.test(path);

let from = ''; // the page before this one
/** The trip (or view-only link) we just came from, if any. */
export const cameFrom = () => from.match(/^\/[tv]\/(.+)/)?.[1] ?? null;

/** Where they came from, with what was typed there. Straight from a link: the home page. */
export const back = () => (from ? history.back() : navigate('/'));

export function usePath() {
  const [path, setPath] = useState(location.pathname);
  const shown = useRef(path);
  useEffect(() => {
    const onPop = (e) => {
      const next = location.pathname;
      if (next === shown.current) return; // e.g. the extra history entry of a sheet
      from = shown.current;
      shown.current = next;
      // Home returns to where you left it; a trip always opens at the top.
      // An iOS back swipe already animates the page itself, so then we don't.
      const kind = e.hasUAVisualTransition ? 'none' : next === '/' ? 'back' : 'forward';
      transition(kind, () => setPath(next), next === '/' ? scrolls[next] || 0 : 0, isTrip(from) !== isTrip(next) ? 'opens' : isTrip(next) ? null : 'home');
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  return path;
}
