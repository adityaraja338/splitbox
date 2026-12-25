// Who pays what while editing an Exact or Shares split. Pure: no React, no Firestore.
//
// Each mode has its own "manual" map { personId: typed text }. People in it are fixed; everyone
// else is automatic and shares what's left equally. Only the ids are saved (split.manual), so
// reopening an expense knows who may still be adjusted. The two modes never affect each other.
import { distribute, parseAmount, toInput, formatMoney } from './logic.js';

// Percentages are typed with two decimals, so parseAmount turns "33.33" into 3333 hundredths
const FULL = 10000;
const show = (n) => (n > 0 ? toInput(n) : '0');
const pct = (hundredths) => `${show(hundredths)}%`;

/**
 * Work out everyone's part.
 *   ids      people included in the expense
 *   manual   { id: text } typed values; an empty text counts as automatic
 *   precise  { id: { text, fraction } } saved fractions, used while that text is untouched so
 *            reopening "66.67%" (really 2/3) doesn't change the money
 * Returns parts (to save), text (to show), manual ids, left (minor units, or hundredths of a
 * percent; negative = over) and bad (id of an unreadable value).
 */
export function planSplit({ mode, amount, ids, manual, precise = {} }) {
  const isManual = (id) => (manual[id] ?? '').trim() !== '';
  const fixed = ids.filter(isManual);
  const auto = ids.filter((id) => !isManual(id));
  const parts = {};
  const text = {};
  let bad = null;

  const read = (id) => {
    const n = parseAmount(manual[id]);
    if (Number.isNaN(n)) bad ??= id;
    return Number.isNaN(n) ? 0 : n;
  };

  let left;
  if (mode === 'exact') {
    for (const id of fixed) parts[id] = read(id);
    const rest = amount - fixed.reduce((a, id) => a + parts[id], 0);
    const each = rest > 0 ? distribute(rest, Object.fromEntries(auto.map((id) => [id, 1]))) : {};
    for (const id of auto) {
      parts[id] = each[id] || 0;
      text[id] = amount > 0 ? show(parts[id]) : '';
    }
    left = auto.length && rest > 0 ? 0 : rest;
  } else {
    for (const id of fixed) {
      const seed = precise[id];
      parts[id] = seed && seed.text === manual[id] ? seed.fraction : read(id) / FULL;
    }
    let rest = 1 - fixed.reduce((a, id) => a + parts[id], 0);
    if (Math.abs(rest) < 0.5 / FULL) rest = 0; // float noise, not a real gap
    // Automatic people keep the full-precision fraction: rounding it would split money unevenly
    const each = rest > 0 && auto.length ? rest / auto.length : 0;
    for (const id of auto) {
      parts[id] = each;
      text[id] = show(Math.round(each * FULL));
    }
    left = auto.length && rest > 0 ? 0 : Math.round(rest * FULL);
  }
  for (const id of fixed) text[id] = manual[id];
  return { parts, text, manual: fixed, left, bad };
}

/** Message explaining why a plan can't be saved, or null. */
export function splitProblem(plan, mode, currency, nameOf) {
  if (plan.bad) return `Check ${nameOf(plan.bad)}'s ${mode === 'exact' ? 'amount' : 'percentage'}`;
  if (!plan.left) return null;
  const size = mode === 'exact' ? formatMoney(Math.abs(plan.left), currency) : pct(Math.abs(plan.left));
  return plan.left > 0
    ? `${size} isn't assigned to anyone. Unlock someone to let them take it.`
    : `The values you typed are ${size} over the total`;
}

/** The same for who paid: the amounts must add up to the total. */
export function paidProblem(plan, currency, nameOf) {
  if (plan.bad) return `Check what ${nameOf(plan.bad)} paid`;
  if (!plan.left) return null;
  return `What people paid adds up to ${formatMoney(Math.abs(plan.left), currency)} ${plan.left > 0 ? 'less' : 'more'} than the total`;
}

/** "₹200 left" / "12.5% over" for the badge. */
export function leftLabel(left, mode, currency) {
  const size = mode === 'exact' ? formatMoney(Math.abs(left), currency) : pct(Math.abs(left));
  return `${size} ${left > 0 ? 'left' : 'over'}`;
}

/**
 * Starting state for the form from a saved split: { exact, shares, precise }. Only the saved
 * mode carries typed values; the other starts equal.
 * Expenses saved before split.manual existed don't say who was typed: an even split is treated as
 * all automatic, an uneven one as all typed, so opening it never moves anyone's amount.
 */
export function seedManual(split, amount) {
  const seed = { exact: {}, shares: {}, precise: {} };
  const mode = split?.mode;
  if (mode !== 'exact' && mode !== 'shares') return seed;
  const parts = split.parts || {};
  const ids = Object.keys(parts);
  const sum = ids.reduce((a, id) => a + parts[id], 0);

  let typed = split.manual;
  if (!Array.isArray(typed)) {
    const equal = distribute(amount, Object.fromEntries(ids.map((id) => [id, 1])));
    const even = ids.every((id) => (mode === 'exact' ? parts[id] === equal[id] : parts[id] === parts[ids[0]]));
    typed = even ? [] : ids;
  }
  for (const id of typed) {
    if (!(id in parts)) continue;
    if (mode === 'exact') seed.exact[id] = show(parts[id]);
    else {
      const fraction = sum > 0 ? parts[id] / sum : 0;
      const text = show(Math.round(fraction * FULL));
      seed.shares[id] = text;
      seed.precise[id] = { text, fraction };
    }
  }
  return seed;
}
