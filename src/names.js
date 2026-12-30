// The list of names on the first visit's bill: one empty line at the end, none in between.
let last = 0;
const newRow = () => ({ id: `n${++last}`, name: '' });
export const startRows = () => [newRow(), newRow()];

const blank = (r) => !r.name.trim();

/**
 * Close empty lines and add the next one. Rows on their way out stay in the list as `gone` until their
 * animation ends. The first line is always "you", and at least two lines are shown. The line being typed
 * in (`focus` = its id) stays, so emptying a name to retype it doesn't take the line away.
 */
export function tidyRows(rows, focus = null) {
  const gone = new Set();
  let live = rows.filter((r) => !r.gone);
  const drop = (r) => { gone.add(r.id); live = live.filter((x) => x !== r); };
  for (const r of live.slice(1, -1)) if (blank(r) && r.id !== focus) drop(r);
  while (live.length > 2 && blank(live.at(-1)) && blank(live.at(-2))) drop(live.at(-1).id === focus ? live.at(-2) : live.at(-1));
  const next = gone.size ? rows.map((r) => (gone.has(r.id) ? { ...r, gone: true } : r)) : rows;
  return live.length < 2 || !blank(live.at(-1)) ? [...next, { ...newRow(), added: true }] : next;
}

/** Take someone off the list. The first line is only emptied. */
export function removeRow(rows, id) {
  const first = rows.find((r) => !r.gone);
  return rows.map((r) => (r.id !== id ? r : r === first ? { ...r, name: '' } : { ...r, gone: true }));
}

export const namesOf = (rows) => rows.filter((r) => !r.gone).map((r) => r.name.trim()).filter(Boolean);

/** The first name that's there twice, or undefined. */
export const twice = (names) => names.find((n, i) => names.findIndex((x) => x.toLowerCase() === n.toLowerCase()) < i);

/** Who's in a trip, in one short line. */
export function whoLine(names) {
  if (names.length > 3) return `${names[0]}, ${names[1]} and ${names.length - 2} more`;
  return names.join(', ').replace(/, ([^,]*)$/, ' and $1');
}
