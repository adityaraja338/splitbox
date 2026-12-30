import { useEffect } from 'react';

const TEST = import.meta.env.MODE === 'staging' ? ' Test' : '';

export const Brand = () => <><img src="/icons/logo.webp" alt="" width="36" height="36" /><span>Splitbox{TEST}</span></>;

/** The phone's status bar takes the colour of the home page (`--h-bg`) while it's open. */
export function useStatusBar() {
  useEffect(() => {
    const metas = [...document.querySelectorAll('meta[name="theme-color"]')];
    const before = metas.map((m) => m.content);
    metas.forEach((m) => { m.content = /dark/.test(m.media) ? '#0d463c' : '#c9ede2'; });
    return () => metas.forEach((m, i) => { m.content = before[i]; });
  }, []);
}

export const calm = () => (window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth');
