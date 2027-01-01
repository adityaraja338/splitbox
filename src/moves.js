// How the loose things on the home page move (components/Things.jsx). Pure, so it can be tested.
// A move is { lasts: seconds, at(k) }, k going from 0 to 1. at() gives where the thing is from its own place:
// x, y in px, r = turned (degrees), flip = turned round its upright axis, go = how fast it's going (0 to 1).
const TAU = Math.PI * 2;
const mix = (a, b, k) => a + (b - a) * k;
const ease = (k) => k * k * (3 - 2 * k);

/** Sets off gently, keeps one speed, brakes gently. { s: how far, v: how fast (1 = full), a: 1 setting off, -1 braking } */
export function drive(k, ramp = 0.25) {
  const top = 1 / (1 - ramp);
  if (k < ramp) return { s: (top * k * k) / (2 * ramp), v: k / ramp, a: Math.sin((k / ramp) * Math.PI) };
  if (k > 1 - ramp) return { s: 1 - (top * (1 - k) ** 2) / (2 * ramp), v: (1 - k) / ramp, a: -Math.sin(((1 - k) / ramp) * Math.PI) };
  return { s: top * (k - ramp / 2), v: 1, a: 0 };
}

/** Out of the page on the right and back in on the left. `cx`: its place, `w`: its width, `page`: the page's width. */
function across(s, { cx, w, page }) {
  const far = s * (page + 2 * w);
  return far > page - cx + w ? far - page - 2 * w : far;
}
const long = (page, w, speed) => (page + 2 * w) / speed;

export const MOVES = {
  taxi: (t) => ({
    lasts: long(t.page, t.w, 460) / 0.75,
    at(k) {
      const { s, v, a } = drive(k);
      return { x: across(s, t), y: v * Math.sin(k * 130) * 0.9, r: a * -2.6, roll: s * (t.page + 2 * t.w), go: v };
    },
  }),
  // Leans over like someone pushes it, rolls, and stands up again. Every other time back to where it was
  suitcase: (t) => ({
    lasts: 2.6,
    at(k) {
      const d = t.away ? -1 : 1;
      const { s, v, a } = drive(Math.min(1, Math.max(0, (k - 0.1) / 0.75)), 0.35);
      const lean = k < 0.1 ? ease(k / 0.1) : k > 0.8 ? Math.cos(((k - 0.8) / 0.2) * TAU * 1.25) * (1 - (k - 0.8) / 0.2) : 1;
      return { x: (t.away ? 1 - s : s) * t.run, y: 0, r: d * (lean * 9 + a * 2), go: v };
    },
  }),
  plane: (t) => ({
    lasts: t.swoop ? 5 : long(t.page, t.w, 330) / 0.78,
    at(k) {
      const path = (q) => {
        const { s } = drive(q, 0.3);
        if (!t.swoop) return [across(s, t), -Math.sin(s * TAU) * t.w * 0.16];
        // Up and out over the top on the right, and down again from the left
        const u = s < 0.5 ? s * 2 : s * 2 - 2;
        return [u * t.page * 0.24, -u * u * (t.cy + t.w)];
      };
      const [x, y] = path(k);
      const [x2, y2] = path(Math.min(1, k + 0.002));
      const [x1, y1] = path(Math.max(0, k - 0.002));
      const go = Math.min(1, drive(k, 0.3).v * 2);
      const ahead = Math.abs(x2 - x1) > t.page / 3 ? 0 : (Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI; // not while it's put on the other side
      return { x, y, r: mix(0, ahead + 24, go), go }; // the picture itself points up by 24°
    },
  }),
  coin: (t) => ({ lasts: 1.3, at: (k) => ({ x: 0, y: -4 * k * (1 - k) * t.w * 1.1, r: 0, flip: ease(k) * 720, go: 0 }) }),
  pizza: (t) => ({ lasts: 1.4, at: (k) => ({ x: 0, y: -4 * k * (1 - k) * t.w * 0.9, r: ease(k) * 360, go: 0 }) }),
  coffee: () => ({ lasts: 3, at: (k) => ({ x: 0, y: 0, r: Math.sin(k * TAU * 2) * 4 * (1 - k), go: 1 }) }),
};

export const TAKEOFF = 1300; // ms
/**
 * On phones, when a trip starts: up from behind the bill (`top` = its top edge) at the left, and out of the page at the top right.
 * (k) => where its middle is on the screen, `way`: which way it goes, `r`: how the picture is turned, `size`, `seen`.
 */
export function takeoff({ page, w, top }) {
  const spot = (k) => {
    const u = 0.35 * k + 0.65 * k * k; // gathers speed
    return [mix(page * 0.16, page + w, u), mix(top, Math.min(top * 0.3, w * 0.75), Math.sin((u * Math.PI) / 2))];
  };
  return (k) => {
    const [x, y] = spot(k);
    const [x1, y1] = spot(Math.max(0, k - 0.01));
    const [x2, y2] = spot(Math.min(1, k + 0.01));
    const way = (Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI;
    const near = ease(Math.min(1, k / 0.3));
    return { x, y, way, r: way + 24, size: mix(0.45, 1, near), seen: Math.min(1, k / 0.1) };
  };
}
