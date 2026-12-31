import { byCategory } from './category.js';
import { computeBalances, isSettled, pairwiseDebts, splitDeleted, suggestSettlements, tripPeople } from './logic.js';
import { compareEntries } from './order.js';
import { POT, POT_ID } from './pot.js';
import { balanceUnits, mergeStats, selfName } from './shared.js';

/**
 * A trip at a glance, for the home page on a computer: what's spent, where you stand and with whom.
 * The same sums as the trip page (Trip.jsx), so the two always say the same.
 * `mine` is null until this device knows who you are: { self, amount, with: [{ id, name, amount }] }, amounts > 0 = to you.
 */
export function standing(trip, all, meId) {
  const everyone = tripPeople(trip);
  const people = everyone.filter((p) => !p.removed);
  const byId = { ...Object.fromEntries(everyone.map((p) => [p.id, p])), [POT_ID]: POT };
  const entries = splitDeleted(all).live.sort(compareEntries);
  const spent = entries.filter((e) => e.type !== 'payment');
  const { units, unitOf } = balanceUnits(people);
  const unitById = { ...byId, ...Object.fromEntries(units.map((u) => [u.id, u])) };
  const { balances } = mergeStats(computeBalances(people, entries), unitOf);
  const base = { everyone, byId, total: spent.reduce((a, e) => a + e.amount, 0), count: spent.length, latest: entries.slice(0, 12), where: byCategory(spent), mine: null };
  if (!people.some((p) => p.id === meId)) return base;

  const me = unitOf(meId);
  const debts = trip.simplify !== false ? suggestSettlements(balances) : pairwiseDebts(entries, unitOf);
  const amount = balances[me] || 0;
  return {
    ...base,
    mine: {
      self: selfName(unitById[me], meId),
      amount: isSettled(amount) ? 0 : amount,
      with: debts.filter((s) => s.from === me || s.to === me).map((s) => {
        const id = s.from === me ? s.to : s.from;
        return { id, name: unitById[id]?.name || 'Someone', many: Boolean(unitById[id]?.members), amount: s.to === me ? s.amount : -s.amount };
      }).sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount)),
    },
  };
}
