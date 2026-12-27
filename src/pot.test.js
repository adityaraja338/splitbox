import { describe, it, expect } from 'vitest';
import { POT, POT_ID, potStatus } from './pot.js';
import { canRestore, computeBalances, pairwiseDebts, suggestSettlements } from './logic.js';
import { balanceUnits, mergeStats } from './shared.js';

const people = [{ id: 'a', name: 'Asha' }, { id: 'b', name: 'Bob' }, { id: 'c', name: 'Cy' }];
const put = (from, amount) => ({ type: 'payment', from, to: POT_ID, amount });
const spend = (amount, payer = { paidBy: POT_ID }) => ({ type: 'expense', title: 'x', amount, ...payer, split: { mode: 'equal', parts: { a: 1, b: 1, c: 1 } } });
const settle = (entries) => suggestSettlements(computeBalances(people, entries).balances);

describe('common pot', () => {
  it('knows what went in, out and is left', () => {
    const s = potStatus([put('a', 5000), put('b', 5000), put('a', 1000), spend(3000), { type: 'payment', from: POT_ID, to: 'b', amount: 500 }]);
    expect(s).toEqual({ in: 11000, spent: 3000, back: 500, left: 7500, from: { a: 6000, b: 5000 } });
    expect(potStatus([spend(900, { paidBy: 'a' })])).toBe(null);
  });
  it('shares out what is left, in both settling modes', () => {
    const e = [put('a', 5000), put('b', 5000), put('c', 5000), spend(9000)];
    const each = ['a', 'b', 'c'].map((to) => ({ from: POT_ID, to, amount: 2000 }));
    const byTo = (l) => l.sort((x, y) => (x.to < y.to ? -1 : 1));
    expect(byTo(settle(e))).toEqual(each);
    expect(byTo(pairwiseDebts(e))).toEqual(each);
    expect(settle([...e, ...each.map((s) => ({ type: 'payment', ...s }))])).toEqual([]);
  });
  it('whoever put nothing in owes their share to the others', () => {
    expect(settle([put('a', 4500), put('b', 4500), spend(9000)])).toEqual([
      { from: 'c', to: 'a', amount: 1500 }, { from: 'c', to: 'b', amount: 1500 },
    ]);
  });
  it('can pay part of an expense', () => {
    const e = [put('a', 3000), spend(9000, { paidBy: 'b', payers: { b: 6000, [POT_ID]: 3000 } })];
    expect(potStatus(e).left).toBe(0);
    expect(computeBalances(people, e).balances).toMatchObject({ a: 0, b: 3000, c: -3000, [POT_ID]: 0 });
  });
  it('is short when it paid more than it had', () => {
    const e = [put('a', 3000), spend(3600)];
    expect(potStatus(e).left).toBe(-600);
    expect(computeBalances(people, e).balances[POT_ID]).toBe(600);
  });
  it('is nobody\'s partner, and entries with it can be restored', () => {
    const { unitOf } = balanceUnits([{ ...people[0], group: 'g' }, { ...people[1], group: 'g' }, people[2]]);
    expect(unitOf(POT.id)).toBe(POT_ID);
    expect(mergeStats(computeBalances(people, [put('a', 100), put('b', 100)]), unitOf).balances).toEqual({ a: 200, c: 0, [POT_ID]: -200 });
    expect(canRestore(put('a', 100), people)).toBe(true);
    expect(canRestore(put('z', 100), people)).toBe(false);
  });
});
