import { useEffect, useRef } from 'react';
import { MOVES } from '../moves.js';
import { useMedia } from '../useMedia.js';
import taxi from '../images/things/thing-taxi.webp';
import suitcase from '../images/things/thing-suitcase.webp';
import coffee from '../images/things/thing-coffee.webp';
import coin from '../images/things/thing-coin.webp';
import pizza from '../images/things/thing-pizza.webp';
import plane from '../images/things/thing-plane.webp';
import hub from '../images/things/thing-hub.webp';

const PICTURES = { taxi: [taxi, 340, 224], suitcase: [suitcase, 215, 340], coffee: [coffee, 320, 320], coin: [coin, 320, 320], pizza: [pizza, 320, 320], plane: [plane, 320, 320] };
const REST_AFTER = 20000; // this long after the last touch they come to rest: nothing keeps moving on its own for ever
const SPRING = 'linear(0, 0.21 6%, 0.62 14%, 0.92 21%, 1.07 28%, 1.11 33%, 1.08 41%, 1 54%, 0.985 64%, 1 82%, 1)';
const PUFFS = 26;
const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// name, place (home.css), near: nearer ones move more, first: when it makes its first move (s), then: how long until the next
const FIRST = [
  { name: 'coffee', place: 'b', near: 0.6, first: 0.6, then: 2 },
  { name: 'plane', place: 'a', near: 0.9, first: 1.2, then: 5 },
  { name: 'suitcase', place: 'd', near: 0.5, first: 4.5, then: 4 },
  { name: 'taxi', place: 'c', near: 0.5, first: 2.6, then: 4 },
  { name: 'pizza', place: 'e', near: 0.8, first: 7, then: 7 },
  { name: 'coin', place: 'f', near: 0.45, first: 3.6, then: 5 },
  { name: 'coin', place: 'g', near: 0.3, first: 9, then: 8 },
];
// Seen every time, so fewer, and longer between their moves
const BACK = [
  { name: 'suitcase', place: 'q', near: 0.4, first: 1.2, then: 6 },
  { name: 'coffee', place: 'r', near: 0.6, first: 0.8, then: 4 },
  { name: 'plane', place: 'p', near: 0.8, first: 2, then: 9, swoop: true },
  { name: 'coin', place: 's', near: 0.4, first: 7, then: 9 },
];

/**
 * On a computer: the things people pay for on a trip, loose around the page. Each moves its own way (moves.js): the
 * plane flies, the taxi drives, the suitcase rolls. Pointing at one sets it off. `gather`: they slide behind the
 * bill ("Put it all on one bill"). `opening`: on the very first visit they come out from behind it.
 */
export default function Things({ back = false, opening = false, gather = false }) {
  const wide = useMedia('(min-width: 840px) and (min-height: 560px)');
  return wide && <Loose set={back ? BACK : FIRST} opening={opening} gather={gather} />;
}

function Loose({ set, opening, gather }) {
  const root = useRef(null);
  const caught = useRef(false); // behind the bill: no more moves

  useEffect(() => {
    const el = root.current;
    let gone = false;
    Promise.all([...el.querySelectorAll('img')].map((i) => i.decode().catch(() => {}))).then(() => {
      if (gone) return;
      el.dataset.ready = '';
      if (opening && !still()) behindBill(el).forEach(({ el: one, away }, i) => one.animate([{ transform: away }, { transform: 'none' }], { duration: 1100, delay: 320 + i * 45, easing: SPRING, fill: 'backwards' }));
    });
    return () => { gone = true; };
  }, [opening]);

  useEffect(() => {
    if (!gather || still()) return undefined;
    caught.current = true;
    const runs = behindBill(root.current).map(({ el: one, away }, i) => one.animate([{ transform: 'none' }, { transform: away }], { duration: 440, delay: i * 35, easing: 'cubic-bezier(0.5, -0.2, 0.7, 0.4)', fill: 'forwards' }));
    // It didn't work out (no connection): they come back
    return () => { caught.current = false; runs.forEach((r) => { r.updatePlaybackRate(-1); r.play(); }); };
  }, [gather]);

  useEffect(() => {
    if (still()) return undefined;
    const el = root.current;
    const start = performance.now() + (opening ? 1500 : 0);
    const all = [...el.querySelectorAll('.thing')].map((node, i) => ({
      ...set[i], node, pose: node.querySelector('.pose'), hubs: [...node.querySelectorAll('.hub img')],
      sx: 0, sy: 0, sr: 0, vx: 0, vy: 0, vr: 0, phase: i * 1.7, next: start + set[i].first * 1000, away: false, puffed: 0,
      ground: set[i].name === 'taxi' || set[i].name === 'suitcase',
    }));
    const puffs = [...el.querySelectorAll('.puffs i')];
    let puff = 0;
    let mouse = null;
    let until = performance.now() + REST_AFTER;
    let drift = 0; // 0 = still, 1 = drifting
    let last = 0;
    let frame = 0;
    const typing = () => document.activeElement?.matches('input, select');
    const measure = () => all.forEach((t) => {
      Object.assign(t, { w: t.node.offsetWidth, h: t.node.offsetHeight, page: el.offsetWidth });
      Object.assign(t, { cx: t.node.offsetLeft + t.w / 2, cy: t.node.offsetTop + t.h / 2, reach: t.w / 2 + 90, run: t.w * (t.place === 'q' ? 1.5 : 1.3) });
    });

    // What they leave behind: a dotted line, exhaust, steam
    const leave = (t, p, now) => {
      const every = { plane: 95, taxi: 130, coffee: 330 }[t.name];
      if (!every || p.go < 0.35 || now - t.puffed < every) return;
      t.puffed = now;
      const one = puffs[puff++ % PUFFS];
      one.className = t.name;
      const [dx, dy] = { plane: [-0.5, 0], taxi: [-0.5, 0.36], coffee: [Math.sin(now) * 0.12, -0.5] }[t.name];
      const a = t.name === 'plane' ? ((p.r - 24) * Math.PI) / 180 : 0;
      const [x, y] = [t.cx + t.sx + p.x + (dx * Math.cos(a) - dy * Math.sin(a)) * t.w, t.cy + t.sy + p.y + (dx * Math.sin(a) + dy * Math.cos(a)) * (t.name === 'plane' ? t.w : t.h)];
      const from = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
      const [to, lasts, seen] = {
        plane: [`${from} rotate(${p.r - 24}deg) scale(0.6)`, 1500, 0.9],
        taxi: [`translate(${x - 26}px, ${y - 16}px) scale(1.7)`, 700, 0.6],
        coffee: [`translate(${x + Math.sin(now * 7) * 14}px, ${y - t.w * 0.55}px) scale(1.8)`, 1500, 0.7],
      }[t.name];
      one.animate([{ transform: `${from} rotate(${t.name === 'plane' ? p.r - 24 : 0}deg) scale(${t.name === 'plane' ? 1 : 0.5})`, opacity: t.name === 'coffee' ? 0 : seen }, { opacity: seen, offset: 0.3 }, { transform: to, opacity: 0 }], { duration: lasts, easing: 'ease-out' });
    };

    const step = (now) => {
      const dt = Math.min(0.032, (now - last) / 1000 || 0.016);
      last = now;
      if (caught.current) { frame = 0; return; }
      const awake = now < until && !typing();
      drift += ((awake ? 1 : 0) - drift) * Math.min(1, dt * 1.6);
      let busy = awake || drift > 0.01;
      for (const t of all) {
        // Its own move, now and then
        if (!t.move && awake && now > t.next && t.w) { t.move = MOVES[t.name](t); t.began = now; }
        let p = { x: t.away ? t.run : 0, y: 0, r: 0, go: 0 };
        if (t.move) {
          const k = Math.min(1, (now - t.began) / 1000 / t.move.lasts);
          p = t.move.at(k);
          leave(t, p, now);
          busy = true;
          if (k === 1) {
            t.move = null;
            t.next = now + t.then * (0.8 + Math.random() * 0.5) * 1000;
            if (t.name === 'suitcase') t.away = !t.away;
          }
        }
        // On top of that it drifts, unless it stands on the ground, and makes way for the mouse
        t.phase += dt * drift; // slows down where it is, instead of sliding back
        let [x, y, r] = t.ground ? [0, 0, 0] : [Math.sin(t.phase * 0.7) * 5 * t.near, Math.sin(t.phase) * 11 * t.near, Math.sin(t.phase * 0.55) * 4];
        if (mouse) {
          x -= (mouse.x / innerWidth - 0.5) * 34 * t.near;
          if (!t.ground) y -= (mouse.y / innerHeight - 0.5) * 24 * t.near;
          const dx = t.cx + p.x - mouse.x;
          const dy = t.cy + p.y - mouse.y;
          const d = Math.hypot(dx, dy) || 1;
          if (d < t.reach && !(t.ground && t.move)) {
            const push = (1 - d / t.reach) * 56;
            x += (dx / d) * push;
            if (!t.ground) { y += (dy / d) * push; r += (dx / d) * push * 0.3; }
            if (!t.move && d < t.w * 0.45) t.next = Math.min(t.next, now); // pointed at: off it goes
          }
        }
        t.vx += ((x - t.sx) * 70 - t.vx * 11) * dt;
        t.vy += ((y - t.sy) * 70 - t.vy * 11) * dt;
        t.vr += ((r - t.sr) * 70 - t.vr * 9) * dt;
        t.sx += t.vx * dt;
        t.sy += t.vy * dt;
        t.sr += t.vr * dt;
        if (Math.abs(t.vx) + Math.abs(t.vy) + Math.abs(t.vr) > 0.4) busy = true;
        t.node.style.transform = `translate3d(${(t.sx + p.x).toFixed(2)}px, ${(t.sy + p.y).toFixed(2)}px, 0)`;
        t.pose.style.transform = `rotate(${(t.sr + p.r).toFixed(2)}deg)${p.flip ? ` rotateY(${p.flip.toFixed(1)}deg)` : ''}`;
        if (t.hubs.length) { const turned = (((p.roll || 0) + t.sx) / (t.w * 0.107)) * 57.3; t.hubs.forEach((h) => { h.style.transform = `rotate(${turned.toFixed(1)}deg)`; }); }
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
    document.addEventListener('visibilitychange', onOut);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', measure);
      document.removeEventListener('pointermove', onMove);
      document.documentElement.removeEventListener('pointerleave', onOut);
      document.removeEventListener('focusout', onLeft);
      document.removeEventListener('visibilitychange', onOut);
    };
  }, [set, opening]);

  return (
    <div className="things" aria-hidden="true" ref={root}>
      {set.map(({ name, place }) => {
        const [src, width, height] = PICTURES[name];
        return (
          <div key={place} className={`thing is-${name} at-${place}`}>
            <div className="fly">
              {(name === 'taxi' || name === 'suitcase') && <i className="shade" />}
              <div className="pose">
                <img src={src} alt="" width={width} height={height} decoding="async" />
                {name === 'taxi' && [1, 2].map((n) => <span key={n} className={`hub hub-${n}`}><img src={hub} alt="" width="72" height="72" /></span>)}
              </div>
            </div>
          </div>
        );
      })}
      <div className="puffs">{Array.from({ length: PUFFS }, (_, i) => <i key={i} />)}</div>
    </div>
  );
}

/** Each thing with the transform that puts it behind the middle of the bill, out of sight. */
function behindBill(el) {
  const bill = document.querySelector('.bill-form')?.getBoundingClientRect();
  if (!bill) return [];
  return [...el.querySelectorAll('.fly')].map((one) => {
    const r = one.getBoundingClientRect();
    const [x, y] = [bill.left + bill.width / 2 - r.left - r.width / 2, bill.top + bill.height / 2 - r.top - r.height / 2];
    return { el: one, away: `translate(${x.toFixed()}px, ${y.toFixed()}px) scale(0.45) rotate(${x > 0 ? 50 : -50}deg)` };
  });
}
