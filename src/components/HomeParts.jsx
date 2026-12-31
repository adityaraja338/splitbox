import { useEffect } from 'react';
import { TITLE } from '../about.js';

const TEST = import.meta.env.MODE === 'staging' ? ' Test' : '';

export const Brand = () => <><img src="/icons/logo.webp" alt="" width="36" height="36" /><span className={TEST && 'test'}>{TEST ? <><i>Splitbox</i>{TEST}</> : 'Splitbox'}</span></>;

/** The phone's status bar takes the colour of the home page (`--h-bg`) while it's open. */
export function useStatusBar() {
  useEffect(() => {
    const metas = [...document.querySelectorAll('meta[name="theme-color"]')];
    const before = metas.map((m) => m.content);
    metas.forEach((m) => { m.content = /dark/.test(m.media) ? '#0d463c' : '#c9ede2'; });
    return () => metas.forEach((m, i) => { m.content = before[i]; });
  }, []);
}

const STAGING = import.meta.env.MODE === 'staging' ? 'TEST: ' : '';
export const SITE_TITLE = STAGING + TITLE;
/** The browser tab's title while a page is open. */
export function useTitle(title) {
  useEffect(() => {
    document.title = STAGING + title;
    return () => { document.title = SITE_TITLE; };
  }, [title]);
}

export const calm = () => (window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth');
