import plane from './images/things/thing-plane.webp';
import { TAKEOFF, takeoff } from './moves.js';
import { afterTransition, whenMoving } from './transition.js';

// On phones the Start button is a runway (computers have World.jsx): while the trip is being made a little plane rolls along
// it (.h-plane, home.css), and when it's there the plane lifts off. On a quick connection the trip opens once it's well in the
// air: opening at once hid the take-off. Loading counts as part of that time, so a slow trip never waits any longer for the plane.
const STEPS = 30;
const DASHES = 14;
// Counted from the tap
const LIFT = 600; // it lifts off now at the earliest
const OPEN = 1300; // and the trip opens; if loading took longer, at once
const until = (time) => new Promise((done) => { if (time > Date.now()) setTimeout(done, time - Date.now()); else done(); });
const skip = () => window.matchMedia('(min-width: 840px) and (min-height: 560px), (prefers-reduced-motion: reduce)').matches;

/** The picture's address once it's loaded, or null. Call once a trip is being filled in: phones only load it then. */
export async function loadPlane() {
  if (skip()) return null;
  const img = new Image();
  img.src = plane;
  return img.decode().then(() => plane, () => null);
}

/** Wait for this, then open the trip at once. `small`: the plane on the button, if there is one. `since`: when the button was tapped. */
export async function liftOff(small, since) {
  if (!small || skip()) return;
  await until(since + LIFT);
  if (!small.isConnected) return; // they went to another page
  const box = small.getBoundingClientRect(); // level, so it's turned: only its middle counts
  const w = Math.min(104, innerWidth * 0.25);
  const path = takeoff({ page: innerWidth, w, from: [box.left + box.width / 2, box.top + box.height / 2], size: small.offsetWidth / w });
  const sky = document.createElement('div');
  sky.className = 'takeoff';
  sky.setAttribute('aria-hidden', 'true');
  const at = ({ x, y }) => `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
  const flights = [];
  const add = (el, frames, options) => { sky.append(el); flights.push(el.animate(frames, { fill: 'both', ...options })); };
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
  setTimeout(() => afterTransition(() => sky.remove()), TAKEOFF + 1500); // removing it during a page change would cut that off
  await until(since + OPEN);
  // The screen stands still for a moment before the page changes: so does the plane, or it would jump
  flights.forEach((a) => a.pause());
  setTimeout(() => whenMoving(() => flights.forEach((a) => a.play())), 0);
}
