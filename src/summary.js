import { formatMoney } from './logic.js';

/**
 * Plain-text trip summary for a group chat. No markdown (*bold* only works in some apps).
 * `settlements` are the same lines the Balances tab shows, so the two always agree.
 */
export function tripSummary({ name, currency, total, people, settlements, byId, url }) {
  const who = (id) => byId[id]?.name || 'Someone';
  const count = `${people.length} ${people.length === 1 ? 'person' : 'people'}`;
  const lines = settlements.length
    ? ['To settle up:', ...settlements.map((s) => `• ${who(s.from)} pays ${who(s.to)} ${formatMoney(s.amount, currency)}`)]
    : ['Everyone is settled up 🎉'];
  return [
    name,
    `Total spent: ${formatMoney(total, currency)} (${count})`,
    '',
    ...lines,
    '',
    `See all expenses: ${url}`,
  ].join('\n');
}
