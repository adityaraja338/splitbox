// How the plane takes off (takeoff.js). Pure, so it can be tested.
const mix = (a, b, k) => a + (b - a) * k;
const ease = (k) => k * k * (3 - 2 * k);

export const TAKEOFF = 1400; // ms
/**
 * When a trip starts or is opened by its code: off the button (`from` = where the plane is on it, `size` = how big compared to in the air),
 * flat at first, then climbing, and out of the page on the right.
 * (k) => where its middle is on the screen, `way`: which way it goes, `r`: how the picture is turned, `size`.
 */
export function takeoff({ page, w, from: [x0, y0], size }) {
  const spot = (k) => {
    const u = 0.3 * k + 0.7 * k * k; // gathers speed
    return [mix(x0, page + w, u), mix(y0, y0 * 0.1, u ** 1.5)];
  };
  return (k) => {
    const [x, y] = spot(k);
    const [x1, y1] = spot(Math.max(0, k - 0.01));
    const [x2, y2] = spot(Math.min(1, k + 0.01));
    const way = k === 0 ? 0 : (Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI;
    return { x, y, way, r: way + 24, size: mix(size, 1, ease(Math.min(1, k / 0.55))) };
  };
}
