// Edit history: what an expense or payment looked like before and after each edit. Pure: no React,
// no Firestore. Records are written by updateEntry() in api.js, shown by components/History.jsx.
import { expensePayers, expenseShares, formatMoney } from './logic.js';
import { describeItems } from './bill.js';
import { categoryFor, categoryLabel } from './category.js';

const FIELDS = {
  expense: ['title', 'amount', 'paidBy', 'payers', 'date', 'split', 'category'],
  payment: ['from', 'to', 'amount', 'date', 'note'],
};
const CLEARABLE = ['payers', 'category']; // absent and null mean the same

/** Only what people can edit: no dates of change, device ids or deletion marks. */
export function content(entry) {
  return Object.fromEntries(FIELDS[entry.type].filter((k) => entry[k] !== undefined).map((k) => [k, entry[k]]));
}

/** Ready to save over the current entry: fields this version didn't have are cleared. */
export function restored(type, version) {
  const blank = type === 'expense' ? Object.fromEntries(CLEARABLE.map((k) => [k, null])) : {};
  return { ...blank, ...version, type };
}

// Maps arrive in any key order (see distribute()), so compare with sorted keys
const stable = (v) => {
  if (Array.isArray(v)) return `[${v.map(stable)}]`;
  if (v && typeof v === 'object') return `{${Object.keys(v).sort().map((k) => `${k}:${stable(v[k])}`)}}`;
  return JSON.stringify(v ?? null);
};
export const sameContent = (type, a, b) => FIELDS[type].every((k) => stable(a[k]) === stable(b[k]));

/** [{ label, from, to }] in words, for the fields that differ. Empty if nothing visible changed. */
export function changes(type, before, after, { nameOf, currency }) {
  const money = (n) => formatMoney(n, currency);
  const day = (d) => (d ? new Date(`${d}T00:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : 'None');
  const people = (amounts, show) => Object.keys(amounts).sort().map((id) => [nameOf(id), show(amounts[id])].filter(Boolean).join(' ')).join(', ');
  const paidBy = (e) => {
    const paid = expensePayers(e);
    return people(paid, Object.keys(paid).length > 1 ? money : () => '');
  };
  const split = (e) => {
    const { mode, parts = {} } = e.split || {};
    if (mode === 'exact') return people(expenseShares(e), money);
    if (mode === 'shares') {
      const sum = Object.values(parts).reduce((a, n) => a + n, 0) || 1;
      const pct = (n) => `${Math.round((n / sum) * 10000) / 100}%`;
      return people(Object.fromEntries(Object.entries(parts).filter(([, n]) => n > 0)), pct);
    }
    return `Equally: ${people(parts, () => '')}`;
  };
  const rows = type === 'payment'
    ? [
      ['Amount', (e) => money(e.amount)],
      ['From', (e) => nameOf(e.from)],
      ['To', (e) => nameOf(e.to)],
      ['Date', (e) => day(e.date)],
      ['Note', (e) => e.note || 'None'],
    ]
    : [
      ['Amount', (e) => money(e.amount)],
      ['Name', (e) => e.title],
      ['Category', (e) => categoryLabel(categoryFor(e.title, e.category).id)],
      ['Paid by', paidBy],
      ['Date', (e) => day(e.date)],
      ['Split', split],
      ['Items', (e) => describeItems(e.split, nameOf, currency) || 'None'],
    ];
  return rows.map(([label, show]) => ({ label, from: show(before), to: show(after) })).filter((r) => r.from !== r.to);
}
