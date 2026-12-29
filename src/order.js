// The order of the expense list, and moving things in it by dragging (useSortDrag.js). Pure: no React, no Firestore.
//
// Newest date first; within a day by `order`, or else by when it was added. `order` is on the same scale
// (milliseconds), so something new still goes on top, and a move only has to write the entry that moved.

const added = (e) => e.createdAt?.toMillis?.() || 0;
export const orderOf = (e) => (Number.isFinite(e.order) ? e.order : added(e));

/** Every phone, the exports and the view-only copy must agree, so ties end with the id. */
export const compareEntries = (a, b) =>
  (b.date || '').localeCompare(a.date || '') || orderOf(b) - orderOf(a) || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0);

const STEP = 1000;
const CLOSEST = 0.01; // below this, halving again and again would run out of decimals

/**
 * The `order` values to save so that `entry` ends up on `date`, right below `aboveId` (null = on top of that day).
 * Usually { [entry.id]: n } or nothing at all. The whole day is only numbered again when there's no room
 * between two neighbours, such as imported expenses, which were all added in the same moment.
 */
export function placeEntry(entries, entry, date, aboveId) {
  const day = entries.filter((e) => e.date === date && e.id !== entry.id).sort(compareEntries);
  const i = day.findIndex((e) => e.id === aboveId) + 1;
  const above = i > 0 ? orderOf(day[i - 1]) : Infinity;
  const below = i < day.length ? orderOf(day[i]) : -Infinity;
  const now = orderOf(entry);
  if (now < above && now > below) return {};
  if (above === Infinity) return { [entry.id]: below + STEP };
  if (below === -Infinity) return { [entry.id]: above - STEP };
  if (above - below > CLOSEST) return { [entry.id]: (above + below) / 2 };
  const top = orderOf(day[0]);
  return Object.fromEntries([...day.slice(0, i), entry, ...day.slice(i)].map((e, k) => [e.id, top - k * STEP]));
}

/* Dates as whole day numbers, so no time zone or clock change can skip one */
const DAY = 86400000;
export const dayNumber = (date) => (/^\d{4}-\d\d-\d\d$/.test(date || '') ? Date.parse(`${date}T00:00:00Z`) / DAY : NaN);
export const dateOf = (n) => new Date(n * DAY).toISOString().slice(0, 10);

export const LIST_UP_TO = 3; // this many empty days are listed; more go on a week strip
const BACK = 3650; // how far below the oldest day the last strip goes

/**
 * What to show between two days while dragging: { days: ['2026-12-11', …] } newest first, or
 * { strip: { from, count } } where `from` is the day number of the newest. null = nothing between them.
 */
export function daysBetween(newer, older) {
  const count = newer - older - 1;
  if (!(count > 0)) return null;
  if (count <= LIST_UP_TO) return { days: Array.from({ length: count }, (_, i) => dateOf(newer - 1 - i)) };
  return { strip: { from: newer - 1, count } };
}
/** Above the newest day: up to today. Below the oldest: ten years back. */
export const daysAbove = (newest, today) => daysBetween(today + 1, newest);
export const daysBelow = (oldest) => ({ strip: { from: oldest - 1, count: BACK } });

/** Gaps of at least this many days also get month letters to jump with. */
export const MONTHS_FROM = 62;

/** The first day (number) of every month from the one `first` is in to the one `last` is in. */
export function monthsBetween(first, last) {
  const d = new Date(first * DAY);
  const found = [];
  for (let m = d.getUTCMonth(); ; m++) {
    const n = Date.UTC(d.getUTCFullYear(), m, 1) / DAY;
    if (n > last) return found;
    found.push(n);
  }
}

/** Seconds until the next week comes by, after holding at an arrow for `held` seconds: slow at first, then faster. */
export const stripPause = (held) => Math.max(0.08, 0.42 - held * 0.16);
