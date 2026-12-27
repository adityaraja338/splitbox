import { describe, it, expect } from 'vitest';
import { tripSummary } from './summary.js';

const people = [{ id: 'a', name: 'Asha' }, { id: 'r', name: 'Ravi' }];
const base = {
  name: 'Goa 2026', currency: '₹', total: 4820000, people,
  byId: Object.fromEntries(people.map((p) => [p.id, p])), url: 'https://x.test/t/ABC',
};

describe('tripSummary', () => {
  it('lists who pays whom, with the link', () => {
    expect(tripSummary({ ...base, settlements: [{ from: 'r', to: 'a', amount: 125050 }] })).toBe(
      'Goa 2026\nTotal spent: ₹48,200 (2 people)\n\nTo settle up:\n• Ravi pays Asha ₹1,250.50\n\nSee all expenses: https://x.test/t/ABC',
    );
  });
  it('says what is in the common pot and who has it', () => {
    const line = (pot) => tripSummary({ ...base, pot, settlements: [] }).split('\n')[2];
    expect(line({ left: 420000, holder: 'r' })).toBe('In the common pot: ₹4,200 (Ravi has it)');
    expect(line({ left: 0, holder: 'r' })).toBe('');
  });
  it('adds the budget, if there is one', () => {
    const line = (budget) => tripSummary({ ...base, budget, settlements: [] }).split('\n')[2];
    expect(line(6000000)).toBe('Budget: ₹60,000 (₹11,800 left)');
    expect(line(4500000)).toBe('Budget: ₹45,000 (₹3,200 over)');
    expect(line(undefined)).toBe('');
  });
  it('says so when nothing is owed', () => {
    expect(tripSummary({ ...base, settlements: [] })).toContain('Everyone is settled up');
  });
});
