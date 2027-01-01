import plane from './images/things/thing-plane.webp';
import { TAKEOFF, takeoff } from './moves.js';
import { whenMoving } from './transition.js';

// On phones the Start button is a runway (computers have Things.jsx): while the trip is being made a little plane rolls along
// it (.h-plane, home.css), and when it's there the plane lifts off, over the trip that opens. Nothing ever waits for it.
const STEPS = 30;
const DASHES = 14;
const skip = () => window.matchMedia('(min-width: 840px) and (min-height: 560px), (prefers-reduced-motion: reduce)').matches;

/** The picture's address once it's loaded, or null. Call once a trip is being filled in: phones only load it then. */
export async function loadPlane() {
  if (skip()) return null;
  const img = new Image();
  img.src = plane;
  return img.decode().then(() => plane, () => null);
}

/** Call right before the new trip opens. `small`: the plane on the button, if there is one. */
export function liftOff(small) {
  if (!small || skip()) return;
  const box = small.getBoundingClientRect(); // level, so it's turned: only its middle counts
  const w = Math.min(104, innerWidth * 0.25);
  const path = takeoff({ page: innerWidth, w, from: [box.left + box.width / 2, box.top + box.height / 2], size: small.offsetWidth / w });
  const sky = document.createElement('div');
  sky.className = 'takeoff';
  sky.setAttribute('aria-hidden', 'true');
  const at = ({ x, y }) => `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
  const flights = [];
  const add = (el, frames, options) => { sky.append(el); const a = el.animate(frames, { fill: 'both', ...options }); a.pause(); flights.push(a); };
  for (let i = 1; i <= DASHES; i++) {
    const k = (i + 1) / (DASHES + 3);
    const p = path(k);
    const turn = `${at(p)} rotate(${p.way.toFixed(1)}deg)`;
    add(document.createElement('i'), [{ opacity: 0, transform: turn }, { opacity: 0.7, transform: turn, offset: 0.25 }, { opacity: 0, transform: turn }], { delay: (k + 0.07) * TAKEOFF, duration: 520 });
  }
  const img = small.cloneNode();
  img.className = '';
  img.width = w;
  img.style.margin = `${-w / 2}px`;
  add(img, Array.from({ length: STEPS + 1 }, (_, i) => path(i / STEPS)).map((p) => ({ transform: `${at(p)} rotate(${p.r.toFixed(1)}deg) scale(${p.size.toFixed(3)})` })), { duration: TAKEOFF });
  document.body.append(sky);
  small.style.visibility = 'hidden'; // this one has taken over
  // Once the page change is under way: the screen stands still for a moment before it
  setTimeout(() => whenMoving(() => flights.forEach((a) => a.play())), 0);
  setTimeout(() => sky.remove(), TAKEOFF + 1500);
}
