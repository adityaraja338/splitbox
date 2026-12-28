// Bringing a group over from Splitwise. Pure: no React, no Firestore.
//
// Splitwise's "Export as spreadsheet" is a CSV: Date, Description, Category, Cost, Currency, then one column per
// person with what they paid minus their share, and "Total balance" rows (no cost) at the end. The headings are in
// the account's language, so columns go by position. It doesn't say who paid what when several people paid, so
// that part is worked out; every balance still comes out the same, and is checked against the totals.
import { MAX_AMOUNT, computeBalances, distribute, expenseShares, newId } from './logic.js';
import { categoryFor } from './category.js';

/** Each expense is a read for every phone that opens the trip (free plan), so older ones become one opening balance. */
export const MAX_ROWS = 500;
const FIXED = 5; // columns before the people
const REEXPORT = "Export it again and choose the file as it is, without opening it in Excel first.";

const SYMBOLS = {
  INR: '₹', USD: '$', EUR: '€', GBP: '£', JPY: '¥', AUD: 'A$', CAD: 'C$', SGD: 'S$', THB: '฿', IDR: 'Rp ', MYR: 'RM ',
};
export const symbolOf = (code) => SYMBOLS[code] ?? (code ? `${code.slice(0, 5)} ` : '');

// "Payment" in the languages Splitwise comes in. If one is missing, payments show as expenses; balances stay right.
const PAYMENT = /^(payment|zahlung|pago|paiement|pagamento|betaling|płatność|pembayaran|betalning|支払い|付款)$/i;

// Splitwise's categories (English); the rest are guessed from the title
const CATEGORIES = {
  groceries: 'Groceries', food: 'Dining out|Liquor|Food and drink', flights: 'Plane', stay: 'Hotel',
  transport: 'Bicycle|Bus/train|Car|Gas/fuel|Parking|Taxi|Transportation',
  activities: 'Games|Movies|Music|Sports|Entertainment', shopping: 'Clothing|Electronics|Gifts', health: 'Medical expenses',
  home: 'Rent|Mortgage|Household supplies|Furniture|Maintenance|Services|Electricity|Heat/gas|Water|TV/Phone/Internet|Cleaning|Trash|Utilities|Home',
};
const CATEGORY = Object.fromEntries(Object.entries(CATEGORIES).flatMap(([id, names]) => names.split('|').map((n) => [n.toLowerCase(), id])));

function readCsv(text) {
  const rows = [[]];
  let cell = '';
  let quoted = false;
  const s = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (s[i + 1] === '"') { cell += c; i++; } else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === ',') { rows.at(-1).push(cell.trim()); cell = ''; } else if (c === '\n') { rows.at(-1).push(cell.trim()); cell = ''; rows.push([]); } else if (c !== '\r') cell += c;
  }
  rows.at(-1).push(cell.trim());
  return rows.filter((r) => r.some(Boolean));
}

/** "1,234.50" → 123450. NaN for anything unclear, such as "12,50". */
function readMoney(text) {
  if (!/^-?(\d+|\d{1,3}(,\d{3})+)(\.\d+)?$/.test(text)) return NaN;
  return Math.round(Number(text.replace(/,/g, '')) * 100);
}

const cut = (text, max) => [...text].reduce((a, c) => (a.length + c.length <= max ? a + c : a), '');

function realDay(text) {
  const d = new Date(`${text}T00:00:00Z`);
  return /^\d{4}-\d{2}-\d{2}$/.test(text) && !Number.isNaN(+d) && d.toISOString().startsWith(text);
}

/** Read the file. Returns { error } or { people, rows, totals, currencies: [code, most used first] }. */
export function readSplitwise(text) {
  const [head, ...lines] = readCsv(text);
  if (!head || head.length < FIXED + 1 || !lines.length) return { error: `This doesn't look like a Splitwise export. ${REEXPORT}` };
  const width = head.findLastIndex(Boolean) + 1;
  const names = head.slice(FIXED, width);
  if (names.length > 100) return { error: 'This group has more than 100 people, which is more than a trip can have.' };
  const taken = new Set();
  const people = names.map((raw, i) => {
    const base = cut(raw, 36).trim() || `Person ${i + 1}`;
    let name = base;
    for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${base} ${n}`;
    taken.add(name.toLowerCase());
    return { id: newId(), name };
  });

  const rows = [];
  const totals = {};
  for (const line of lines) {
    const [date, title, category, cost, currency] = line;
    const nets = Object.fromEntries(people.map((p, i) => [p.id, readMoney(line[FIXED + i] || '0')]));
    const fine = Object.values(nets).every(Number.isSafeInteger);
    if (!cost) { // "Total balance", one per currency
      if (fine && currency) totals[currency] = nets;
      continue;
    }
    const amount = readMoney(cost);
    if (!fine || !realDay(date) || !(Math.abs(amount) < MAX_AMOUNT)) {
      return { error: `Couldn't read this line: “${cut(title || date || '', 40)}”. ${REEXPORT}` };
    }
    rows.push({ date, title, category, amount, currency, nets });
  }
  if (!rows.length) return { error: 'There are no expenses in this file.' };
  const count = {};
  for (const r of rows) count[r.currency] = (count[r.currency] || 0) + 1;
  return { people, rows, totals, currencies: Object.keys(count).sort((a, b) => count[b] - count[a]) };
}

/** Payments that move everyone's balance by `nets`: from whoever goes up to whoever goes down. */
function transfers(nets) {
  const up = Object.keys(nets).filter((id) => nets[id] > 0).map((id) => [id, nets[id]]);
  const down = Object.keys(nets).filter((id) => nets[id] < 0).map((id) => [id, -nets[id]]);
  const out = [];
  while (up.length && down.length) {
    const amount = Math.min(up[0][1], down[0][1]);
    out.push({ from: up[0][0], to: down[0][0], amount });
    if (!(up[0][1] -= amount)) up.shift();
    if (!(down[0][1] -= amount)) down.shift();
  }
  return out;
}

const payment = (t, date, note) => ({ type: 'payment', ...t, date, note: cut(note, 100) });

function expense({ date, title, category, amount: cost, nets }) {
  const ids = Object.keys(nets);
  const payers = ids.filter((id) => nets[id] > 0);
  const owed = Object.fromEntries(ids.filter((id) => nets[id] < 0).map((id) => [id, -nets[id]]));
  const owedSum = Object.values(owed).reduce((a, b) => a + b, 0);
  const amount = Math.max(cost, owedSum);
  // What nobody else owes was the payers' own share. With one payer that's exact; several are taken to share it
  // equally, which is also right for a bill split equally between everyone.
  const own = distribute(amount - owedSum, Object.fromEntries(payers.map((id) => [id, 1])));
  const lent = distribute(owedSum, Object.fromEntries(payers.map((id) => [id, nets[id]])));
  const shares = { ...own, ...owed };
  for (const id of Object.keys(shares)) if (!shares[id]) delete shares[id];
  const paid = payers.map((id) => [id, own[id] + lent[id]]).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));

  const names = Object.keys(shares);
  const parts = Object.fromEntries(names.map((id) => [id, 1]));
  const equal = distribute(amount, parts);
  const even = Math.max(...Object.values(shares)) - Math.min(...Object.values(shares)) <= 1;
  const split = names.every((id) => equal[id] === shares[id]) ? { mode: 'equal', parts }
    // Equal, but the odd paisa went to someone else: keep the exact amounts, with nobody's typed by hand (split.js)
    : { mode: 'exact', parts: shares, ...(even && { manual: [] }) };

  const label = cut(title, 100).trim() || 'Expense';
  const known = CATEGORY[category.toLowerCase().replace(/ - other$/, '')];
  return {
    type: 'expense', title: label, amount, date, paidBy: paid[0][0],
    payers: paid.length > 1 ? Object.fromEntries(paid) : null,
    split, category: known && known !== categoryFor(label).id ? known : null,
  };
}

/**
 * Everything to add for one currency, oldest first:
 *   entries, balances { personId: minor units }, expenses + payments (counts), from + to (dates)
 *   older     { count, before } if older rows became an opening balance
 *   skipped   rows that changed nobody's balance (the file doesn't say whose they were)
 *   refunds   rows with a negative cost, added as payments
 *   matches   true/false against Splitwise's own totals, null if the file has none
 */
export function planImport({ people, rows, totals }, currency) {
  const all = rows.filter((r) => r.currency === currency).map((r, i) => ({ ...r, i }))
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.i - b.i));
  const useful = all.filter((r) => Object.values(r.nets).some(Boolean));
  const old = useful.slice(0, Math.max(0, useful.length - MAX_ROWS));
  const recent = useful.slice(old.length);
  const entries = [];

  if (old.length) {
    const sum = Object.fromEntries(people.map((p) => [p.id, old.reduce((a, r) => a + r.nets[p.id], 0)]));
    entries.push(...transfers(sum).map((t) => payment(t, old.at(-1).date, 'Balance from before, in Splitwise')));
  }
  let refunds = 0;
  for (const r of recent) {
    const signs = Object.values(r.nets);
    const pay = PAYMENT.test(r.category);
    if (pay || r.amount <= 0) {
      if (!pay) refunds++;
      entries.push(...transfers(r.nets).map((t) => payment(t, r.date, pay ? '' : r.title)));
    } else if (signs.some((n) => n > 0) && signs.some((n) => n < 0)) entries.push(expense(r));
  }

  const { balances } = computeBalances(people, entries);
  const total = totals[currency];
  return {
    entries,
    balances,
    expenses: entries.filter((e) => e.type === 'expense').length,
    payments: entries.filter((e) => e.type === 'payment').length,
    from: all[0]?.date,
    to: all.at(-1)?.date,
    older: old.length ? { count: old.length, before: recent[0].date } : null,
    skipped: all.length - useful.length,
    refunds,
    // Splitwise's own rounding can be a paisa out per row, so under one whole unit is a match
    matches: total ? people.every((p) => Math.abs(total[p.id] - balances[p.id]) < 100) : null,
  };
}

/** "goa-trip_2026-12-28_export.csv" → "Goa trip" */
export function groupName(file) {
  const name = file.replace(/\.[^.]*$/, '').replace(/\(\d+\)/g, '').replace(/\d{4}-\d{2}-\d{2}/g, '').replace(/export/gi, '')
    .replace(/[-_\s]+/g, ' ').trim();
  return cut(name.charAt(0).toUpperCase() + name.slice(1), 80);
}
