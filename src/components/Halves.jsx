import { useEffect, useLayoutEffect, useRef } from 'react';
import white from '../images/half-white.webp';
import mint from '../images/half-mint.webp';

const OUT = 'cubic-bezier(0.2, 0.8, 0.2, 1)';
const SPRING = 'linear(0, 0.21 6%, 0.62 14%, 0.92 21%, 1.07 28%, 1.11 33%, 1.08 41%, 1 54%, 0.985 64%, 1 82%, 1)';
const REST_AFTER = 5000; // they stop moving on their own this long after the last touch

const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const play = (el, frames, options) => (still() || !el ? null : el.animate(frames, { easing: OUT, fill: 'backwards', ...options }));

const Half = ({ kind, src }) => (
  <div className={`half ${kind}`}>
    <img src={src} alt="" decoding="sync" width="442" height="682" />
    <div className="half-eyes"><i /><i /></div>
    <div className="half-mouth" />
  </div>
);

/** The two halves of the bill from the logo. The eyes and mouth are drawn here, so they can move. */
export function Halves() {
  return <div className="halves" aria-hidden="true"><Half kind="white" src={white} /><Half kind="mint" src={mint} /></div>;
}

/**
 * Brings the halves inside `root` to life: they blink, glance at each other, and look at the field in
 * use or the mouse. `opening`: start as one sleeping bill that tears in two.
 */
export function useHalves(root, opening = false) {
  const api = useRef(null);
  api.current ??= (() => {
    // Phones and computers have their own pair in the page; only one is on screen
    const all = () => [...(root.current?.querySelectorAll('.half') || [])].filter((h) => h.offsetWidth);
    const parts = (h) => [h.querySelector('.half-eyes'), h.querySelector('.half-mouth')];
    const at = {
      until: 0,
      field: null,
      wake: () => { at.until = performance.now() + REST_AFTER; },
      ahead: () => all().forEach((h) => parts(h).forEach((e) => { e.style.translate = ''; })),
      look: (x, y) => all().forEach((h) => {
        const r = h.getBoundingClientRect();
        const dx = x - r.left - r.width / 2;
        const dy = y - r.top - r.height * 0.26;
        const d = Math.hypot(dx, dy) || 1;
        const k = Math.min(1, d / 90);
        const [eyes, mouth] = parts(h);
        eyes.style.translate = `${(dx / d) * k * 5.5}% ${(dy / d) * k * (dy > 0 ? 2.6 : 3.6)}%`;
        mouth.style.translate = `${(dx / d) * k * 11}% ${(dy / d) * k * 28}%`;
      }),
      lookAt: (el) => {
        const r = el.getBoundingClientRect();
        at.look(r.left + Math.min(90, r.width * 0.3), r.top + r.height / 2);
      },
      hop: () => all().forEach((h, i) => play(h, [{ transform: 'none' }, { transform: 'translateY(-13%)', easing: 'cubic-bezier(0.5, 0, 0.8, 0.5)' }, { transform: 'none' }], { duration: 300, delay: i * 50 })),
      blink: (h) => h.querySelectorAll('i').forEach((i) => play(i, [{ transform: 'none' }, { transform: 'scaleY(0.1)' }, { transform: 'none' }], { duration: 150, easing: 'ease-in-out' })),
      glance: () => {
        all().forEach((h, i) => { h.querySelector('.half-eyes').style.translate = `${i ? -5 : 5}% 0`; });
        setTimeout(() => { if (!at.field) at.ahead(); }, 700);
      },
      open: () => {
        const [w, m] = all();
        if (!w || !m) return;
        const gap = m.offsetLeft - w.offsetLeft - w.offsetWidth * 0.8; // the torn edges meet here
        const dy = m.offsetTop - w.offsetTop;
        [[w, 1, -6], [m, -1, 6]].forEach(([h, side, turn]) => {
          const to = (x, y, r) => ({ translate: `${x}px ${y}px`, rotate: `${r}deg` });
          const one = to((side * gap) / 2, (side * dy) / 2, 0);
          play(h, [{ ...one, offset: 0 }, { ...one, offset: 0.26, easing: 'ease-in' }, { ...to((side * gap) / 2 - side, (side * dy) / 2 + 2, side * -1.5), offset: 0.36, easing: SPRING }, { ...to(0, 0, turn), offset: 1 }], { duration: 1000, easing: 'linear' });
          h.querySelectorAll('i').forEach((i) => play(i, [{ transform: 'scaleY(0.13)' }, { transform: 'scaleY(1)' }], { duration: 220, delay: 470 }));
          play(h.querySelector('.half-mouth'), [{ transform: 'scale(0)' }, { transform: 'scale(1)' }], { duration: 320, delay: 520, easing: SPRING });
        });
      },
    };
    return at;
  })();

  // Already loaded, so they can move over from the page before (home.css, data-home)
  useLayoutEffect(() => {
    const el = root.current;
    if (!opening && [...el.querySelectorAll('.half img')].every((i) => i.complete && i.naturalWidth)) el.dataset.ready = '';
  }, [root, opening]);

  useEffect(() => {
    const el = root.current;
    const at = api.current;
    let gone = false;
    // Shown once the pictures are ready, or the eyes would be there before the faces
    Promise.all([...el.querySelectorAll('.half img')].filter((i) => i.offsetWidth).map((i) => i.decode().catch(() => {}))).then(() => {
      if (gone) return;
      if (opening) at.open();
      el.dataset.ready = ''; // not a class: React would write over it
    });
    at.wake();

    let timer;
    const live = () => {
      if (performance.now() < at.until && !document.hidden && !still()) {
        const pair = all(el);
        const dice = Math.random();
        if (dice < 0.3 && !at.field) at.glance();
        else if (pair.length) at.blink(pair[dice < 0.65 ? 0 : pair.length - 1]);
      }
      timer = setTimeout(live, 1500 + Math.random() * 1700);
    };
    const all = (n) => [...n.querySelectorAll('.half')].filter((h) => h.offsetWidth);
    timer = setTimeout(live, 2200);

    let frame = 0;
    const onMove = (e) => {
      if (e.pointerType === 'touch') return;
      at.wake();
      if (at.field || frame) return;
      frame = requestAnimationFrame(() => { frame = 0; if (!at.field) at.look(e.clientX, e.clientY); });
    };
    const onFocus = (e) => {
      at.wake();
      if (e.target.matches('input')) { at.field = e.target; at.lookAt(e.target); }
    };
    const onBlur = () => { at.field = null; at.ahead(); };
    el.addEventListener('focusin', onFocus);
    el.addEventListener('focusout', onBlur);
    el.addEventListener('input', at.wake);
    document.addEventListener('pointermove', onMove, { passive: true });
    document.addEventListener('touchstart', at.wake, { passive: true });
    window.addEventListener('scroll', at.wake, { passive: true });
    return () => {
      gone = true;
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      el.removeEventListener('focusin', onFocus);
      el.removeEventListener('focusout', onBlur);
      el.removeEventListener('input', at.wake);
      document.removeEventListener('pointermove', onMove);
      document.removeEventListener('touchstart', at.wake);
      window.removeEventListener('scroll', at.wake);
    };
  }, [root, opening]);

  return api.current;
}
