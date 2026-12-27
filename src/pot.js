// Common pot (a kitty): people put money in at the start and shared costs are paid from it. Pure.
// The pot takes part in entries like a person with a fixed id: putting money in is a payment to it,
// it can pay (part of) an expense, and it can pay people back. So balances add up by themselves:
// what's left in the pot is what it still owes the group. It never shares a cost.
import { expensePayers } from './logic.js';

export const POT_ID = 'pot'; // people's ids are random hex, so this can't clash
export const POT = { id: POT_ID, name: 'Pot', pot: true };

/** { in, spent, back, left, from: { personId: put in } }, or null if the pot appears nowhere. left < 0 = short. */
export function potStatus(entries) {
  const s = { in: 0, spent: 0, back: 0, left: 0, from: {} };
  let used = false;
  for (const e of entries) {
    if (e.type !== 'payment') {
      const v = expensePayers(e)[POT_ID] || 0;
      used ||= v > 0;
      s.spent += v;
    } else if (e.to === POT_ID) {
      used = true;
      s.in += e.amount;
      s.from[e.from] = (s.from[e.from] || 0) + e.amount;
    } else if (e.from === POT_ID) {
      used = true;
      s.back += e.amount;
    }
  }
  s.left = s.in - s.spent - s.back;
  return used ? s : null;
}
