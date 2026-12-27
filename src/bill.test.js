import { describe, expect, it } from 'vitest';
import { describeItems, newItem, planBill, seedItems, whoHad } from './bill.js';
import { computeBalances, expenseShares } from './logic.js';

const ids = ['a', 'b', 'c'];
const line = (name, text, ...people) => newItem({ name, text, people });
const plan = (items, amount = 0, who = ids) => planBill({ amount, ids: who, items });

describe('split by item', () => {
  it('adds up what each person had; no names = everyone', () => {
    const p = plan([line('Naan', '90'), line('Beer', '300', 'a', 'b'), line('Soup', '110', 'c')]);
    expect(p).toMatchObject({ sum: 50000, total: 50000, extra: 0, problem: null, parts: { a: 18000, b: 18000, c: 14000 } });
    expect(p.items[0]).toEqual({ name: 'Naan', amount: 9000, people: ids });
  });
  it('shares tax and tip, or a discount, in proportion', () => {
    const items = [line('Steak', '750', 'a'), line('Salad', '250', 'b')];
    expect(plan(items, 118000)).toMatchObject({ extra: 18000, parts: { a: 88500, b: 29500, c: 0 } });
    expect(plan(items, 90000)).toMatchObject({ extra: -10000, parts: { a: 67500, b: 22500, c: 0 } });
  });
  it('always adds up to the total, to the paisa', () => {
    for (const total of [0, 10001, 33333, 99999]) {
      const p = plan([line('x', '100'), line('y', '0.01', 'b'), line('z', '33.34', 'a', 'c')], total);
      expect(Object.values(p.parts).reduce((a, n) => a + n)).toBe(p.total);
    }
  });
  it('leaves out blank and removed lines, and asks for missing prices', () => {
    expect(plan([line('', ''), line('Tea', '20'), { ...line('Old', '500'), gone: true }]).sum).toBe(2000);
    expect(plan([line('Tea', '')]).problem).toBe('Add a price for Tea');
    expect(plan([line('', 'abc')]).problem).toBe('Check the prices');
    expect(plan([line('', '')]).problem).toBe('Add at least one item');
    expect(plan([line('Tea', '20')], 0, []).problem).toBe('Select at least one person involved');
  });
  it('gives an item to everyone there when whoever had it leaves', () => {
    expect(plan([line('Tea', '20', 'c')], 0, ['a', 'b']).parts).toEqual({ a: 1000, b: 1000 });
  });
  it('reopens exactly as it was saved', () => {
    const { parts, items } = plan([line('Naan', '90.50'), line('Beer', '300', 'a')], 45000);
    const seed = seedItems({ mode: 'exact', parts, items });
    expect(seed.map((i) => [i.name, i.text, i.people])).toEqual([['Naan', '90.50', []], ['Beer', '300', ['a']]]);
    expect(plan(seed, 45000)).toMatchObject({ parts, items });
  });
  it('is an exact split to everything else', () => {
    const { parts, items } = plan([line('Beer', '300', 'a'), line('Tea', '100', 'b')]);
    const e = { type: 'expense', title: 'Bar', amount: 40000, paidBy: 'a', split: { mode: 'exact', parts, items } };
    expect(expenseShares(e)).toEqual({ a: 30000, b: 10000 });
    expect(computeBalances(ids.map((id) => ({ id })), [e]).balances).toEqual({ a: 10000, b: -10000, c: 0 });
  });
  it('describes itself', () => {
    const n = (id) => id.toUpperCase();
    expect(whoHad(['a', 'b'], 4, n)).toBe('A & B');
    expect(whoHad(ids, 4, n)).toBe('3 people');
    expect(describeItems({ parts: { a: 1, b: 1, c: 1 }, items: [{ name: 'Tea', amount: 2000, people: ['a'] }, { name: 'Naan', amount: 9000, people: ids }] }, n, '₹')).toBe('Tea ₹20 (A), Naan ₹90 (Everyone)');
  });
});
