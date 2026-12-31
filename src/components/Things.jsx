import { useEffect, useRef } from 'react';
import { useMedia } from '../useMedia.js';
import taxi from '../images/things/thing-taxi.webp';
import suitcase from '../images/things/thing-suitcase.webp';
import coffee from '../images/things/thing-coffee.webp';
import coin from '../images/things/thing-coin.webp';
import pizza from '../images/things/thing-pizza.webp';
import plane from '../images/things/thing-plane.webp';

const PICTURES = { taxi, suitcase, coffee, coin, pizza, plane };
const REST_AFTER = 5000; // like the halves: nothing keeps moving on its own
const SPRING = 'linear(0, 0.21 6%, 0.62 14%, 0.92 21%, 1.07 28%, 1.11 33%, 1.08 41%, 1 54%, 0.985 64%, 1 82%, 1)';
const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// [picture, class for its place (home.css), how near it seems: nearer ones move more]
const FIRST = [['plane', 'a', 0.9], ['coffee', 'b', 0.6], ['taxi', 'c', 1], ['suitcase', 'd', 0.75], ['pizza', 'e', 0.8], ['coin', 'f', 0.45], ['coin', 'g', 0.3]];
// Seen every time, so only a few, at the edges
const BACK = [['plane', 'p', 0.8], ['suitcase', 'q', 0.7], ['coffee', 'r', 0.6], ['coin', 's', 0.4]];

/**
 * On a computer: the things people pay for on a trip, loose around the page. They drift, make way for the
 * mouse and keep still while someone types. `gather`: they slide behind the bill ("Put it all on one bill").
 * `opening`: on the very first visit they come out from behind it.
 */
export default function Things({ back = false, opening = false, gather = false }) {
  const wide = useMedia('(min-width: 840px) and (min-height: 560px)');
  return wide && <Loose set={back ? BACK : FIRST} opening={opening} gather={gather} />;
}

function Loose({ set, opening, gather }) {
  const root = useRef(null);

  useEffect(() => {
    const el = root.current;
    let gone = false;
    Promise.all([...el.querySelectorAll('img')].map((i) => i.decode().catch(() => {}))).then(() => {
      if (gone) return;
      el.dataset.ready = '';
      if (opening && !still()) behindBill(el).forEach(({ img, away }, i) => img.animate([{ transform: away }, { transform: 'none' }], { duration: 1100, delay: 320 + i * 45, easing: SPRING, fill: 'backwards' }));
    });
    return () => { gone = true; };
  }, [opening]);

  useEffect(() => {
    if (!gather || still()) return undefined;
    const runs = behindBill(root.current).map(({ img, away }, i) => img.animate([{ transform: 'none' }, { transform: away }], { duration: 440, delay: i * 35, easing: 'cubic-bezier(0.5, -0.2, 0.7, 0.4)', fill: 'forwards' }));
    // It didn't work out (no connection): they come back
    return () => runs.forEach((r) => { r.updatePlaybackRate(-1); r.play(); });
  }, [gather]);

  useEffect(() => {
    if (still()) return undefined;
    const el = root.current;
    const all = [...el.children].map((node, i) => ({ node, near: set[i][2], x: 0, y: 0, r: 0, vx: 0, vy: 0, vr: 0, phase: i * 1.7 }));
    let mouse = null;
    let until = performance.now() + REST_AFTER;
    let drift = 0; // 0 = still, 1 = drifting
    let last = 0;
    let frame = 0;
    const typing = () => document.activeElement?.matches('input, select');
    const measure = () => all.forEach((t) => { t.cx = t.node.offsetLeft + t.node.offsetWidth / 2; t.cy = t.node.offsetTop + t.node.offsetHeight / 2; t.reach = t.node.offsetWidth / 2 + 110; });

    const step = (now) => {
      const dt = Math.min(0.032, (now - last) / 1000 || 0.016);
      last = now;
      const awake = now < until && !typing();
      drift += ((awake ? 1 : 0) - drift) * Math.min(1, dt * 1.6);
      let busy = awake || drift > 0.01;
      for (const t of all) {
        t.phase += dt * drift; // slows down where it is, instead of sliding back
        let [x, y, r] = [Math.sin(t.phase * 0.7) * 5 * t.near, Math.sin(t.phase) * 11 * t.near, Math.sin(t.phase * 0.55) * 4];
        if (mouse) {
          x -= (mouse.x / innerWidth - 0.5) * 34 * t.near;
          y -= (mouse.y / innerHeight - 0.5) * 24 * t.near;
          const dx = t.cx - mouse.x;
          const dy = t.cy - mouse.y;
          const d = Math.hypot(dx, dy) || 1;
          if (d < t.reach) {
            const push = (1 - d / t.reach) * 64;
            x += (dx / d) * push;
            y += (dy / d) * push;
            r += (dx / d) * push * 0.3;
          }
        }
        t.vx += ((x - t.x) * 70 - t.vx * 11) * dt;
        t.vy += ((y - t.y) * 70 - t.vy * 11) * dt;
        t.vr += ((r - t.r) * 70 - t.vr * 9) * dt;
        t.x += t.vx * dt;
        t.y += t.vy * dt;
        t.r += t.vr * dt;
        if (Math.abs(t.vx) + Math.abs(t.vy) + Math.abs(t.vr) > 0.4) busy = true;
        t.node.style.transform = `translate3d(${t.x.toFixed(2)}px, ${t.y.toFixed(2)}px, 0) rotate(${t.r.toFixed(2)}deg)`;
      }
      frame = busy && !document.hidden ? requestAnimationFrame(step) : 0;
    };
    const wake = () => {
      until = performance.now() + REST_AFTER;
      if (!frame) { last = 0; frame = requestAnimationFrame(step); }
    };
    const onMove = (e) => {
      if (e.pointerType === 'touch' || typing()) return;
      mouse = { x: e.clientX, y: e.clientY + window.scrollY };
      wake();
    };
    const onOut = () => { mouse = null; wake(); };
    const onLeft = () => setTimeout(() => { if (!typing()) wake(); }, 0);
    measure();
    wake();
    window.addEventListener('resize', measure);
    document.addEventListener('pointermove', onMove, { passive: true });
    document.documentElement.addEventListener('pointerleave', onOut);
    document.addEventListener('focusout', onLeft);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', measure);
      document.removeEventListener('pointermove', onMove);
      document.documentElement.removeEventListener('pointerleave', onOut);
      document.removeEventListener('focusout', onLeft);
    };
  }, [set]);

  return (
    <div className="things" aria-hidden="true" ref={root}>
      {set.map(([name, place]) => <div key={place} className={`thing at-${place}`}><img src={PICTURES[name]} alt="" width="320" height="320" decoding="async" /></div>)}
    </div>
  );
}

/** Each picture with the transform that puts it behind the middle of the bill, out of sight. */
function behindBill(el) {
  const bill = document.querySelector('.bill-form')?.getBoundingClientRect();
  if (!bill) return [];
  return [...el.querySelectorAll('img')].map((img) => {
    const r = img.parentNode.getBoundingClientRect();
    const [x, y] = [bill.left + bill.width / 2 - r.left - r.width / 2, bill.top + bill.height / 2 - r.top - r.height / 2];
    return { img, away: `translate(${x.toFixed()}px, ${y.toFixed()}px) scale(0.45) rotate(${x > 0 ? 50 : -50}deg)` };
  });
}
