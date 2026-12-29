// The read-only copy of a trip behind a view-only link (views/{id}). Pure: no React, no Firestore.
import { generateCode, tripPeople, splitDeleted } from './logic.js';

// Raise this whenever the packed format changes: an older app then leaves a newer copy alone
export const VIEW_VERSION = 6;
export const newViewId = () => generateCode(16);

// Every phone must produce exactly the same text for the same trip, or they'd keep overwriting
// each other. Maps can arrive in any key order (see distribute()), so keys are sorted
const sorted = (map) => map && Object.fromEntries(Object.keys(map).sort().map((k) => [k, map[k]]));

/**
 * Trip → text. Only what a viewer sees: never the trip code, device ids, who edited what, or
 * deleted entries. One JSON string, since Firestore would index every field of a big map.
 */
export function packView(trip, entries) {
  const live = splitDeleted(entries).live.sort((a, b) => (a.id < b.id ? -1 : 1));
  return JSON.stringify({
    name: trip.name,
    currency: trip.currency ?? '',
    simplify: trip.simplify !== false,
    ...(trip.budget && { budget: trip.budget }),
    ...(trip.pot && { pot: { holder: trip.pot.holder } }),
    people: tripPeople(trip).map((p) => ({ id: p.id, name: p.name, ...(p.removed && { removed: true }), ...(p.group && { group: p.group }) })),
    entries: live.map((e) => ({
      id: e.id, type: e.type, amount: e.amount, date: e.date, at: e.createdAt?.toMillis?.() ?? 0,
      ...(Number.isFinite(e.order) && { order: e.order }),
      ...(e.type === 'payment'
        ? { from: e.from, to: e.to, note: e.note || '' }
        : {
          title: e.title, paidBy: e.paidBy, split: {
            mode: e.split?.mode, parts: sorted(e.split?.parts || {}),
            ...(e.split?.items && { items: e.split.items.map((i) => ({ name: i.name, amount: i.amount, people: i.people })) }),
          },
          ...(e.payers && { payers: sorted(e.payers) }),
          ...(e.category && { category: e.category }),
        }),
    })),
  });
}

/** Text → the same shapes the trip page gets from Firestore. null if it can't be read. */
export function unpackView({ data }) {
  try {
    const { name, currency, simplify, budget, pot, people, entries } = JSON.parse(data);
    return {
      trip: {
        name, currency, simplify, people, ...(budget && { budget }), ...(pot && { pot }),
        personMeta: Object.fromEntries(people.filter((p) => p.removed || p.group).map((p) => [p.id, { ...(p.removed && { removed: true }), ...(p.group && { group: p.group }) }])),
      },
      entries: entries.map(({ at, ...e }) => ({ ...e, createdAt: { toMillis: () => at } })).sort((a, b) => b.createdAt.toMillis() - a.createdAt.toMillis()),
    };
  } catch {
    return null;
  }
}
