import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import { CATEGORIES, byCategory, categoryFor, categoryOf, percentOf } from './category.js';
import { filterEntries, NO_FILTER } from './filter.js';

describe('categories', () => {
  it('guesses from the title, with plurals and accents', () => {
    const id = (t) => categoryFor(t).id;
    expect(['Hotels in Leh', '2 cabs', 'Café', 'Flights', 'Airport taxi', 'Petrol'].map(id))
      .toEqual(['stay', 'transport', 'food', 'flights', 'transport', 'transport']);
    expect(['Water park', 'Water bottles', 'Medicines', 'Scarf', 'होटल', ''].map(id))
      .toEqual(['activities', 'groceries', 'health', 'other', 'other', 'other']);
    expect(['Rent', 'Wi-Fi', 'Water bill', 'Maid', 'Scooty rent', 'Car rental'].map(id)).toEqual(['home', 'home', 'home', 'home', 'transport', 'transport']);
    expect(categoryFor('Chai').icon).toBe('coffee');
  });
  it('lets a chosen category win, and ignores unknown ones', () => {
    expect(categoryFor('Taxi', 'food')).toEqual({ id: 'food', icon: 'food' });
    expect(categoryFor('Chai', 'food').icon).toBe('coffee');
    expect(categoryOf({ title: 'Taxi', category: 'nope' })).toBe('transport');
    expect(categoryOf({ title: 'Taxi', category: null })).toBe('transport');
  });
  it('adds up to the trip total, biggest first, without payments', () => {
    const entries = [
      { type: 'expense', title: 'Taxi', amount: 300 },
      { type: 'expense', title: 'Hotel', amount: 900 },
      { type: 'expense', title: 'Scarf', amount: 200, category: 'transport' },
      { type: 'payment', from: 'a', to: 'b', amount: 5000 },
    ];
    expect(byCategory(entries).map((c) => [c.id, c.amount, c.count])).toEqual([['stay', 900, 1], ['transport', 500, 2]]);
    const found = filterEntries(entries, { ...NO_FILTER, category: 'transport' }, () => '', categoryOf);
    expect(found.map((e) => e.title)).toEqual(['Taxi', 'Scarf']);
  });
  it('shows small shares as <1%', () => {
    expect([percentOf(1, 1000), percentOf(0, 10), percentOf(1, 3)]).toEqual(['<1%', '0%', '33%']);
  });
  it('has the same ids as firestore.rules, or saving would be refused', () => {
    const list = readFileSync('firestore.rules', 'utf8').match(/d\.category in \[([^\]]+)\]/)[1];
    expect(list.match(/\w+/g).sort()).toEqual(CATEGORIES.map((c) => c.id).sort());
  });
});
