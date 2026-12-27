import { byCategory, categoryLabel, categoryOf } from '../category.js';
import { whoHad } from '../bill.js';
import { POT_ID } from '../pot.js';
import { budgetStatus, computeBalances, expensePayers, expenseShares, payerLabel, toInput } from '../logic.js';

/** Everything the PDF and Excel files show, oldest first. Amounts stay in minor units. */
export function buildReport({ name, currency, people, entries, settlements, byId, units = [], unitById = byId, budget }) {
  const who = (id) => byId[id]?.name || 'Someone';
  const at = (e) => e.createdAt?.toMillis?.() || 0;
  const sorted = [...entries].sort((a, b) => (a.date || '').localeCompare(b.date || '') || at(a) - at(b));
  const { balances, paid, spent } = computeBalances(people, entries);
  // Removed people still appear if they have money in the trip
  const ids = [...people.map((p) => p.id), ...Object.keys(balances).filter((id) => !people.some((p) => p.id === id))];

  const row = (id, name) => ({
    id, name, paid: paid[id] || 0, share: spent[id] || 0, balance: balances[id] || 0,
    payments: (balances[id] || 0) - (paid[id] || 0) + (spent[id] || 0), // paid − share + payments = balance
  });
  const together = (u) => {
    const rows = u.members.map((m) => row(m.id));
    const sum = (k) => rows.reduce((a, r) => a + r[k], 0);
    return { id: u.id, name: u.name, paid: sum('paid'), share: sum('share'), payments: sum('payments'), balance: sum('balance') };
  };

  const expenses = sorted.filter((e) => e.type !== 'payment').map((e) => {
    const shares = expenseShares(e);
    const payers = Object.entries(expensePayers(e)).sort((a, b) => b[1] - a[1]);
    const sharers = ids.filter((id) => shares[id] > 0);
    return {
      date: e.date, title: e.title, category: categoryLabel(categoryOf(e)), amount: e.amount, shares,
      paidBy: payerLabel(e, who),
      paidByFull: payers.length > 1 ? payers.map(([id, v]) => `${who(id)} (${toInput(v)})`).join(', ') : payerLabel(e, who),
      forWhom: sharers.length === people.length && people.length > 1 ? 'Everyone' : sharers.length > 3 ? `${sharers.length} people` : sharers.map(who).join(', '),
    };
  });
  const payments = sorted.filter((e) => e.type === 'payment')
    .map((e) => ({ date: e.date, from: who(e.from), to: who(e.to), amount: e.amount, note: e.note || '' }));
  const dates = expenses.map((e) => e.date).filter(Boolean);
  const total = expenses.reduce((a, e) => a + e.amount, 0);
  return {
    name, currency, expenses, payments,
    items: sorted.flatMap((e) => (e.split?.items || []).map((i) => ({
      date: e.date, expense: e.title, item: i.name, amount: i.amount,
      who: whoHad(i.people, Object.keys(e.split.parts).length, who) === 'Everyone' ? 'Everyone there' : i.people.map(who).join(', '),
    }))), categories: byCategory(entries),
    total, budget: budgetStatus(total, budget),
    from: dates[0], to: dates[dates.length - 1],
    // The common pot is a row too, so the columns add up, but it isn't one of the people
    people: ids.map((id) => row(id, id === POT_ID ? 'Common pot' : who(id))),
    count: ids.filter((id) => id !== POT_ID).length,
    shared: units.filter((u) => u.members).map(together), // couples and families that settle as one
    settlements: settlements.map((s) => ({ from: unitById[s.from]?.name || who(s.from), to: unitById[s.to]?.name || who(s.to), amount: s.amount })),
  };
}

/** "Goa 2026" → "Goa 2026 - Splitbox.pdf", without characters that phones or Windows refuse. */
export function fileName(name, ext) {
  // eslint-disable-next-line no-control-regex
  const safe = name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().replace(/^\.+|\.+$/g, '');
  return `${safe || 'Trip'} - Splitbox.${ext}`;
}
