import { describe, it, expect } from 'vitest';
import {
  parseAmount, isSum, resolveSum, formatMoney, shortMoney, distribute, expenseShares, validateExpense,
  computeBalances, suggestSettlements, normalizeCode, joinProblem, unreachable, generateCode,
  splitDeleted, canRestore, isPersonUsed, tripPeople,
  entryPeople, expensePayers, payerFields, payerLabel, budgetStatus,
} from './logic.js';

describe('budgetStatus', () => {
  it('says what is left', () => expect(budgetStatus(2500, 10000)).toEqual({ budget: 10000, left: 7500, over: false, percent: 25 }));
  it('says how far over', () => expect(budgetStatus(12000, 10000)).toEqual({ budget: 10000, left: 2000, over: true, percent: 100 }));
  it('spending it exactly is not over', () => expect(budgetStatus(10000, 10000)).toMatchObject({ left: 0, over: false, percent: 100 }));
  it('is nothing without a budget', () => {
    for (const none of [undefined, null, 0, -5, 1.5, '100']) expect(budgetStatus(100, none)).toBe(null);
  });
});

describe('amounts', () => {
  it('parses', () => {
    expect(parseAmount('12')).toBe(1200);
    expect(parseAmount('12.5')).toBe(1250);
    expect(parseAmount('1,234.56')).toBe(123456);
    expect(parseAmount('.5')).toBe(50);
    expect(parseAmount('abc')).toBeNaN();
    expect(parseAmount('1.234')).toBeNaN();
    expect(parseAmount('')).toBeNaN();
  });
  it('adds up sums', () => {
    const sums = { '450+120+80': 65000, '1200/2': 60000, '3x80': 24000, '3 × 80 + 20': 26000, '1,200 − 200': 100000, '100+50*2': 20000, '100÷3': 3333, '0.1+0.2': 30, '99.99*3': 29997, '1.005*1': 101 };
    for (const [text, want] of Object.entries(sums)) expect([text, parseAmount(text)]).toEqual([text, want]);
    expect(parseAmount('450+')).toBe(45000); // still typing
    for (const bad of ['5/0', '10-20', '+5', '5++5', '5+a', '2**3', '1.2.3+1', '5-']) expect([bad, parseAmount(bad)]).toEqual([bad, bad === '5-' ? 500 : NaN]);
    expect([isSum('450'), isSum('450+'), isSum('450+1'), isSum('')]).toEqual([false, false, true, false]);
    expect([resolveSum('450+120'), resolveSum('5/0'), resolveSum('abc'), resolveSum('12.50')]).toEqual(['570', '5/0', 'abc', '12.50']);
  });
  it('formats', () => {
    expect(formatMoney(123456, '₹')).toBe('₹1,234.56');
    expect(formatMoney(-5)).toBe('−0.05');
    expect(formatMoney(10797000, '₹')).toBe('₹1,07,970'); // Indian grouping, no .00
    expect(formatMoney(10797000, '$')).toBe('$107,970');
    expect(formatMoney(120000, '₹', { decimals: true })).toBe('₹1,200.00');
  });
});

describe('splits', () => {
  it('distributes remainder cents', () => {
    const d = distribute(100, { a: 1, b: 1, c: 1 });
    expect(Object.values(d).reduce((x, y) => x + y)).toBe(100);
    expect(Object.values(d).sort()).toEqual([33, 33, 34]);
  });
  it('shares mode', () => {
    expect(expenseShares({ amount: 900, split: { mode: 'shares', parts: { a: 2, b: 1 } } })).toEqual({ a: 600, b: 300 });
  });
  it('exact mode validation', () => {
    const e = { title: 'x', amount: 1000, paidBy: 'a', split: { mode: 'exact', parts: { a: 400, b: 500 } } };
    expect(validateExpense(e)).toMatch(/short/);
    e.split.parts.b = 600;
    expect(validateExpense(e)).toBeNull();
  });
});

describe('balances', () => {
  const people = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  const entries = [
    { type: 'expense', amount: 3000, paidBy: 'a', split: { mode: 'equal', parts: { a: 1, b: 1, c: 1 } } },
    { type: 'expense', amount: 600, paidBy: 'b', split: { mode: 'equal', parts: { b: 1, c: 1 } } },
  ];
  it('nets to zero and settles', () => {
    const { balances } = computeBalances(people, entries);
    expect(balances).toEqual({ a: 2000, b: -700, c: -1300 });
    const s = suggestSettlements(balances);
    expect(s).toEqual([{ from: 'c', to: 'a', amount: 1300 }, { from: 'b', to: 'a', amount: 700 }]);
    const after = computeBalances(people, [...entries, ...s.map((x) => ({ type: 'payment', ...x }))]);
    expect(Object.values(after.balances).every((v) => v === 0)).toBe(true);
  });
});

describe('codes', () => {
  it('normalizes links', () => {
    expect(normalizeCode('https://x.web.app/t/ab12cd34')).toBe('AB12CD34');
    expect(normalizeCode(' ab12-cd34 ')).toBe('AB12CD34');
    expect(['unavailable', 'Connection failed.', 'Firebase: Error (auth/network-request-failed).'].map((m) => unreachable(new Error(m)))).toEqual([true, true, true]);
    expect(unreachable({ code: 'permission-denied', message: 'Missing or insufficient permissions.' })).toBe(false);
    expect(generateCode()).toMatch(/^[2-9A-Z]{10}$/);
    expect(normalizeCode('https://splitbox.web.app/t/abcd2345')).toBe('ABCD2345'); // old 8-char links still work
  });
});

import { pairwiseDebts } from './logic.js';
describe('pairwise debts', () => {
  it('keeps direct debts and agrees with net balances', () => {
    const people = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
    const entries = [
      { type: 'expense', amount: 3000, paidBy: 'a', split: { mode: 'equal', parts: { a: 1, b: 1, c: 1 } } },
      { type: 'expense', amount: 600, paidBy: 'b', split: { mode: 'equal', parts: { b: 1, c: 1 } } },
      { type: 'expense', amount: 400, paidBy: 'c', split: { mode: 'equal', parts: { a: 1, b: 1 } } },
      { type: 'payment', from: 'b', to: 'a', amount: 500 },
    ];
    const d = pairwiseDebts(entries);
    // b owes a 1000-500=500; c owes a 1000, a owes c 200 -> c owes a 800; c owes b 300, b owes c 200 -> c owes b 100
    expect(d).toEqual([
      { from: 'c', to: 'a', amount: 800 },
      { from: 'b', to: 'a', amount: 500 },
      { from: 'c', to: 'b', amount: 100 },
    ]);
    const { balances } = computeBalances(people, entries);
    const net = { a: 0, b: 0, c: 0 };
    for (const x of d) { net[x.from] -= x.amount; net[x.to] += x.amount; }
    expect(net).toEqual(balances);
  });
});

describe('deleted entries', () => {
  const ts = (ms) => ({ toMillis: () => ms });
  const exp = (id, extra = {}) => ({ id, type: 'expense', title: id, amount: 100, paidBy: 'a', split: { mode: 'equal', parts: { a: 1, b: 1 } }, ...extra });
  it('splits live from deleted, newest deletion first', () => {
    const { live, deleted } = splitDeleted([exp('x'), exp('old', { deletedAt: ts(1) }), exp('new', { deletedAt: ts(2) })]);
    expect(live.map((e) => e.id)).toEqual(['x']);
    expect(deleted.map((e) => e.id)).toEqual(['new', 'old']);
  });
  it('only restores when everyone involved is still in the trip', () => {
    const people = [{ id: 'a' }, { id: 'b' }];
    expect(canRestore(exp('x'), people)).toBe(true);
    expect(canRestore(exp('x'), [{ id: 'a' }])).toBe(false);
    expect(canRestore({ type: 'payment', from: 'a', to: 'c' }, people)).toBe(false);
  });
  it('deleted entries never reach balances', () => {
    const people = [{ id: 'a' }, { id: 'b' }];
    const { live } = splitDeleted([exp('x', { deletedAt: ts(1) })]);
    expect(computeBalances(people, live).balances).toEqual({ a: 0, b: 0 });
    expect(isPersonUsed('b', live)).toBe(false);
  });
});

describe('tripPeople', () => {
  it('overlays renames and removals on the append-only list, keeping order', () => {
    const trip = {
      people: [{ id: 'a', name: 'Asha' }, { id: 'b', name: 'Bob' }, { id: 'c', name: 'Cy' }],
      personMeta: { b: { name: 'Bobby' }, c: { removed: true } },
    };
    expect(tripPeople(trip)).toEqual([
      { id: 'a', name: 'Asha', removed: false },
      { id: 'b', name: 'Bobby', removed: false },
      { id: 'c', name: 'Cy', removed: true },
    ]);
  });
  it('handles older trips and missing data', () => {
    expect(tripPeople({ people: [{ id: 'a', name: 'A' }] })).toEqual([{ id: 'a', name: 'A', removed: false }]);
    expect(tripPeople(undefined)).toEqual([]);
  });
});

describe('same result on every phone', () => {
  // Firestore can hand a map back in a different key order than the phone that wrote it
  // (the real server sorts keys). Shares must not depend on that order, or a "Mark paid"
  // recorded on one phone leaves a few paise behind on the others.
  it('equal split ignores the order people are stored in', () => {
    const asWritten = { amount: 100000, split: { mode: 'equal', parts: { f3: 1, a1: 1, c9: 1 } } };
    const asReturned = { amount: 100000, split: { mode: 'equal', parts: { a1: 1, c9: 1, f3: 1 } } };
    expect(expenseShares(asWritten)).toEqual(expenseShares(asReturned));
  });
  it('shares split ignores the order too', () => {
    const x = { amount: 100001, split: { mode: 'shares', parts: { z: 2, b: 1, m: 1 } } };
    const y = { amount: 100001, split: { mode: 'shares', parts: { m: 1, z: 2, b: 1 } } };
    expect(expenseShares(x)).toEqual(expenseShares(y));
  });
});

import { isSettled, DUST } from './logic.js';
describe('rounding dust', () => {
  it('drops settle-up lines under one whole unit', () => {
    // Prabhat owes Raja a lot, plus a few paise of leftovers to three others (the bug report)
    const s = suggestSettlements({ prabhat: -(107970 + 14 + 7 + 4), raja: 107970, me: 14, sweety: 7, tushar: 4 });
    expect(s).toEqual([{ from: 'prabhat', to: 'raja', amount: 107970 }]);
  });
  it('keeps exactly one unit and above', () => {
    expect(suggestSettlements({ a: -DUST, b: DUST })).toEqual([{ from: 'a', to: 'b', amount: DUST }]);
    expect(isSettled(99)).toBe(true);
    expect(isSettled(-99)).toBe(true);
    expect(isSettled(100)).toBe(false);
  });
  it('direct debts drop dust too', () => {
    const entries = [
      { type: 'expense', amount: 1000, paidBy: 'a', split: { mode: 'equal', parts: { a: 1, b: 1 } } },
      { type: 'payment', from: 'b', to: 'a', amount: 450 }, // b owed 500, paid 450 → 50 left = ₹0.50
    ];
    expect(pairwiseDebts(entries)).toEqual([]);
  });
  it('mark-paid on one phone settles exactly on another', () => {
    const people = [{ id: 'f3' }, { id: 'a1' }, { id: 'c9' }];
    const exp = (parts) => ({ type: 'expense', amount: 100000, paidBy: 'f3', split: { mode: 'equal', parts } });
    // Phone that wrote it (insertion order) settles up…
    const writer = [exp({ f3: 1, a1: 1, c9: 1 })];
    const pays = suggestSettlements(computeBalances(people, writer).balances).map((x) => ({ type: 'payment', ...x }));
    // …and the phone that got it back from the server (sorted keys) sees everyone at exactly zero
    const reader = [exp({ a1: 1, c9: 1, f3: 1 }), ...pays];
    expect(Object.values(computeBalances(people, reader).balances)).toEqual([0, 0, 0]);
  });
});

describe('several payers', () => {
  const nameOf = (id) => ({ a: 'You', b: 'Bob', c: 'Cat', d: 'Dev' })[id];
  const people = ['a', 'b', 'c', 'd'].map((id) => ({ id }));
  const hotel = (extra) => ({ type: 'expense', title: 'Hotel', amount: 100000, paidBy: 'a', split: { mode: 'equal', parts: { a: 1, b: 1, c: 1, d: 1 } }, ...extra });

  it('credits each payer with what they paid', () => {
    const { balances, paid } = computeBalances(people, [hotel({ payers: { a: 60000, b: 40000 } })]);
    expect(paid).toEqual({ a: 60000, b: 40000, c: 0, d: 0 });
    expect(balances).toEqual({ a: 35000, b: 15000, c: -25000, d: -25000 });
  });

  it('scales the payers if only the amount was changed', () => {
    expect(expensePayers(hotel({ amount: 50001, payers: { a: 60000, b: 40000 } }))).toEqual({ a: 30001, b: 20000 });
  });

  it('works as before with one payer, and with payers cleared', () => {
    expect(expensePayers(hotel())).toEqual({ a: 100000 });
    expect(expensePayers(hotel({ payers: null }))).toEqual({ a: 100000 });
  });

  it('direct debts match the balances to the paisa, whatever the key order', () => {
    const odd = (payers, parts) => hotel({ amount: 100001, payers, split: { mode: 'equal', parts } });
    const one = [odd({ a: 33334, b: 33334, c: 33333 }, { a: 1, b: 1, c: 1, d: 1 }), hotel({ paidBy: 'd' })];
    const two = [odd({ c: 33333, b: 33334, a: 33334 }, { d: 1, c: 1, b: 1, a: 1 }), hotel({ paidBy: 'd' })];
    expect(pairwiseDebts(one)).toEqual(pairwiseDebts(two));
    const net = { a: 0, b: 0, c: 0, d: 0 };
    for (const s of pairwiseDebts(one)) { net[s.from] -= s.amount; net[s.to] += s.amount; }
    expect(net).toEqual(computeBalances(people, one).balances);
  });

  it('saves the biggest payer as paidBy and drops zeros', () => {
    expect(payerFields({ a: 100, b: 300, c: 0 })).toEqual({ paidBy: 'b', payers: { b: 300, a: 100 } });
    expect(payerFields({ a: 100, b: 0 })).toEqual({ paidBy: 'a', payers: null });
    expect(payerFields({})).toEqual({ paidBy: '', payers: null });
  });

  it('labels who paid', () => {
    expect(payerLabel(hotel(), nameOf, 'a')).toBe('You');
    expect(payerLabel(hotel({ paidBy: 'b', payers: { a: 40000, b: 60000 } }), nameOf, 'a')).toBe('You and Bob');
    expect(payerLabel(hotel({ payers: { a: 1, b: 1, c: 99998 } }), nameOf, 'a')).toBe('You and 2 others');
    expect(payerLabel(hotel({ payers: { d: 1, b: 1, c: 99998 } }), nameOf, 'a')).toBe('3 people');
  });

  it('counts every payer as part of the expense', () => {
    const e = hotel({ payers: { a: 50000, b: 50000 }, split: { mode: 'equal', parts: { c: 1 } } });
    expect(isPersonUsed('b', [e])).toBe(true);
    expect(entryPeople(e).sort()).toEqual(['a', 'b', 'c']);
  });
});

describe('joinProblem', () => {
  it('says what is wrong with a code', () => {
    expect(joinProblem('ABC')).toMatch(/too short/);
    expect(joinProblem('HTTPSEXAMPLECOMPAGE')).toMatch(/isn’t a trip code/);
    expect(joinProblem('HELLO10OIL')).toBe(''); // looked up all the same
    expect(joinProblem('HELLO10OIL', true)).toMatch(/0, O, 1 or I/);
    expect(joinProblem('ABCDEFGH22', true)).toMatch(/Check it again/);
  });
});

describe('shortMoney', () => {
  it('shows a lakh and more in thousands', () => {
    expect([1570000, 9999999, 10000000, 13480000, 26800008, 506310000].map((n) => shortMoney(n, '₹'))).toEqual(['₹15,700', '₹99,999.99', '₹100K', '₹134.8K', '₹268K', '₹5,063K']);
    expect(shortMoney(99999000, '$')).toBe('$1,000K');
  });
});
