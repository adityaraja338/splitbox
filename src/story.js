// The trip on the small round world (components/World.jsx), as a function of time. Pure, so it can be tested.
// Two suitcases, one in the colour of each half of the bill, leave home, take a taxi, fly, lie on the beach, eat, sleep in a
// hotel and come home. They take turns paying, and each time a coin flies to the bill. At home the one who paid less gives the
// other a coin: settled. No words, so the order of things has to say it.
//
// Places on the world are angles (degrees, clockwise, home = 0); the world turns so that `view` is on top. Sizes are in
// units of `--u` (home.css).
export const RADIUS = 600;
export const LASTS = 34; // seconds, the same picture at the start and the end
export const HOP = 0.6;

const clamp = (k) => Math.min(1, Math.max(0, k));
const ease = (k) => k * k * (3 - 2 * k);
const part = (t, from, to) => clamp((t - from) / (to - from));
const mix = (a, b, k) => a + (b - a) * k;

/** What stands where. `h`: how high it floats, `w`: its width. */
export const PLACES = [
  { name: 'tree', at: -28, w: 74 }, { name: 'house', at: -16, w: 156 }, { name: 'pine', at: 19, w: 56 }, { name: 'tree', at: 33, w: 66 },
  { name: 'tower', at: 78, w: 100 },
  { name: 'cloud', at: 92, w: 92, h: 128 }, { name: 'cloud', at: 117, w: 70, h: 40 }, { name: 'cloud', at: 138, w: 104, h: 136 },
  { name: 'palm', at: 181, w: 116 }, { name: 'parasol', at: 197, w: 138 }, { name: 'palm', at: 210, w: 92 },
  { name: 'stand', at: 233, w: 120 }, { name: 'tree', at: 246, w: 64 },
  { name: 'hotel', at: 262, w: 104 }, { name: 'pine', at: 297, w: 58 }, { name: 'pine', at: 303, w: 44 }, { name: 'tree', at: 316, w: 72 },
];

// [from, to, where to]: between these it stands still
const TURNS = [[2.3, 5, 56], [6.5, 12, 168], [13.6, 15.2, 190], [17.2, 19.2, 222], [21.8, 23.8, 270], [27.4, 30.6, 360]];

export function view(t) {
  let at = 0;
  for (const [a, b, to] of TURNS) {
    if (t < b) return mix(at, to, ease(part(t, a, b)));
    at = to;
  }
  return at;
}

const TAXI = 6; // it waits this far to the right, and is on top while it drives
export function taxi(t) {
  const now = view(t);
  if (t < 5) return now + TAXI * (1 - ease(part(t, 2.3, 3.4)));
  if (t < 14) return 56; // waits at the airport
  if (t < 27.4) return 279; // another one, at the hotel
  return now + mix(9, 0, ease(part(t, 27.4, 28.4))) + TAXI * ease(part(t, 29.6, 30.6));
}

/** The plane: { at, h, r } (r: nose up is negative). */
export function plane(t) {
  const now = view(t);
  if (t < 6.5) return { at: 70, h: 0, r: 0 };
  if (t > 12) return { at: 176, h: 0, r: 0 };
  const up = ease(part(t, 7, 8.8));
  const down = ease(part(t, 10.2, 11.8));
  return {
    at: now + mix(mix(14, 1, ease(part(t, 6.5, 9))), 8, ease(part(t, 10, 12))),
    h: 92 * (up - down) + Math.sin(t * 2.4) * 4 * (up - down),
    r: -13 * Math.sin(Math.PI * part(t, 6.8, 9)) + 7 * Math.sin(Math.PI * part(t, 10, 11.6)),
  };
}

// Where a suitcase can be. `i`: 0 = white, 1 = mint. { at, h, r, s: size }
const SPOTS = {
  home: (i) => ({ at: -6.2 + 3.8 * i, h: 0, r: 0 }),
  back: (i) => ({ at: 353.8 + 3.8 * i, h: 0, r: 0 }),
  roof: (i, t) => ({ at: taxi(t) - 1.9 + 3.3 * i, h: 73 + Math.sin(t * 19 + i) * 0.7 * moving(t), r: 0 }),
  wings: (i, t) => { const p = plane(t); return { at: p.at - 2.2 + 3.4 * i, h: p.h + 53, r: p.r }; },
  walk: (i, t) => ({ at: view(t) - 4.4 + 4.4 * i, h: 0, r: 9 * moving(t) }),
  lounge: (i, t) => (i ? { at: 191, h: 0, r: -12 + Math.sin(t * 2) * 2 } : { at: 196.2, h: 25, r: -62 }),
  door: () => ({ at: 261.6, h: 3, r: 0, s: 0 }),
};
/** How fast the world turns, 0 to 1. */
export function moving(t) {
  const on = TURNS.find(([a, b]) => t > a && t < b);
  return on ? Math.min(1, Math.sin(Math.PI * part(t, on[0], on[1])) * 1.6) : 0;
}

// [when, where to, how high the hop]
const PATHS = [
  [[0, 'home'], [0.9, 'roof', 60], [5.4, 'wings', 70], [12.5, 'walk', 50], [15.4, 'lounge', 46], [16.7, 'walk', 30], [24.3, 'door', 26], [26.2, 'roof', 70], [30.9, 'back', 50]],
  [[0, 'home'], [1.4, 'roof', 60], [5.7, 'wings', 70], [12.8, 'walk', 50], [15.3, 'lounge', 8], [16.8, 'walk', 8], [24.7, 'door', 26], [26.6, 'roof', 70], [31.3, 'back', 50]],
];

export function suitcase(i, t) {
  const n = PATHS[i].findLastIndex(([when]) => t >= when);
  const [when, name, high] = PATHS[i][n];
  const to = { s: 1, ...SPOTS[name](i, t) };
  const k = part(t, when, when + HOP);
  if (n === 0 || k === 1) return { ...to, squash: n ? Math.sin(Math.PI * part(t, when + HOP, when + HOP + 0.22)) : 0 };
  const from = { s: 1, ...SPOTS[PATHS[i][n - 1][1]](i, t) };
  const m = ease(k);
  return { at: mix(from.at, to.at, m), h: mix(from.h, to.h, m) + 4 * k * (1 - k) * high, r: mix(from.r, to.r, m), s: to.s ? mix(from.s, 1, Math.min(1, m * 2)) : mix(1, 0, clamp((m - 0.5) * 2)), squash: 0 };
}

/** Who pays when. White three times, mint twice. */
export const COINS = [{ t: 5, by: 0 }, { t: 13.5, by: 1 }, { t: 20.4, by: 0 }, { t: 25.3, by: 1, from: 'hotel' }, { t: 30.7, by: 0 }];
export const COIN_LASTS = 1.5; // up out of the suitcase, then to the bill
export const SETTLED = [32.1, 33]; // and the coin from mint to white

/** The slices of pizza: how big (0 to 1), and how far between the stand (0) and the suitcase (1). */
export function slice(i, t) {
  const t0 = 19.2 + i * 0.25;
  return { s: ease(part(t, t0, t0 + 0.35)) * (1 - ease(part(t, t0 + 1.25, t0 + 1.6))), k: ease(part(t, t0 + 0.1, t0 + 0.7)) };
}

/** The sun and the moon cross the sky, 0 = left of the page, 1 = behind the bill. And how dark it is. */
export const sun = (t) => (t < 24 ? mix(0.22, 1, part(t, 0, 23.6)) : mix(-0.25, 0.22, ease(part(t, 26, LASTS))));
export const moon = (t) => mix(-0.25, 1, part(t, 21, 29.5));
export const night = (t) => ease(part(t, 22, 24)) * (1 - ease(part(t, 26, 27.6)));

/** Calm moments, when everyone sits or stands: it stops at the next one when someone starts typing. At most 5.5s apart. */
export const STOPS = [2.26, 5, 6.5, 12, 15.2, 16.4, 19.2, 23.8, 27.4, 30.6, 33.5];
