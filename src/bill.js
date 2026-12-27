// Splitting a bill by item: who had what, with tax, tip or a discount shared in proportion. Pure.
// It's saved as an ordinary exact split plus the list it came from:
//   split: { mode: 'exact', parts, items: [{ name, amount, people: [personId] }] }
// so balances never need to know about items, and older app versions still get them right.
import { distribute, formatMoney, parseAmount, toInput } from './logic.js';

export const MAX_ITEMS = 60; // also in firestore.rules

let lastKey = 0;
/** One line while editing. `people` empty = shared by everyone who was there. `gone` = animating out. */
export const newItem = (fields) => ({ key: ++lastKey, name: '', text: '', people: [], gone: false, ...fields });

/** Saved items → lines to edit. */
export function seedItems(split) {
  const here = Object.keys(split?.parts || {});
  return (split?.items || []).map((i) => newItem({ name: i.name, text: toInput(i.amount), people: i.people.length === here.length ? [] : i.people }));
}

export const itemsTotal = (split) => (split?.items || []).reduce((a, i) => a + i.amount, 0);

/**
 * Work out everyone's part.
 *   amount  the bill's total, or 0 = just the items
 *   ids     who was there, in trip order
 *   items   lines being edited
 * Returns { items, parts } to save, `sum` of the items, `total`, `extra` = total − sum (tax and tip; negative =
 * discount) and `problem`, a message if it can't be saved.
 */
export function planBill({ amount, ids, items }) {
  const saved = [];
  const base = Object.fromEntries(ids.map((id) => [id, 0]));
  let problem = null;
  for (const it of items) {
    const name = it.name.trim();
    if (it.gone || (!name && !it.text.trim())) continue;
    const price = parseAmount(it.text);
    if (!(price > 0)) {
      problem ??= name ? `Add a price for ${name}` : 'Check the prices';
      continue;
    }
    const had = ids.filter((id) => it.people.includes(id));
    const people = had.length ? had : ids;
    saved.push({ name: name || 'Item', amount: price, people });
    const each = distribute(price, Object.fromEntries(people.map((id) => [id, 1])));
    for (const id of people) base[id] += each[id] || 0;
  }
  const sum = saved.reduce((a, i) => a + i.amount, 0);
  const total = amount || sum;
  if (!ids.length) problem ??= 'Select at least one person involved';
  if (!saved.length) problem ??= 'Add at least one item';
  // In proportion to what each person had. A 0 stays, so they still count as having been there
  return { items: saved, parts: { ...base, ...distribute(total, base) }, sum, total, extra: total - sum, problem };
}

/** "Everyone", "Asha & Ravi" or "4 people". */
export function whoHad(people, count, nameOf) {
  if (!people.length || people.length === count) return 'Everyone';
  return people.length <= 2 ? people.map(nameOf).join(' & ') : `${people.length} people`;
}

/** "Naan ₹200 (Asha & Ravi), …" for the edit history. */
export function describeItems(split, nameOf, currency) {
  const count = Object.keys(split?.parts || {}).length;
  return (split?.items || []).map((i) => `${i.name} ${formatMoney(i.amount, currency)} (${whoHad(i.people, count, nameOf)})`).join(', ');
}
