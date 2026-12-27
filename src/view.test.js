import { describe, expect, it } from 'vitest';
import { packView, unpackView, newViewId } from './view.js';
import { computeBalances, tripPeople, viewIdFrom } from './logic.js';

const at = (n) => ({ toMillis: () => n });
const trip = {
  code: 'SECRETCODE', viewId: 'VVVVVVVVVVVVVVVV', name: 'Goa', currency: '₹', createdUid: 'device-uid',
  people: [{ id: 'a', name: 'Asha' }, { id: 'b', name: 'Bob' }, { id: 'c', name: 'Gone' }],
  personMeta: { a: { group: 'g' }, b: { name: 'Bobby', group: 'g' }, c: { removed: true } },
};
const entries = [
  { id: '2', type: 'expense', title: 'Hotel', amount: 1000, paidBy: 'a', payers: { b: 400, a: 600 }, date: '2026-12-01', split: { mode: 'shares', parts: { b: 0.5, a: 0.5 }, manual: ['b'] }, createdAt: at(5), createdBy: 'a', updatedUid: 'device-uid' },
  { id: '1', type: 'payment', from: 'b', to: 'a', amount: 100, date: '2026-12-02', note: 'upi', createdAt: at(9) },
  { id: '3', type: 'expense', title: 'Oops', amount: 5, paidBy: 'a', date: '2026-12-01', split: { mode: 'equal', parts: { a: 1 } }, createdAt: at(1), deletedAt: at(2) },
];

describe('view-only copy', () => {
  const text = packView(trip, entries);

  it('leaves out the trip code, device ids and deleted entries', () => {
    for (const secret of ['SECRETCODE', 'VVVV', 'device-uid', 'Oops', 'createdBy']) expect(text).not.toContain(secret);
  });

  it('is identical whatever order the maps and entries arrive in', () => {
    const other = [entries[2], entries[1], { ...entries[0], payers: { a: 600, b: 400 }, split: { mode: 'shares', parts: { a: 0.5, b: 0.5 } } }];
    expect(packView(trip, other)).toBe(text);
  });

  it('gives viewers the same people and balances', () => {
    const view = unpackView({ data: text });
    expect(tripPeople(view.trip)).toEqual(tripPeople(trip));
    expect(view.entries.map((e) => e.id)).toEqual(['1', '2']); // newest first
    const people = tripPeople(trip);
    expect(computeBalances(people, view.entries)).toEqual(computeBalances(people, entries.slice(0, 2)));
  });

  it('includes the budget, if there is one', () => {
    expect(unpackView({ data: packView({ ...trip, budget: 500000 }, entries) }).trip.budget).toBe(500000);
    expect(text).not.toContain('budget');
  });

  it('includes the items of a bill', () => {
    const items = [{ name: 'Tea', amount: 1000, people: ['a'] }];
    const [e] = unpackView({ data: packView(trip, [{ ...entries[0], split: { mode: 'exact', parts: { a: 1000 }, items } }]) }).entries;
    expect(e.split.items).toEqual(items);
  });
  it('includes who keeps the common pot', () => {
    expect(unpackView({ data: packView({ ...trip, pot: { holder: 'a' } }, entries) }).trip.pot).toEqual({ holder: 'a' });
  });

  it('survives a copy it cannot read', () => expect(unpackView({ data: '{' })).toBe(null));
  it('reads ids from pasted links', () => {
    const id = newViewId();
    expect(id).toMatch(/^[2-9A-Z]{16}$/);
    expect(viewIdFrom(`Look: https://splitbox.web.app/v/${id}`)).toBe(id);
    expect(viewIdFrom('https://splitbox.web.app/t/ABCDEF')).toBe(null);
  });
});
