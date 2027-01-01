import { describe, expect, it } from 'vitest';
import { COINS, COIN_LASTS, LASTS, PLACES, SETTLED, moon, night, plane, suitcase, sun, taxi, view } from './story.js';

const times = Array.from({ length: LASTS * 50 }, (_, i) => i / 50);
const all = (t) => [view(t), night(t), ...[0, 1].flatMap((i) => { const c = suitcase(i, t); return [c.at, c.h, c.r, c.s * 50]; })];

describe('the trip on the small world', () => {
  it('never jumps', () => {
    times.slice(1).forEach((t, i) => all(t).forEach((v, n) => expect(Math.abs(v - all(times[i])[n]), `${n} at ${t}`).toBeLessThan(12)));
  });

  it('ends as it starts, once round', () => {
    const end = LASTS - 1e-6;
    expect(view(end)).toBe(view(0) + 360);
    for (const i of [0, 1]) {
      const [a, b] = [suitcase(i, 0), suitcase(i, end)];
      expect([b.at - 360, b.h, b.r, b.s]).toEqual([expect.closeTo(a.at), a.h, a.r, a.s]);
    }
    expect(taxi(end) - 360).toBeCloseTo(taxi(0));
    expect(sun(end)).toBeCloseTo(sun(0));
    expect(night(0) + night(end)).toBe(0);
  });

  it('the taxi and the plane only change places out of sight', () => {
    const r = (t, f) => Math.abs(((f - view(t) + 540) % 360) - 180); // how far from the top
    times.slice(1).forEach((t, i) => {
      if (Math.abs(taxi(t) - taxi(times[i])) > 5) expect(Math.min(r(t, taxi(t)), r(times[i], taxi(times[i])))).toBeGreaterThan(60);
      expect(Math.abs(plane(t).at - plane(times[i]).at)).toBeLessThan(5);
    });
    expect(moon(20)).toBeLessThan(0);
  });

  it('every coin has time to arrive, and the one who paid less settles up at the end', () => {
    COINS.slice(1).forEach((c, i) => expect(c.t).toBeGreaterThan(COINS[i].t + COIN_LASTS));
    expect(SETTLED[0]).toBeGreaterThanOrEqual(COINS.at(-1).t + COIN_LASTS - 0.2);
    expect(COINS.filter((c) => c.by === 0).length).toBe(COINS.filter((c) => c.by === 1).length + 1);
  });

  it('places are in order round the world', () => {
    expect(PLACES.map((p) => p.at)).toEqual(PLACES.map((p) => p.at).toSorted((a, b) => a - b));
  });
});
