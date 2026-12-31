// The trips on this device and the ones in the account, put together. Pure and unit-tested; account.js does the rest.

/** What the account keeps of a trip on this device's list. */
export const packTrip = (t, me) => ({
  name: String(t.name || '').slice(0, 80),
  people: (t.people || []).slice(0, 100),
  me: me || '',
  view: Boolean(t.view),
  budget: Boolean(t.budget),
  at: Math.round(t.at) || 0,
});
const unpack = (code, d) => ({ code, name: d.name, at: d.at, people: d.people, ...(d.view && { view: true }), ...(d.budget && { budget: true }) });

/**
 * local   the list on this device; me = { code: personId } who you are here
 * remote  { code: saved } what's in the account
 * base    { code: personId } what was in the account last time this device looked
 * synced  `remote` is what the server has, not only this device's copy of it
 * → { list, me, save: { code: data }, base }
 *
 * A trip that's only here is new, unless it was in the account last time: then it was taken off the list on
 * another device. Of a trip in both, whoever opened it last knows its name best.
 */
export function mergeTrips({ local, me, remote, base, synced }) {
  const list = [];
  const who = {};
  const save = {};
  for (const t of local) {
    const r = remote[t.code];
    if (!r) {
      if (synced && t.code in base) continue;
      list.push(t);
      if (synced) save[t.code] = packTrip(t, me[t.code]);
      continue;
    }
    const here = me[t.code] || '';
    // Changed here since last time, or never compared: this device's answer. Otherwise the account's
    who[t.code] = here && here !== base[t.code] ? here : r.me || here;
    const best = t.at > r.at ? t : unpack(t.code, r);
    list.push(best);
    const data = packTrip(best, who[t.code]);
    const same = ['name', 'me', 'budget', 'at'].every((k) => data[k] === r[k]) && data.people.join('\n') === (r.people || []).join('\n');
    if (synced && !same) save[t.code] = data;
  }
  for (const [code, r] of Object.entries(remote)) {
    if (local.some((t) => t.code === code)) continue;
    list.push(unpack(code, r));
    who[code] = r.me || '';
  }
  list.sort((a, b) => b.at - a.at);
  const known = { ...remote, ...save };
  return { list, me: who, save, base: synced ? Object.fromEntries(Object.keys(known).map((c) => [c, known[c].me || ''])) : base };
}
