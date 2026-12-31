import { describe, expect, it } from 'vitest';
import { standing } from './standing.js';

const trip = (more) => ({ people: [{ id: 'a', name: 'Asha' }, { id: 'r', name: 'Ravi' }, { id: 'd', name: 'Dev' }], ...more });
const exp = (id, paidBy, amount, date, ...who) => ({ id, type: 'expense', title: id, paidBy, amount, date, split: { mode: 'equal', parts: Object.fromEntries(who.map((w) => [w, 1])) } });
const LIST = [exp('villa', 'a', 90000, '2026-12-01', 'a', 'r', 'd'), exp('lunch', 'r', 30000, '2026-12-03', 'a', 'r', 'd'), { ...exp('gone', 'r', 5000, '2026-12-04', 'a'), deletedAt: 1 }];

describe('a trip at a glance', () => {
  it('what is spent, and the latest first, without deleted ones', () => {
    const s = standing(trip(), LIST, 'a');
    expect(s.where.reduce((a, c) => a + c.amount, 0)).toBe(s.total);
    expect([s.total, s.count, s.latest.map((e) => e.id)]).toEqual([120000, 2, ['lunch', 'villa']]);
  });
  it('where you stand, and with whom', () => {
    expect(standing(trip(), LIST, 'a').mine).toEqual({ self: 'You', amount: 50000, with: [{ id: 'd', name: 'Dev', many: false, amount: 40000 }, { id: 'r', name: 'Ravi', many: false, amount: 10000 }] });
    expect(standing(trip(), LIST, 'd').mine).toMatchObject({ amount: -40000, with: [{ id: 'a', amount: -40000 }] });
  });
  it('without simplifying: directly, like the trip page', () => {
    expect(standing(trip({ simplify: false }), LIST, 'd').mine.with.map((w) => [w.id, w.amount])).toEqual([['a', -30000], ['r', -10000]]);
  });
  it('paying back counts, and isn’t spending', () => {
    const s = standing(trip(), [...LIST, { id: 'p', type: 'payment', from: 'd', to: 'a', amount: 40000, date: '2026-12-05' }], 'd');
    expect([s.mine.amount, s.mine.with, s.total, s.latest[0].id]).toEqual([0, [], 120000, 'p']);
  });
  it('a shared balance goes together', () => {
    const s = standing(trip({ personMeta: { r: { group: 'g' }, d: { group: 'g' } } }), LIST, 'd');
    expect(s.mine).toEqual({ self: 'You & Ravi', amount: -50000, with: [{ id: 'a', name: 'Asha', many: false, amount: -50000 }] });
    expect(standing(trip({ personMeta: { r: { group: 'g' }, d: { group: 'g' } } }), LIST, 'a').mine.with[0]).toMatchObject({ name: 'Ravi & Dev', many: true });
  });
  it('not known who you are, or taken out of the trip: no balance', () => {
    expect(standing(trip(), LIST, null).mine).toBe(null);
    expect(standing(trip({ personMeta: { d: { removed: true } } }), LIST, 'd').mine).toBe(null);
  });
});
