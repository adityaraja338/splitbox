import { describe, it, expect } from 'vitest';
import {
  parseAmount, formatMoney, distribute, expenseShares, validateExpense,
  computeBalances, suggestSettlements, normalizeCode, generateCode,
  splitDeleted, canRestore, isPersonUsed, tripPeople,
} from './logic.js';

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

import { isValidUpiId, normalizeUpiId, upiLink, payPageLink, parsePayParams } from './logic.js';
describe('UPI links', () => {
  it('validates UPI IDs', () => {
    expect(isValidUpiId('kabir.s@okaxis')).toBe(true);
    expect(isValidUpiId(' Kabir@YBL ')).toBe(true);
    expect(normalizeUpiId(' Kabir@YBL ')).toBe('kabir@ybl');
    expect(isValidUpiId('9876543210@paytm')).toBe(true);
    expect(isValidUpiId('kabir')).toBe(false);
    expect(isValidUpiId('a@b')).toBe(false);
    expect(isValidUpiId('kabir@ok axis')).toBe(true); // spaces removed
    expect(isValidUpiId('<script>@x')).toBe(false);
  });
  it('builds the upi:// deep link with rupees and a %20-encoded note', () => {
    expect(upiLink({ vpa: 'Kabir@okaxis', name: 'Kabir S', amount: 290210, note: 'Splitbox · Sikkim trip' }))
      .toBe('upi://pay?pa=kabir%40okaxis&pn=Kabir%20S&am=2902.10&cu=INR&tn=Splitbox%20%C2%B7%20Sikkim%20trip');
  });
  it('round-trips through the /pay page link', () => {
    const url = payPageLink('https://splitbox.web.app', { vpa: 'kabir@okaxis', name: 'Kabir', amount: 290200, note: 'Splitbox', code: 'abcd234567' });
    expect(url).toBe('https://splitbox.web.app/pay?pa=kabir%40okaxis&pn=Kabir&am=2902.00&tn=Splitbox&t=abcd234567');
    expect(parsePayParams(url.split('?')[1])).toEqual({ vpa: 'kabir@okaxis', name: 'Kabir', amount: 290200, note: 'Splitbox', code: 'ABCD234567' });
  });
  it('rejects broken or tampered links', () => {
    expect(parsePayParams('pa=not-an-id&am=10')).toBeNull();
    expect(parsePayParams('pa=a1@okaxis&am=-5')).toBeNull();
    expect(parsePayParams('pa=a1@okaxis&am=1e9')).toBeNull();
    expect(parsePayParams('pa=a1@okaxis&am=0')).toBeNull();
  });
  it('people carry their UPI ID from personMeta', () => {
    const t = { people: [{ id: 'a', name: 'Asha' }, { id: 'b', name: 'Ravi' }], personMeta: { a: { upi: 'asha@ybl' } } };
    expect(tripPeople(t).map((p) => p.upi || '')).toEqual(['asha@ybl', '']);
  });
});
