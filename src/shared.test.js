import { describe, expect, it } from 'vitest';
import { balanceUnits, joinNames, mergeStats, selfName } from './shared.js';
import { computeBalances, pairwiseDebts, suggestSettlements, tripPeople } from './logic.js';

const people = [{ id: 'a', name: 'Asha', group: 'g' }, { id: 'm', name: 'Meera' }, { id: 'r', name: 'Ravi', group: 'g' }];
const equal = (...ids) => ({ mode: 'equal', parts: Object.fromEntries(ids.map((id) => [id, 1])) });
const exp = (paidBy, amount, ...ids) => ({ type: 'expense', title: 'x', paidBy, amount, split: equal(...ids) });
const { units, unitOf } = balanceUnits(people);
const settle = (entries) => suggestSettlements(mergeStats(computeBalances(people, entries), unitOf).balances);

describe('shared balances', () => {
  it('makes one unit of a group, kept in trip order', () => {
    expect(units.map((u) => [u.id, u.name])).toEqual([['a', 'Asha & Ravi'], ['m', 'Meera']]);
    expect(['a', 'r', 'm', 'gone'].map(unitOf)).toEqual(['a', 'a', 'm', 'gone']);
  });
  it('a group of one is just that person', () => {
    expect(balanceUnits([people[0], people[1]]).units).toEqual([people[0], people[1]]);
  });
  it('partners owe each other nothing, and owe others together', () => {
    const entries = [exp('a', 1000, 'a', 'r'), exp('m', 90000, 'a', 'r', 'm')];
    const want = [{ from: 'a', to: 'm', amount: 60000 }];
    expect(settle(entries)).toEqual(want);
    expect(pairwiseDebts(entries, unitOf)).toEqual(want);
  });
  it('one partner can settle for both, whichever of them pays', () => {
    const pay = { type: 'payment', from: 'r', to: 'm', amount: 60000 };
    const entries = [exp('m', 90000, 'a', 'r', 'm'), pay];
    expect(settle(entries)).toEqual([]);
    expect(pairwiseDebts(entries, unitOf)).toEqual([]);
  });
  it('without simplify, one partner paying for the other cancels out', () => {
    // Ravi owes Meera 300 and Meera owes Asha 300: nothing between the two units
    expect(pairwiseDebts([exp('m', 30000, 'r'), exp('a', 30000, 'm')], unitOf)).toEqual([]);
  });
  it('merged balances still cancel out', () => {
    const { balances } = mergeStats(computeBalances(people, [exp('m', 10001, 'a', 'r', 'm'), exp('r', 777, 'a', 'm')]), unitOf);
    expect(Object.values(balances).reduce((x, y) => x + y, 0)).toBe(0);
  });
  it('reads groups from the trip and ignores junk', () => {
    const trip = { people: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }], personMeta: { a: { group: 'g' }, b: { group: 5 } } };
    expect(tripPeople(trip)).toEqual([{ id: 'a', name: 'A', removed: false, group: 'g' }, { id: 'b', name: 'B', removed: false }]);
  });
  it('names', () => {
    expect(joinNames(['A', 'B', 'C'])).toBe('A, B & C');
    expect(joinNames(['A', 'B', 'C', 'D'])).toBe('A, B & 2 more');
    expect(selfName(units[0], 'r')).toBe('You & Asha');
    expect(selfName(people[1], 'm')).toBe('You');
  });
});
