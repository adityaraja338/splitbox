import { describe, expect, it } from 'vitest';
import { changes, content, restored, sameContent } from './history.js';

const names = { a: 'Asha', r: 'Ravi', m: 'Meera' };
const opts = { nameOf: (id) => names[id], currency: '₹' };
const base = {
  id: 'x', type: 'expense', title: 'Hotel', amount: 50000, paidBy: 'a', date: '2026-12-01',
  split: { mode: 'equal', parts: { a: 1, r: 1 } }, createdUid: 'u', updatedUid: 'u', createdBy: 'a',
};
const diff = (edit) => changes('expense', content(base), content({ ...base, ...edit }), opts);

describe('edit history', () => {
  it('keeps only what people can edit', () => {
    expect(Object.keys(content(base)).sort()).toEqual(['amount', 'date', 'paidBy', 'split', 'title']);
  });
  it('ignores key order, and null versus missing', () => {
    expect(sameContent('expense', base, { ...base, payers: null, category: null, split: { parts: { r: 1, a: 1 }, mode: 'equal' } })).toBe(true);
    expect(sameContent('expense', base, { ...base, amount: 50001 })).toBe(false);
  });
  it('describes an amount change without repeating an equal split', () => {
    expect(diff({ amount: 500000 })).toEqual([{ label: 'Amount', from: '₹500', to: '₹5,000' }]);
  });
  it('describes payers and splits by name', () => {
    expect(diff({ paidBy: 'r', payers: { r: 30000, a: 20000 } })).toEqual([{ label: 'Paid by', from: 'Asha', to: 'Asha ₹200, Ravi ₹300' }]);
    expect(diff({ split: { mode: 'shares', parts: { a: 2, r: 1 } } })).toEqual([{ label: 'Split', from: 'Equally: Asha, Ravi', to: 'Asha 66.67%, Ravi 33.33%' }]);
    expect(diff({ split: { mode: 'equal', parts: { a: 1, r: 1, m: 1 } } })[0].to).toBe('Equally: Asha, Meera, Ravi');
  });
  it('describes the items of a bill', () => {
    const split = { mode: 'exact', parts: { a: 30000, r: 20000 }, items: [{ name: 'Beer', amount: 10000, people: ['a'] }, { name: 'Pizza', amount: 40000, people: ['a', 'r'] }] };
    expect(diff({ split })[1]).toEqual({ label: 'Items', from: 'None', to: 'Beer ₹100 (Asha), Pizza ₹400 (Everyone)' });
  });
  it('notices a category that changed with the title', () => {
    expect(diff({ title: 'Taxi' }).map((c) => c.label)).toEqual(['Name', 'Category']);
  });
  it('describes payments', () => {
    const p = { type: 'payment', from: 'a', to: 'r', amount: 100, date: '2026-12-01', note: '' };
    expect(changes('payment', content(p), content({ ...p, note: 'cash', to: 'm' }), opts)).toEqual([
      { label: 'To', from: 'Ravi', to: 'Meera' }, { label: 'Note', from: 'None', to: 'cash' },
    ]);
  });
  it('clears payers and category that an earlier version did not have', () => {
    expect(restored('expense', content(base))).toMatchObject({ type: 'expense', payers: null, category: null, amount: 50000 });
  });
});
