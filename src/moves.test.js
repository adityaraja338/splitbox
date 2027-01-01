import { describe, expect, it } from 'vitest';
import { MOVES, drive, takeoff } from './moves.js';

const at = { cx: 400, cy: 160, w: 180, page: 1440, run: 200 };
describe('moves of the loose things', () => {
  it('sets off and brakes without a jump', () => {
    expect(drive(0).s).toBe(0);
    expect(drive(1).s).toBe(1);
    for (let k = 0; k < 1; k += 0.01) expect(drive(k + 0.01).s - drive(k).s).toBeLessThan(0.014);
  });
  it.each(['taxi', 'plane', 'coin', 'pizza', 'coffee'])('%s ends where it began', (name) => {
    for (const swoop of [false, true]) {
      const m = MOVES[name]({ ...at, swoop });
      for (const k of [0, 1]) {
        const p = m.at(k);
        expect(Math.abs(p.x)).toBeLessThan(1);
        expect(Math.abs(p.y)).toBeLessThan(1);
        expect(Math.abs(p.r % 360)).toBeLessThan(0.01);
      }
    }
  });
  it.each([['taxi', false], ['plane', false], ['plane', true]])('%s only changes sides out of sight', (name, swoop) => {
    const m = MOVES[name]({ ...at, swoop });
    const seen = (p) => at.cx + p.x > -at.w / 2 && at.cx + p.x < at.page + at.w / 2 && at.cy + p.y > -at.w / 2;
    let last = m.at(0);
    for (let k = 0.001; k <= 1; k += 0.001) {
      const p = m.at(k);
      if (Math.hypot(p.x - last.x, p.y - last.y) > 30) expect([seen(last), seen(p)]).toEqual([false, false]);
      last = p;
    }
  });
  it('the suitcase rolls away, and back the next time', () => {
    expect(MOVES.suitcase(at).at(1).x).toBeCloseTo(200);
    expect(MOVES.suitcase({ ...at, away: true }).at(0).x).toBeCloseTo(200);
    expect(MOVES.suitcase({ ...at, away: true }).at(1).x).toBeCloseTo(0);
  });
});

describe('takeoff', () => {
  for (const [page, top] of [[320, 220], [412, 308], [412, 60], [844, 60]]) {
    it(`climbs from the bill and leaves at the top right (${page} wide, bill at ${top})`, () => {
      const at = takeoff({ page, w: 90, top });
      const all = Array.from({ length: 101 }, (_, i) => at(i / 100));
      all.slice(1).forEach((p, i) => { expect(p.x).toBeGreaterThan(all[i].x); expect(p.y).toBeLessThanOrEqual(all[i].y); });
      expect(all[0].seen).toBe(0);
      expect(all[0].y).toBe(top);
      expect(all.at(-1).x - 45).toBeGreaterThan(page); // gone
      expect(all.at(-1).y).toBeGreaterThan(0);
    });
  }
});
