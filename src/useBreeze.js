import { useEffect, useRef } from 'react';
import { afterTransition } from './transition.js';

const REST_AFTER = 20000; // nobody has touched anything for this long: it dies down (the small world does the same)
const LEAN = { palm: 2.6, tree: 1.8, pine: 1.3, parasol: 1.6 }; // degrees

const hash = (s, i) => { const x = Math.sin(s * 127.1 + i * 311.7) * 43758.5453; return x - Math.floor(x); };
/** Smooth and random, 0 to 1: it never repeats and never jumps. */
const noise = (s, t) => { const i = Math.floor(t); const f = t - i; const u = f * f * f * (f * (f * 6 - 15) + 10); return hash(s, i) * (1 - u) + hash(s, i + 1) * u; };

/**
 * A soft breeze over the bills in `root` (PicBills.jsx). It comes from the left, and each bill floats a few pixels in its own rhythm, with
 * what stands on its hill. The one that's pointed at comes to rest. `off`: no breeze now. `list`: changes when there are other bills.
 * `rider`: a ref to { el, hold }, what stands on the first bill and how much it moves along (0 to 1).
 * Only translate and rotate, only what's on screen, and no layout is read along the way.
 */
export function useBreeze(root, { off, list, rider }) {
  const now = useRef({ bills: new Map(), t: Math.random() * 500, force: 0, seed: Math.random() * 99 }).current;
  const still = useRef(off);
  const wake = useRef(() => {});
  still.current = off;
  useEffect(() => wake.current(), [off]);

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
    const el = root.current;
    const old = now.bills;
    now.bills = new Map([...el.querySelectorAll('.pic-bill')].map((bill) => [bill, old.get(bill) || {
      calm: 1, over: false, seen: false, seed: Math.random() * 99, pace: 0.8 + Math.random() * 0.45,
      things: [...bill.querySelectorAll('.scene img')].map((img) => ({ img, name: img.dataset.name, seed: Math.random() * 99 })),
    }]));
    for (const [bill, b] of now.bills) {
      const li = bill.parentElement;
      Object.assign(b, { x: li.offsetLeft, y: li.offsetTop, first: !li.previousElementSibling, tilt: li.previousElementSibling ? 0.42 : 0.16 });
    }
    const see = new IntersectionObserver((l) => l.forEach((e) => {
      const b = now.bills.get(e.target.firstElementChild);
      if (b) b.seen = e.isIntersecting;
      e.target.toggleAttribute('data-afloat', e.isIntersecting);
    }), { rootMargin: '80px' });
    for (const bill of now.bills.keys()) see.observe(bill.parentElement);

    let gone = false;
    let begun = false;
    let frame = 0;
    let last = 0;
    let until = performance.now() + REST_AFTER;
    const calm = (time) => still.current || time > until || (document.activeElement?.matches('input') && el.contains(document.activeElement));
    const step = (time) => {
      const dt = Math.min(0.05, (time - last) / 1000 || 0.016);
      last = time;
      const quiet = calm(time);
      now.t += dt;
      now.force += ((quiet ? 0 : 1) - now.force) * Math.min(1, dt * 2.5);
      if (quiet && now.force < 0.004) now.force = 0;
      const { t, force } = now;
      for (const [bill, b] of now.bills) {
        if (!b.seen) continue;
        b.calm += ((b.over ? 1 : 0) - b.calm) * Math.min(1, dt * 5);
        const k = force * (1 - b.calm);
        const wind = 0.35 + noise(now.seed, (t - b.x / 500 - b.y / 700) * 0.28) * 1.1;
        const own = t * b.pace;
        const up = (noise(b.seed, own * 0.34) - 0.5) * 8.5 * wind * k;
        bill.style.translate = `0 ${up.toFixed(2)}px`;
        if (b.first && rider?.current.el) rider.current.el.style.translate = `0 ${(up * rider.current.hold).toFixed(2)}px`;
        bill.style.rotate = `${((noise(b.seed + 40, own * 0.27) - 0.5) * 2 * b.tilt * wind * k).toFixed(3)}deg`;
        for (const { img, name, seed } of b.things) {
          const sway = noise(seed, own * 0.6) - 0.5;
          if (name === 'plane') {
            img.style.translate = `${((noise(seed + 9, own * 0.3) - 0.5) * 9 * k).toFixed(2)}px ${(sway * 9 * k).toFixed(2)}px`;
            img.style.rotate = `${(sway * 5 * k).toFixed(2)}deg`;
          } else if (LEAN[name]) img.style.rotate = `${(LEAN[name] * wind * (0.35 + sway * 2) * k).toFixed(2)}deg`;
        }
      }
      frame = document.hidden || !now.force ? 0 : requestAnimationFrame(step);
    };
    const go = () => { if (begun && !frame && !gone && !calm(performance.now())) { last = 0; frame = requestAnimationFrame(step); } };
    const touch = () => { until = performance.now() + REST_AFTER; go(); };
    wake.current = go;
    const point = (on) => (e) => { const b = now.bills.get(e.target.closest?.('.pic-bill')); if (b && !(e.relatedTarget && e.target.closest('.pic-bill').contains(e.relatedTarget))) b.over = on; };
    const [over, out] = [point(true), point(false)];
    const left = () => setTimeout(go, 0); // the cursor is out of the field by then
    const cancel = afterTransition(() => { begun = true; go(); });
    el.addEventListener('pointerover', over);
    el.addEventListener('pointerout', out);
    el.addEventListener('focusin', over);
    el.addEventListener('focusout', out);
    el.addEventListener('focusout', left);
    const wakers = ['pointermove', 'pointerdown', 'keydown', 'scroll'];
    wakers.forEach((n) => document.addEventListener(n, touch, { passive: true }));
    document.addEventListener('visibilitychange', go);
    return () => {
      gone = true;
      cancel();
      cancelAnimationFrame(frame);
      see.disconnect();
      el.removeEventListener('pointerover', over);
      el.removeEventListener('pointerout', out);
      el.removeEventListener('focusin', over);
      el.removeEventListener('focusout', out);
      el.removeEventListener('focusout', left);
      wakers.forEach((n) => document.removeEventListener(n, touch));
      document.removeEventListener('visibilitychange', go);
    };
  }, [root, list, now, rider]);
}
