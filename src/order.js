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

export const LIST_UP_TO = 3; // this many empty days are listed; more go on a wheel
const BACK = 3650; // how far below the oldest day the last wheel goes

/**
 * What to show between two days while dragging: { days: ['2026-12-11', …] } newest first, or
 * { wheel: { from, count } } where `from` is the day number of the newest. null = nothing between them.
 */
export function daysBetween(newer, older) {
  const count = newer - older - 1;
  if (!(count > 0)) return null;
  if (count <= LIST_UP_TO) return { days: Array.from({ length: count }, (_, i) => dateOf(newer - 1 - i)) };
  return { wheel: { from: newer - 1, count } };
}
/** Above the newest day: up to today. Below the oldest: ten years back. */
export const daysAbove = (newest, today) => daysBetween(today + 1, newest);
export const daysBelow = (oldest) => ({ wheel: { from: oldest - 1, count: BACK } });

/**
 * How fast a wheel turns, in days a second. `reach` = how far from its middle it's held (−1 top … 1 bottom),
 * `held` = seconds so far. Slow at first, to pick a day; then faster, so any gap takes a few seconds at most.
 */
export function wheelSpeed(reach, held, count) {
  const far = Math.min(1, (Math.abs(reach) - 0.22) / 0.78);
  if (far <= 0) return 0;
  const top = Math.min(150, Math.max(7, count / 3));
  const speed = Math.min(top, (2 + 5 * far) * (1 + Math.max(0, held - 0.8) ** 2 * 2.5));
  return Math.sign(reach) * speed * (0.35 + 0.65 * far);
}
