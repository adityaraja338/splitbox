import { describe, it, expect } from 'vitest';
import { planSplit, seedManual, splitProblem } from './split.js';
import { expenseShares, canRestore } from './logic.js';

const ids = ['a', 'b', 'c'];
const plan = (mode, manual, amount = 90000, more = {}) => planSplit({ mode, amount, ids, manual, ...more });
// Save, then reopen the way the form does
const reopen = (mode, p, amount) => {
  const seed = seedManual({ mode, parts: p.parts, manual: p.manual }, amount);
  return { manual: seed[mode], precise: seed.precise };
};
const money = (mode, p, amount) => expenseShares({ amount, split: { mode, parts: p.parts } });

describe('exact split', () => {
  it('starts equal, leftover paise included', () => {
    expect(plan('exact', {}, 10000).parts).toEqual({ a: 3334, b: 3333, c: 3333 });
  });
  it('typing person 1 and 2 fills in person 3', () => {
    expect(plan('exact', { a: '100' }).parts).toEqual({ a: 10000, b: 40000, c: 40000 });
    const p = plan('exact', { a: '100', b: '300' });
    expect(p.parts).toEqual({ a: 10000, b: 30000, c: 50000 });
    expect(p).toMatchObject({ manual: ['a', 'b'], left: 0 });
  });
  it('after saving, changing person 1 moves only person 3', () => {
    const { manual } = reopen('exact', plan('exact', { a: '100', b: '300' }), 90000);
    expect(manual).toEqual({ a: '100', b: '300' });
    expect(plan('exact', { ...manual, a: '200' }).parts).toEqual({ a: 20000, b: 30000, c: 40000 });
  });
  it('changing the total moves only the automatic people', () => {
    const { manual } = reopen('exact', plan('exact', { a: '100' }), 90000);
    expect(plan('exact', manual, 110000).parts).toEqual({ a: 10000, b: 50000, c: 50000 });
  });
  it('clearing a value makes that person automatic again', () => {
    expect(plan('exact', { a: '100', b: '' }).parts).toEqual({ a: 10000, b: 40000, c: 40000 });
  });
  it('someone at 0 stays in the expense and picks up a later change', () => {
    const p = plan('exact', { a: '400', b: '500' });
    expect(p.parts.c).toBe(0);
    expect(p.left).toBe(0);
    const { manual } = reopen('exact', p, 90000);
    expect(plan('exact', manual, 100000).parts.c).toBe(10000);
  });
  it('reports a gap, an overshoot and unreadable text', () => {
    expect(plan('exact', { a: '1', b: '2', c: '3' }).left).toBe(89400);
    expect(plan('exact', { a: '1000' }).left).toBe(-10000);
    expect(splitProblem(plan('exact', { a: 'x' }), 'exact', '₹', () => 'Asha')).toBe("Check Asha's amount");
    expect(splitProblem(plan('exact', {}), 'exact', '₹', () => '')).toBeNull();
  });
});

describe('shares split (percent on screen, fractions saved)', () => {
  it('starts equal and stays exactly fair on big amounts', () => {
    const p = plan('shares', {});
    expect(p.text).toEqual({ a: '33.33', b: '33.33', c: '33.33' });
    expect(money('shares', p, 9000000)).toEqual({ a: 3000000, b: 3000000, c: 3000000 });
  });
  it('typing 50% and 20% leaves 30%, saved as fractions', () => {
    const p = plan('shares', { a: '50', b: '20' });
    expect(p.text.c).toBe('30');
    expect(p.parts.a).toBe(0.5);
    expect(p.parts.c).toBeCloseTo(0.3);
    expect(money('shares', p, 90000)).toEqual({ a: 45000, b: 18000, c: 27000 });
  });
  it('after saving, changing person 1 moves only person 3', () => {
    const { manual, precise } = reopen('shares', plan('shares', { a: '50', b: '20' }), 90000);
    const p = plan('shares', { ...manual, a: '40' }, 90000, { precise });
    expect(p.text).toEqual({ a: '40', b: '20', c: '40' });
  });
  it('must reach 100% when everyone is typed', () => {
    expect(plan('shares', { a: '50', b: '20', c: '20' }).left).toBe(1000);
    expect(plan('shares', { a: '90', b: '20' }).left).toBe(-1000);
    expect(plan('shares', { a: '33.33', b: '33.33', c: '33.34' }).left).toBe(0);
  });
  it('always hands out the whole amount, whatever the percentages', () => {
    for (let a = 1; a < 100; a += 7) for (let b = 1; a + b < 100; b += 5) {
      const s = money('shares', plan('shares', { a: `${a}.37`, b: `${b}.11` }), 98765);
      expect(Object.values(s).reduce((x, y) => x + y, 0)).toBe(98765);
    }
  });
});

describe('expenses saved before split.manual', () => {
  it('uneven weights reopen as typed and keep the exact money', () => {
    const split = { mode: 'shares', parts: { a: 2, b: 1 } };
    const seed = seedManual(split, 90000);
    expect(seed.shares).toEqual({ a: '66.67', b: '33.33' });
    const p = planSplit({ mode: 'shares', amount: 90000, ids: ['a', 'b'], manual: seed.shares, precise: seed.precise });
    expect(p.left).toBe(0);
    expect(money('shares', p, 90000)).toEqual(expenseShares({ amount: 90000, split }));
  });
  it('even ones reopen as automatic', () => {
    expect(seedManual({ mode: 'shares', parts: { a: 1, b: 1 } }, 100).shares).toEqual({});
    expect(seedManual({ mode: 'exact', parts: { a: 3334, b: 3333, c: 3333 } }, 10000).exact).toEqual({});
  });
  it('the two modes never seed each other', () => {
    expect(seedManual({ mode: 'exact', parts: { a: 1, b: 9 }, manual: ['a'] }, 10).shares).toEqual({});
    expect(seedManual({ mode: 'equal', parts: { a: 1, b: 1 } }, 10)).toEqual({ exact: {}, shares: {}, precise: {} });
  });
});

it('someone with a 0 part does not block restoring a deleted expense', () => {
  const e = { type: 'expense', paidBy: 'a', split: { mode: 'exact', parts: { a: 100, gone: 0 } } };
  expect(canRestore(e, [{ id: 'a' }])).toBe(true);
});
