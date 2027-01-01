import plane from './images/things/thing-plane.webp';
import { TAKEOFF, takeoff } from './moves.js';
import { whenMoving } from './transition.js';

// On phones, starting a trip sends a little plane over the top of the screen, once (computers have Things.jsx).
// It flies in a layer of its own, on top of the page change, and nothing ever waits for it.
const STEPS = 30;
const DASHES = 12;
const skip = () => window.matchMedia('(min-width: 840px) and (min-height: 560px), (prefers-reduced-motion: reduce)').matches;

let picture = null;
/** Call as soon as a trip is being filled in: phones only load the picture then. */
export function readyPlane() {
  if (picture || skip()) return;
  picture = new Image();
  picture.src = plane;
  picture.decode().catch(() => { picture = null; }); // no connection: try again later
}

/** Call right before the new trip opens. `bill`: what it takes off from. */
export function flyPlane(bill) {
  if (skip() || !picture?.complete || !picture.naturalWidth) return;
  const size = Math.min(104, innerWidth * 0.25);
  const path = takeoff({ page: innerWidth, w: size, top: Math.max(size, bill.getBoundingClientRect().top) });
  const sky = document.createElement('div');
  sky.className = 'takeoff';
  sky.setAttribute('aria-hidden', 'true');
  const at = ({ x, y }) => `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
  const flights = [];
  const add = (el, frames, options) => { sky.append(el); const a = el.animate(frames, { fill: 'both', ...options }); a.pause(); flights.push(a); return a; };
  for (let i = 1; i <= DASHES; i++) {
    const k = i / (DASHES + 2);
    const p = path(k);
    const turn = `${at(p)} rotate(${p.way.toFixed(1)}deg)`;
    add(document.createElement('i'), [{ opacity: 0, transform: turn }, { opacity: 0.7, transform: turn, offset: 0.25 }, { opacity: 0, transform: turn }], { delay: (k + 0.07) * TAKEOFF, duration: 520 });
  }
  const img = picture.cloneNode();
  img.width = size;
  img.style.margin = `${-size / 2}px`;
  const frames = Array.from({ length: STEPS + 1 }, (_, i) => path(i / STEPS)).map((p) => ({ transform: `${at(p)} rotate(${p.r.toFixed(1)}deg) scale(${p.size.toFixed(3)})`, opacity: p.seen }));
  add(img, frames, { duration: TAKEOFF });
  document.body.append(sky);
  // Once the page change is under way: the screen stands still for a moment before it
  setTimeout(() => whenMoving(() => flights.forEach((a) => a.play())), 0);
  setTimeout(() => sky.remove(), TAKEOFF + 1500);
}
