import { describe, expect, it } from 'vitest';
import { takeoff } from './moves.js';

describe('takeoff', () => {
  for (const [page, y] of [[320, 510], [412, 597], [412, 300], [844, 320], [1280, 526], [2560, 749]]) {
    it(`lifts off the button, flat at first, and leaves on the right (${page} wide, button at ${y})`, () => {
      const at = takeoff({ page, w: 90, from: [60, y], size: 0.5 });
      const all = Array.from({ length: 101 }, (_, i) => at(i / 100));
      all.slice(1).forEach((p, i) => { expect(p.x).toBeGreaterThan(all[i].x); expect(p.y).toBeLessThan(all[i].y); });
      expect([all[0].x, all[0].y, all[0].r, all[0].size]).toEqual([60, y, 24, 0.5]); // where it was, level
      expect(Math.abs(all[5].way)).toBeLessThan(20);
      expect(all.at(-1).x - 45).toBeGreaterThan(page); // gone
      expect(all.at(-1).y).toBeGreaterThan(0);
    });
  }
});
