// Repeating expenses (rent, wifi). Pure: no React, no Firestore.
// The schedule is on the trip: repeats: { [root]: { every, start, after } }, where root = the id of the expense
// it began with. Each later one is an ordinary expense with the id "root_YYYY-MM-DD", so two phones can never add
// the same one twice, and a deleted one isn't added again. There's no server: whoever opens the trip adds what's due.

export const EVERY = [['week', 'Every week'], ['2weeks', 'Every 2 weeks'], ['month', 'Every month'], ['year', 'Every year']];
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const AT_ONCE = 40; // more than this are added in turns

export const rootOf = (id) => id.split('_')[0];
const slotOf = (id) => id.split('_')[1] || '';
export const isAutomatic = (id) => id.includes('_');
export const everyLabel = (every) => EVERY.find(([id]) => id === every)?.[1] || '';

/** The nth date after `start`. A month that's too short uses its last day (31 Jan → 28 Feb → 31 Mar). */
function dateAt(start, every, n) {
  const [y, m, d] = start.split('-').map(Number);
  let date;
  if (every === 'week' || every === '2weeks') date = new Date(Date.UTC(y, m - 1, d + n * (every === 'week' ? 7 : 14)));
  else {
    const month = m - 1 + n * (every === 'year' ? 12 : 1);
    const last = new Date(Date.UTC(y, month + 1, 0)).getUTCDate();
    date = new Date(Date.UTC(y, month, Math.min(d, last)));
  }
  return date.toISOString().slice(0, 10);
}

/** Dates after `after`, up to and including `until` (or just the next one). */
function dates({ start, every }, after, until) {
  const out = [];
  for (let n = 1; n < 5000; n++) {
    const d = dateAt(start, every, n);
    if (until && d > until) break;
    if (d <= after) continue;
    out.push(d);
    if (!until) break;
  }
  return out;
}

/** A new schedule for an expense on `date`. It only looks ahead: dates that already passed aren't added. */
export const newRepeat = (every, date, today) => ({ every, start: date, after: date > today ? date : today });

/** The schedule an expense belongs to, or null. */
export function repeatOf(repeats, id) {
  const r = repeats?.[rootOf(id)];
  return r && everyLabel(r.every) && DAY.test(r.start) && DAY.test(r.after) ? r : null;
}
export const nextDate = (r, today) => dates(r, r.after > today ? r.after : today)[0];

/** The newest one that isn't deleted: the next ones copy it, so a changed rent carries on. */
export const latestOf = (root, entries) =>
  entries.filter((e) => rootOf(e.id) === root && !e.deletedAt).sort((a, b) => (slotOf(a.id) < slotOf(b.id) ? 1 : -1))[0];

/** What's due and missing, oldest first: [{ root, id, date, copy: id of the expense to copy }]. `all` includes deleted ones. */
export function dueRepeats(repeats, all, today) {
  const have = new Set(all.map((e) => e.id));
  const due = [];
  for (const root of Object.keys(repeats || {})) {
    const r = repeatOf(repeats, root);
    const copy = r && latestOf(root, all);
    if (!copy) continue;
    for (const date of dates(r, r.after, today)) {
      const id = `${root}_${date}`;
      if (!have.has(id)) due.push({ root, id, date, copy: copy.id });
    }
  }
  return due.sort((a, b) => (a.date + a.root < b.date + b.root ? -1 : 1)).slice(0, AT_ONCE);
}

/** For the list on the People tab, soonest first: [{ entry, every, next }] */
export const repeating = (repeats, entries, today) => Object.keys(repeats || {}).flatMap((root) => {
  const r = repeatOf(repeats, root);
  const entry = r && latestOf(root, entries);
  return entry ? [{ entry, every: r.every, next: nextDate(r, today) }] : [];
}).sort((a, b) => (a.next < b.next ? -1 : 1));
