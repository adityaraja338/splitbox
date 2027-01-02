// Pure money logic. All amounts are integer minor units (cents/paise).

const CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

// New trips get 10 characters (32^10 ≈ 10^15). Trips made before 2026-11 have 8; both work.
export function generateCode(length = 10) {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join('');
}

export function normalizeCode(input) {
  let s = String(input || '').trim();
  // Accept a full share link as well as a bare code
  const m = s.match(/\/t\/([A-Za-z0-9]+)/);
  if (m) s = m[1];
  return s.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

/** Why this (normalised) code can't be opened, or ''. `missing`: it was looked up, and there's no such trip. */
export function joinProblem(code, missing = false) {
  if (code.length < 6) return 'That code is too short. Check it again.';
  if (code.length > 16) return 'That isn’t a trip code. Try the trip’s link.';
  if (!missing) return '';
  return /[01IO]/.test(code) // our codes leave these out, since they look alike
    ? 'No such trip. Codes never have 0, O, 1 or I.'
    : 'No trip has that code. Check it again.';
}

/** Did this go wrong because the server couldn't be reached? Firebase says it in several ways. */
export const unreachable = (err) => /offline|unavailable|network|connection failed|deadline/i.test(`${err?.code ?? ''} ${err?.message ?? ''}`);

/** The id in a pasted view-only link (…/v/ID), or null. */
export const viewIdFrom = (input) => String(input || '').match(/\/v\/([A-Za-z0-9]+)/)?.[1].toUpperCase() ?? null;

export function newId() {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

const tidySum = (str) => String(str ?? '').replace(/[,\s]/g, '').replace(/[x×]/gi, '*').replace(/÷/g, '/').replace(/−/g, '-').replace(/[-+*/]+$/, '');

/** "450+120" is a sum; "450" and "450+" (still typing) aren't. */
export const isSum = (str) => /\d[-+*/]/.test(tidySum(str));

/** A finished sum as its result ("450+120" → "570"); anything else unchanged. */
export const resolveSum = (str) => {
  const n = isSum(str) ? parseAmount(str) : NaN;
  return n > 0 ? toInput(n) : str;
};

/**
 * Parse a user-entered amount like "12.5", "1,234.56" or a sum ("450+120", "1200/2", "3x80") into
 * minor units. × and ÷ go before + and −. Returns NaN if invalid.
 */
export function parseAmount(str) {
  const s = tidySum(str);
  if (/[-+*/]/.test(s)) {
    if (!/^(\d+\.?\d*|\.\d+)([-+*/](\d+\.?\d*|\.\d+))*$/.test(s)) return NaN;
    const terms = s.match(/[-+]?[^-+]+/g).map((term) => {
      const [first, ...rest] = term.match(/[*/]?[^*/]+/g);
      return rest.reduce((a, f) => (f[0] === '*' ? a * Number(f.slice(1)) : a / Number(f.slice(1))), Number(first));
    });
    const cents = Math.round(Number((terms.reduce((a, t) => a + t, 0) * 100).toFixed(4))); // toFixed: 1.005 × 100 is 100.49999…
    return Number.isSafeInteger(cents) && cents >= 0 ? cents : NaN;
  }
  if (!/^\d*(\.\d{0,2})?$/.test(s) || s === '' || s === '.') return NaN;
  const [whole, frac = ''] = s.split('.');
  return Number(whole || '0') * 100 + Number((frac + '00').slice(0, 2));
}

export function toInput(cents) {
  if (!cents) return '';
  const whole = Math.floor(cents / 100);
  const frac = cents % 100;
  return frac ? `${whole}.${String(frac).padStart(2, '0')}` : String(whole);
}

/** The highest amount the rules accept, exclusive. */
export const MAX_AMOUNT = 100000000000;

/** Budget against what's spent: { budget, left, over, percent (0–100) }, or null without a budget. */
export function budgetStatus(total, budget) {
  if (!Number.isSafeInteger(budget) || budget <= 0) return null;
  const left = budget - total;
  return { budget, left: Math.abs(left), over: left < 0, percent: Math.min(100, Math.max(0, (total / budget) * 100)) };
}

/**
 * "₹1,07,970" / "₹1,079.70" / "$2,400". Rupees use Indian digit grouping; whole amounts drop
 * the ".00" (pass { decimals: true } to always show them).
 */
export function formatMoney(cents, currency = '', { decimals = false } = {}) {
  const neg = cents < 0;
  const abs = Math.abs(Math.round(cents));
  const whole = Math.floor(abs / 100).toLocaleString(currency.trim() === '₹' ? 'en-IN' : 'en-US');
  const frac = abs % 100;
  const tail = frac || decimals ? `.${String(frac).padStart(2, '0')}` : '';
  return `${neg ? '−' : ''}${currency}${whole}${tail}`;
}

/** For a glance: from one lakh up in thousands, "₹268K". One decimal at most ("₹134.8K"), and none from 1,000K up. */
export function shortMoney(cents, currency = '') {
  if (Math.abs(cents) < 1e7) return formatMoney(cents, currency);
  const k = Math.abs(cents) / 1e5;
  return `${cents < 0 ? '−' : ''}${currency}${k.toLocaleString('en-US', { maximumFractionDigits: k < 1000 ? 1 : 0 })}K`;
}

/**
 * Distribute `total` across `weights` ({id: weight>0}) proportionally,
 * using largest-remainder so the parts always sum exactly to total.
 *
 * Ids are sorted first so the result never depends on the order of the keys: the real Firestore
 * returns maps sorted by key, while the phone that wrote an expense still has it in insertion
 * order. Without this, phones could disagree on who gets the leftover paisa, and a "Mark paid"
 * recorded on one phone left a few paise "owed" on the others. Sorted order is what most phones
 * already saw, so existing trips keep their numbers.
 */
export function distribute(total, weights) {
  const ids = Object.keys(weights).filter((id) => weights[id] > 0).sort();
  const sum = ids.reduce((a, id) => a + weights[id], 0);
  const out = {};
  if (!ids.length || sum <= 0) return out;
  let assigned = 0;
  const rems = ids.map((id) => {
    const exact = (total * weights[id]) / sum;
    const base = Math.floor(exact);
    out[id] = base;
    assigned += base;
    return { id, rem: exact - base };
  });
  // Ties go to the earlier id (stable sort over sorted ids)
  rems.sort((a, b) => b.rem - a.rem);
  for (let i = 0; i < total - assigned; i++) out[rems[i % rems.length].id] += 1;
  return out;
}

/** Returns {personId: cents owed} for an expense entry. */
export function expenseShares(expense) {
  const { amount, split } = expense;
  const parts = split?.parts || {};
  if (split?.mode === 'exact') {
    const out = {};
    for (const [id, v] of Object.entries(parts)) if (v > 0) out[id] = v;
    return out;
  }
  if (split?.mode === 'shares') return distribute(amount, parts);
  // equal
  const eq = {};
  for (const [id, v] of Object.entries(parts)) if (v) eq[id] = 1;
  return distribute(amount, eq);
}

/**
 * Who paid an expense and how much: { personId: minor units }, always adding up to the amount.
 * One payer: only `paidBy` is stored. Several: `payers` too, with paidBy = whoever paid the most.
 * If the amount was changed without the payers (an older version of the app), they're scaled to fit.
 */
export function expensePayers(e) {
  const ids = Object.keys(e.payers || {}).filter((id) => e.payers[id] > 0);
  if (ids.length < 2) return e.paidBy ? { [ids[0] ?? e.paidBy]: e.amount } : {};
  const sum = ids.reduce((a, id) => a + e.payers[id], 0);
  if (sum !== e.amount) return distribute(e.amount, e.payers);
  return Object.fromEntries(ids.map((id) => [id, e.payers[id]]));
}

/** { paidBy, payers } to save. payers is null for a single payer; amounts of 0 are dropped. */
export function payerFields(amounts) {
  const ids = Object.keys(amounts).filter((id) => amounts[id] > 0).sort((a, b) => amounts[b] - amounts[a] || (a < b ? -1 : 1));
  return { paidBy: ids[0] || '', payers: ids.length > 1 ? Object.fromEntries(ids.map((id) => [id, amounts[id]])) : null };
}

/** "You", "You and Ravi", "You and 2 others", "3 people" (paid). `nameOf(me)` should give "You". */
export function payerLabel(e, nameOf, me) {
  const ids = Object.keys(expensePayers(e)).sort((a, b) => (b === me) - (a === me) || (b === e.paidBy) - (a === e.paidBy) || (a < b ? -1 : 1));
  if (ids.length <= 2) return ids.map(nameOf).join(' and ');
  return ids[0] === me ? `${nameOf(me)} and ${ids.length - 1} others` : `${ids.length} people`;
}

/** Validate a draft expense; returns error string or null. */
export function validateExpense(e) {
  if (!e.title?.trim()) return 'Give the expense a name';
  if (!Number.isInteger(e.amount) || e.amount <= 0) return 'Enter a valid amount';
  if (!e.paidBy) return 'Choose who paid';
  const shares = expenseShares(e);
  const ids = Object.keys(shares);
  if (!ids.length) return 'Select at least one person involved';
  const sum = ids.reduce((a, id) => a + shares[id], 0);
  if (sum !== e.amount) {
    const diff = e.amount - sum;
    return diff > 0
      ? `Split amounts are ${formatMoney(diff)} short of the total`
      : `Split amounts exceed the total by ${formatMoney(-diff)}`;
  }
  return null;
}

/**
 * Net balance per person: positive = should receive, negative = owes.
 * Payments: `from` paid `to`, so from's balance goes up, to's goes down.
 */
export function computeBalances(people, entries) {
  const bal = {};
  const paid = {};
  const spent = {};
  for (const p of people) {
    bal[p.id] = 0;
    paid[p.id] = 0;
    spent[p.id] = 0;
  }
  const add = (obj, id, v) => {
    obj[id] = (obj[id] || 0) + v;
  };
  for (const e of entries) {
    if (e.type === 'payment') {
      add(bal, e.from, e.amount);
      add(bal, e.to, -e.amount);
    } else {
      for (const [id, v] of Object.entries(expensePayers(e))) {
        add(bal, id, v);
        add(paid, id, v);
      }
      for (const [id, v] of Object.entries(expenseShares(e))) {
        add(bal, id, -v);
        add(spent, id, v);
      }
    }
  }
  return { balances: bal, paid, spent };
}

/**
 * Debts smaller than one whole unit (₹1, $1, …) are rounding dust: a UPI payment rounded to the
 * rupee, or old payments recorded before splits were order-independent. They're treated as settled
 * so nobody is asked to pay ₹0.07.
 */
export const DUST = 100;
export const isSettled = (amount) => Math.abs(amount) < DUST;

/** Greedy minimal-ish settlement: repeatedly match the largest debtor with the largest creditor. */
export function suggestSettlements(balances) {
  const debtors = [];
  const creditors = [];
  for (const [id, v] of Object.entries(balances)) {
    if (v < 0) debtors.push({ id, amt: -v });
    else if (v > 0) creditors.push({ id, amt: v });
  }
  const out = [];
  while (debtors.length && creditors.length) {
    debtors.sort((a, b) => b.amt - a.amt);
    creditors.sort((a, b) => b.amt - a.amt);
    const d = debtors[0];
    const c = creditors[0];
    const amt = Math.min(d.amt, c.amt);
    out.push({ from: d.id, to: c.id, amount: amt });
    d.amt -= amt;
    c.amt -= amt;
    if (!d.amt) debtors.shift();
    if (!c.amt) creditors.shift();
  }
  return out.filter((s) => !isSettled(s.amount));
}

/**
 * Everyone ever added to the trip, in order: [{ id, name, removed, group? }]. The stored people list is
 * append-only; renames and removals are overlaid from trip.personMeta.
 */
export function tripPeople(trip) {
  const meta = trip?.personMeta || {};
  return (trip?.people || []).map((p) => ({
    id: p.id,
    name: meta[p.id]?.name || p.name,
    removed: Boolean(meta[p.id]?.removed),
    ...(typeof meta[p.id]?.group === 'string' && { group: meta[p.id].group }), // see shared.js
  }));
}

/** Person ids an entry refers to. A part of 0 (included but owing nothing) doesn't count. */
export function entryPeople(e) {
  const parts = e.split?.parts || {};
  return e.type === 'payment' ? [e.from, e.to] : [...Object.keys(expensePayers(e)), ...Object.keys(parts).filter((id) => parts[id] > 0)];
}

/** Split the raw entry list into live entries and recently deleted ones (newest deletion first). */
export function splitDeleted(all) {
  const live = [];
  const deleted = [];
  for (const e of all) (e.deletedAt ? deleted : live).push(e);
  const ms = (t) => t?.toMillis?.() ?? 0;
  deleted.sort((a, b) => ms(b.deletedAt) - ms(a.deletedAt));
  return { live, deleted };
}

/** A deleted entry can only come back if everyone it mentions is still in the trip. */
export function canRestore(e, people) {
  const ids = new Set(['pot', ...people.map((p) => p.id)]); // the common pot (pot.js) can't be removed
  return entryPeople(e).every((id) => ids.has(id));
}

/** Only live entries count: deleted ones don't block removing someone (they just can't be restored). */
export function isPersonUsed(personId, entries) {
  return entries.some((e) =>
    e.type === 'payment'
      ? e.from === personId || e.to === personId
      : expensePayers(e)[personId] > 0 || (e.split?.parts && e.split.parts[personId]),
  );
}

/**
 * Direct (un-simplified) debts: who owes whom based on who actually paid for what,
 * netted per pair and reduced by recorded payments. Returns [{from, to, amount}].
 * With `unitOf` (shared.js), people who share a balance count as one.
 */
export function pairwiseDebts(entries, unitOf = (id) => id) {
  const owe = {}; // owe[a][b] = amount a owes b (before netting)
  const add = (a, b, v) => {
    if (a === b || !v) return;
    owe[a] ??= {};
    owe[a][b] = (owe[a][b] || 0) + v;
  };
  for (const e of entries) {
    if (e.type === 'payment') add(unitOf(e.to), unitOf(e.from), e.amount); // paying back = the receiver now "owes" it back
    else {
      // Per expense: whoever paid less than their share owes those who paid more. With one payer
      // that's simply "everyone owes the payer their share". Ids are sorted so all phones agree
      const net = {};
      const count = (id, v) => { net[unitOf(id)] = (net[unitOf(id)] || 0) + v; };
      for (const [id, v] of Object.entries(expensePayers(e))) count(id, v);
      for (const [id, v] of Object.entries(expenseShares(e))) count(id, -v);
      const ids = Object.keys(net).sort();
      const lenders = ids.filter((id) => net[id] > 0);
      for (const id of ids) {
        while (net[id] < 0 && lenders.length) {
          const to = lenders[0];
          const v = Math.min(-net[id], net[to]);
          add(id, to, v);
          net[id] += v;
          net[to] -= v;
          if (!net[to]) lenders.shift();
        }
      }
    }
  }
  const out = [];
  const seen = new Set();
  for (const a of Object.keys(owe)) {
    for (const b of Object.keys(owe[a])) {
      const key = a < b ? `${a}|${b}` : `${b}|${a}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const net = (owe[a]?.[b] || 0) - (owe[b]?.[a] || 0);
      if (net > 0) out.push({ from: a, to: b, amount: net });
      else if (net < 0) out.push({ from: b, to: a, amount: -net });
    }
  }
  return out.filter((s) => !isSettled(s.amount)).sort((x, y) => y.amount - x.amount);
}
