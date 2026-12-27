import { describe, it, expect } from 'vitest';
import { filterEntries, isFiltering, NO_FILTER } from './filter.js';

const names = { a: 'Asha', r: 'Ravi', m: 'मीरा' };
const list = [
  { id: '1', type: 'expense', title: 'Café lunch', amount: 120000, paidBy: 'a', split: { mode: 'equal', parts: { a: 1, r: 1 } } },
  { id: '2', type: 'expense', title: 'Taxi', amount: 45050, paidBy: 'r', split: { mode: 'exact', parts: { r: 45050, m: 0 } } },
  { id: '3', type: 'payment', from: 'r', to: 'a', amount: 60000, note: 'via UPI' },
  { id: '4', type: 'expense', title: 'होटल', amount: 100, paidBy: 'm', split: { mode: 'equal', parts: { m: 1 } } },
];
const find = (f) => filterEntries(list, { ...NO_FILTER, ...f }, (id) => names[id]).map((e) => e.id).join('');

describe('filterEntries', () => {
  it('finds by title, note and payer, ignoring case and accents', () => {
    expect(find({ text: 'cafe' })).toBe('1');
    expect(find({ text: 'upi' })).toBe('3');
    expect(find({ text: 'RAVI' })).toBe('23');
    expect(find({ text: 'ravi taxi' })).toBe('2');
    expect(find({ text: 'होटल' })).toBe('4');
    expect(find({ text: 'हटल' })).toBe('');
  });
  it('finds by an item on the bill', () => {
    const bill = { ...list[1], split: { ...list[1].split, items: [{ name: 'Masala dosa', amount: 45050, people: ['r'] }] } };
    expect(filterEntries([bill], { ...NO_FILTER, text: 'dosa' }, (id) => names[id])).toHaveLength(1);
  });
  it('finds by amount, with or without separators and symbol', () => {
    expect(find({ text: '1,200' })).toBe('1');
    expect(find({ text: '₹1200' })).toBe('1');
    expect(find({ text: '450.5' })).toBe('2');
    expect(find({ text: '200' })).toBe('');
  });
  it('filters by type and person', () => {
    expect(find({ type: 'payment' })).toBe('3');
    expect(find({ type: 'expense' })).toBe('124');
    expect(find({ person: 'a' })).toBe('13');
    expect(find({ person: 'a', role: 'paid' })).toBe('1');
    expect(find({ person: 'm' })).toBe('4'); // a part of 0 is not involved
  });
  it('knows when it is on', () => {
    expect(isFiltering(NO_FILTER)).toBe(false);
    expect(isFiltering({ ...NO_FILTER, text: '  ' })).toBe(false);
    expect(isFiltering({ ...NO_FILTER, person: 'a' })).toBe(true);
  });
});
