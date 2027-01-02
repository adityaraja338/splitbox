import {
  doc, collection, setDoc, updateDoc,
  onSnapshot, getDocFromCache, getDocsFromCache, runTransaction, writeBatch, serverTimestamp, deleteField, query, orderBy, limit,
} from 'firebase/firestore';
import { db, ensureUser, currentUid } from './firebase.js';
import { expectAnswer } from './connection.js';
import { generateCode, newId, tripPeople } from './logic.js';
import { content } from './history.js';
import { POT_ID } from './pot.js';
import { VIEW_VERSION, packView, unpackView } from './view.js';

const tripRef = (code) => doc(db, 'trips', code);
const entriesRef = (code) => collection(db, 'trips', code, 'entries');

const GIVE_UP = 12000;

/**
 * `people`: names, or { id, name } where the ids are already in use. Gives up when the server stays silent, but it may still
 * hear about it later: to try again, pass the same `code` and people, and it can't become two trips.
 */
export function createTrip(trip) {
  let timer = 0;
  const late = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('unavailable')), GIVE_UP); });
  return Promise.race([makeTrip(trip), late]).finally(() => clearTimeout(timer));
}

async function makeTrip({ name, currency, people, code: wanted }) {
  await ensureUser();
  // Retry in the (astronomically unlikely) event of a code collision.
  for (let i = 0; i < 5; i++) {
    const code = (i === 0 && wanted) || generateCode();
    const ref = tripRef(code);
    const created = await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (snap.exists()) return code === wanted && snap.data().createdUid === currentUid(); // an earlier try did get through
      tx.set(ref, {
        name: name.trim(),
        currency,
        people: people.map((p) => (p.id ? { id: p.id, name: p.name } : { id: newId(), name: p.trim() })),
        createdAt: serverTimestamp(),
        createdUid: currentUid(),
      });
      return true;
    });
    if (created) return code;
  }
  throw new Error('Could not create trip, please try again');
}

/** Listen to a trip or view; if the server stays silent, something is done about it (connection.js). */
function listen(ref, onSnap, onError) {
  const answered = expectAnswer();
  const stop = onSnapshot(ref, { includeMetadataChanges: true }, (snap) => {
    if (!snap.metadata.fromCache) answered();
    onSnap(snap);
  }, (err) => { answered(); onError(err); });
  return () => { answered(); stop(); };
}

/**
 * onData(trip, { fromCache }): trip is null when the document doesn't exist.
 * A missing trip with fromCache=true means "couldn't reach the server yet", not "not found".
 */
export function watchTrip(code, onData, onError) {
  return listen(tripRef(code), (snap) => onData(snap.exists() ? { code, ...snap.data() } : null, { fromCache: snap.metadata.fromCache }), onError);
}

/**
 * A trip without expenses: this device has none, then the server says there really are none. Nothing changed, so Firestore only tells
 * when asked for changes in `metadata` too. All other news of that kind is left out, or every save would redraw the trip more often.
 */
export function watchEntries(code, onData, onError) {
  let guess = null; // the last answer was only from this device
  return onSnapshot(
    query(entriesRef(code), orderBy('createdAt', 'desc')),
    { includeMetadataChanges: true },
    (snap) => {
      const { fromCache } = snap.metadata;
      const news = guess === null || snap.docChanges().length > 0 || (snap.empty && guess && !fromCache);
      guess = fromCache;
      if (news) onData(snap.docs.map((d) => ({ id: d.id, ...d.data({ serverTimestamps: 'estimate' }) })), snap.metadata);
    },
    onError,
  );
}

/**
 * Is there a trip with this code? One on this device counts at once, also offline. Listens rather than asks once: after a
 * failure Firestore answers "offline" straight away for a while, even with the connection back, but a listener gets through.
 */
export function findTrip(code, ms = 12000) {
  return new Promise((resolve, reject) => {
    let stop = null;
    let timer = 0;
    const end = (settle, value) => { clearTimeout(timer); settle(value); queueMicrotask(() => stop?.()); };
    const offline = () => end(reject, new Error('unavailable'));
    timer = setTimeout(offline, ms);
    stop = watchTrip(code, (trip, { fromCache }) => {
      if (trip) end(resolve, true);
      else if (!fromCache) end(resolve, false);
      else if (!navigator.onLine) offline();
    }, (err) => end(reject, err));
  });
}

let prepared = null;
/** What prepareTrip found: { code, trip, entries }, or null. */
export const preparedTrip = (code) => (prepared?.code === code ? prepared : null);
export const forgetPrepared = () => { prepared = null; };
let reading = null; // { code, at, found }

/**
 * Read what this phone already has of a trip, without asking the server, so its page can open complete.
 * Nothing if it isn't here, or not within `ms`. `fresh`: just made on this phone.
 * Called as soon as a finger lands on a trip, and again for the tap itself, which then shares that read.
 */
export const prepareTrip = (code, options) => tripOnDevice(code, options).then((found) => { prepared = found; });

/**
 * Load a trip while the plane takes off (takeoff.js), so its page opens complete. The page listens to the same things, so nothing is
 * read twice as long as this goes on until it's there: call `ready()` right before opening it, and `stop()` a moment after.
 */
export function loadAhead(code) {
  const got = {};
  const stops = [
    watchTrip(code, (trip) => { got.trip = trip; }, () => {}),
    watchEntries(code, (list, { fromCache }) => { if (list.length || !fromCache) got.entries = list; }, () => {}),
  ];
  return { ready: () => { if (got.trip && got.entries) prepared = { code, ...got }; }, stop: () => stops.forEach((fn) => fn()) };
}

/** The reading itself: { code, trip, entries }, or null. */
export function tripOnDevice(code, { view = false, fresh = false, ms = 250 } = {}) {
  if (reading?.code === code && !fresh && Date.now() - reading.at < 1000) return reading.found;
  const read = async () => {
    if (view) {
      const snap = await getDocFromCache(viewRef(code));
      const found = snap.exists() ? unpackView(snap.data()) : null;
      return found?.trip ? { code, trip: found.trip, entries: found.entries } : null;
    }
    const [snap, list] = await Promise.all([
      getDocFromCache(tripRef(code)),
      getDocsFromCache(query(entriesRef(code), orderBy('createdAt', 'desc'))),
    ]);
    // No expenses here isn't proof there are none
    if (!snap.exists() || (list.empty && !fresh)) return null;
    return { code, trip: { code, ...snap.data() }, entries: list.docs.map((d) => ({ id: d.id, ...d.data({ serverTimestamps: 'estimate' }) })) };
  };
  const found = Promise.race([read().catch(() => null), new Promise((r) => { setTimeout(r, ms, null); })]);
  reading = { code, at: Date.now(), found };
  return found;
}

export async function updateTrip(code, fields) {
  await ensureUser();
  return updateDoc(tripRef(code), fields);
}

/** Set the trip's budget (minor units); null removes it. */
export const setBudget = (code, amount) => updateTrip(code, { budget: amount || deleteField() });

/**
 * Add someone. The people list is append-only (the rules enforce it), so this appends in a
 * transaction. If a *removed* person has the same name, they're brought back instead, keeping
 * their id and history.
 */
export async function addPerson(code, rawName) {
  await ensureUser();
  const name = rawName.trim();
  return runTransaction(db, async (tx) => {
    const ref = tripRef(code);
    const snap = await tx.get(ref);
    if (!snap.exists()) throw new Error('Trip not found');
    const all = tripPeople(snap.data());
    const same = all.filter((p) => p.name.toLowerCase() === name.toLowerCase());
    if (same.some((p) => !p.removed)) throw new Error(`${name} is already in this trip`);
    if (same.length) {
      tx.update(ref, { [`personMeta.${same[0].id}.removed`]: deleteField() });
      return same[0].id;
    }
    const id = newId();
    tx.update(ref, { people: [...(snap.data().people || []), { id, name }] });
    return id;
  });
}

/** Renames are stored in personMeta; the original name in the people list never changes. */
export async function renamePerson(code, id, name) {
  await ensureUser();
  return updateDoc(tripRef(code), { [`personMeta.${id}.name`]: name.trim() });
}

/** Soft removal: hidden from the trip, but restorable (restorePerson) with their id intact. */
export async function removePerson(code, id) {
  await ensureUser();
  return updateDoc(tripRef(code), { [`personMeta.${id}.removed`]: true });
}

export async function restorePerson(code, id) {
  await ensureUser();
  return updateDoc(tripRef(code), { [`personMeta.${id}.removed`]: deleteField() });
}

/**
 * Give these people one shared balance (shared.js). `before` = who shared it until now; whoever is
 * no longer in `ids` gets their own balance back. An empty `ids` separates everyone.
 */
export async function setGroup(code, ids, before = []) {
  await ensureUser();
  const group = newId();
  const fields = {};
  for (const id of before) fields[`personMeta.${id}.group`] = deleteField();
  for (const id of ids) fields[`personMeta.${id}.group`] = group;
  return updateDoc(tripRef(code), fields);
}

/** A fresh entry id, made on the phone so an entry can be undone before the server has replied. */
export const newEntryId = (code) => doc(entriesRef(code)).id;

/**
 * Like every write here, the promise settles only once the SERVER has the data (never, while
 * offline), though the screen updates at once. So don't await it in the UI: use .catch().
 */
export async function addEntry(code, entry, id = newEntryId(code)) {
  await ensureUser(); // instant for a device that has signed in before, even offline
  return setDoc(doc(entriesRef(code), id), stamped(entry));
}

/**
 * A new trip with everything in it at once (splitwise.js), oldest entry first. Returns its code once the server
 * has it all. If the connection drops after the trip is made, the rest is already queued on this phone and
 * follows by itself, so it doesn't wait longer than 20 seconds.
 */
export async function importTrip(trip, entries) {
  const code = await createTrip(trip);
  // Ids in order, since everything saved together has the same time: keeps a day's expenses in sequence
  const docs = entries.map((e, i) => [`i${String(i).padStart(4, '0')}${newId()}`, stamped({ ...e, createdBy: null })]);
  const saves = [];
  for (let i = 0; i < docs.length; i += 100) {
    const batch = writeBatch(db);
    const some = docs.slice(i, i + 100);
    for (const [id, data] of some) batch.set(doc(entriesRef(code), id), data);
    // All or nothing: if the server turns a batch down (a limit, say), try its entries one by one
    saves.push(batch.commit().catch(() => Promise.all(some.map(([id, data]) => setDoc(doc(entriesRef(code), id), data)))));
  }
  await Promise.race([Promise.all(saves), new Promise((resolve) => { setTimeout(resolve, 20000); })]);
  return code;
}

const stamped = (entry) => ({
  ...entry,
  createdAt: serverTimestamp(),
  updatedAt: serverTimestamp(),
  updatedBy: entry.createdBy ?? null,
  createdUid: currentUid(),
  updatedUid: currentUid(),
});

/**
 * Common pot (pot.js): `amount` from each person in `from`, one payment each, all or nothing. `holder`
 * starts the pot. Returns the new ids at once, so it can be undone; problems go to `onError`.
 */
export function addToPot(code, { from, amount, holder, me }, onError) {
  const ids = from.map(() => newEntryId(code));
  const date = new Date().toLocaleDateString('en-CA');
  ensureUser().then(() => {
    const batch = writeBatch(db);
    if (holder) batch.update(tripRef(code), { pot: { holder } });
    from.forEach((id, i) => batch.set(doc(entriesRef(code), ids[i]), stamped({ type: 'payment', from: id, to: POT_ID, amount, date, note: '', createdBy: me || null })));
    return batch.commit();
  }).catch(onError);
  return ids;
}
/** A repeating expense's schedule (repeat.js); null stops it. */
export const setRepeat = (code, root, schedule) => updateTrip(code, { [`repeats.${root}`]: schedule || deleteField() });

/**
 * Add repeating expenses that are due (from dueRepeats). Each goes through a transaction, so it needs the server
 * and does nothing if another phone was first or the repeating was stopped. Returns the titles it added.
 */
export async function addRepeats(code, due) {
  await ensureUser();
  const added = [];
  for (const { root, id, date, copy } of due) {
    const ref = doc(entriesRef(code), id);
    const title = await runTransaction(db, async (tx) => {
      const [trip, there, from] = await Promise.all([tx.get(tripRef(code)), tx.get(ref), tx.get(doc(entriesRef(code), copy))]);
      if (there.exists() || !trip.data()?.repeats?.[root] || !from.exists() || from.data().deletedAt) return null;
      tx.set(ref, stamped({ type: 'expense', ...content(from.data()), date, createdBy: null }));
      return from.data().title;
    });
    if (title) added.push(title);
  }
  return added;
}
export const setPotHolder = (code, holder) => updateTrip(code, { pot: { holder } });
export const removePot = (code) => updateTrip(code, { pot: deleteField() });

/**
 * Edit an entry. `prev` = the entry as this phone shows it, `by` = person id of whoever edits (or null).
 * Only the editable fields are sent (mergeFields), each replaced whole, so switching split modes
 * leaves no stale parts behind. createdAt/createdBy/createdUid are never sent: the server keeps
 * its own values, which the rules require. (Sending them back from the snapshot broke edits made
 * right after adding, or offline, while createdAt was still a local estimate.)
 * The same batch records the change in the entry's history, so neither is ever saved without the other.
 */
export async function updateEntry(code, prev, next, by) {
  await ensureUser();
  const ref = doc(entriesRef(code), prev.id);
  const fields = content({ ...next, type: prev.type });
  const stamp = { updatedAt: serverTimestamp(), updatedBy: by ?? null, updatedUid: currentUid() };
  const data = { type: prev.type, ...fields, ...stamp };
  return writeBatch(db)
    .set(ref, data, { mergeFields: Object.keys(data) })
    .set(doc(collection(ref, 'history')), {
      before: content(prev), after: fields, at: serverTimestamp(), by: by ?? null, uid: currentUid(),
    })
    .commit();
}

/**
 * Drag an entry to another place (order.js). `orders` = { id: number, or null to go back to when it was added }.
 * Another date is a normal edit, so it's in the entry's history; only the order isn't.
 */
export async function moveEntry(code, prev, { date, orders }, by) {
  await ensureUser();
  const batch = writeBatch(db);
  const order = (id) => ({ order: orders[id] ?? deleteField() });
  const rest = Object.keys(orders).filter((id) => date === prev.date || id !== prev.id);
  if (date !== prev.date) {
    const ref = doc(entriesRef(code), prev.id);
    const after = { ...content(prev), date };
    const data = {
      type: prev.type, ...after, ...(prev.id in orders && order(prev.id)),
      updatedAt: serverTimestamp(), updatedBy: by ?? null, updatedUid: currentUid(),
    };
    batch.set(ref, data, { mergeFields: Object.keys(data) });
    batch.set(doc(collection(ref, 'history')), { before: content(prev), after, at: serverTimestamp(), by: by ?? null, uid: currentUid() });
  }
  for (const id of rest) batch.update(doc(entriesRef(code), id), order(id));
  return batch.commit();
}

/** An entry's edits, newest first: [{ id, before, after, at, by }] */
export function watchHistory(code, id, onData, onError) {
  return onSnapshot(
    query(collection(entriesRef(code), id, 'history'), orderBy('at', 'desc'), limit(50)),
    (snap) => {
      // Nothing in this phone's cache isn't proof there's nothing: wait for the server
      if (snap.empty && snap.metadata.fromCache && navigator.onLine) return;
      onData(snap.docs.map((d) => ({ id: d.id, ...d.data({ serverTimestamps: 'estimate' }) })));
    },
    onError,
  );
}

/** Soft delete: the rules forbid real deletes, so anything removed can be restored. */
export async function deleteEntry(code, id, by) {
  await ensureUser();
  return updateDoc(doc(entriesRef(code), id), {
    deletedAt: serverTimestamp(),
    deletedBy: by ?? null,
    updatedAt: serverTimestamp(),
    updatedBy: by ?? null,
    updatedUid: currentUid(),
  });
}

export async function restoreEntry(code, id, by) {
  await ensureUser();
  return updateDoc(doc(entriesRef(code), id), {
    deletedAt: deleteField(),
    deletedBy: deleteField(),
    updatedAt: serverTimestamp(),
    updatedBy: by ?? null,
    updatedUid: currentUid(),
  });
}

/* ---- View-only links (see "View-only links" in CLAUDE.md) ---- */

const viewRef = (viewId) => doc(db, 'views', viewId);
const keyRef = (viewId) => doc(db, 'views', viewId, 'keys', currentUid());
const viewDoc = (data) => ({ data, v: VIEW_VERSION, updatedAt: serverTimestamp() });

/** Make a view-only link, with its copy of the trip, in one go. `viewId` comes from newViewId(). */
export async function createViewLink(code, viewId, trip, entries) {
  await ensureUser();
  return writeBatch(db)
    .update(tripRef(code), { viewId })
    .set(keyRef(viewId), { code })
    .set(viewRef(viewId), viewDoc(packView(trip, entries)))
    .commit();
}

/** Turn the link off for good: the copy is deleted. A new link gets a new id. */
export async function removeViewLink(code, viewId) {
  await ensureUser();
  // First on its own: the rules only accept a key while the trip still has this link
  const key = setDoc(keyRef(viewId), { code });
  const off = writeBatch(db).delete(viewRef(viewId)).update(tripRef(code), { viewId: deleteField() }).commit();
  return Promise.all([key, off]);
}

/** What someone with a view-only link sees. onData(trip | null, entries, { fromCache }) */
export function watchView(viewId, onData, onError) {
  return listen(viewRef(viewId), (snap) => {
    const view = snap.exists() ? unpackView(snap.data()) : null;
    onData(view?.trip ?? null, view?.entries ?? [], { fromCache: snap.metadata.fromCache });
  }, onError);
}

/**
 * Keep the view-only copy up to date while a trip is open. There's no server to do it, so every
 * phone with the trip open checks the copy against what the SERVER has (never unsynced changes)
 * and rewrites it when it differs. Whoever made the change goes first; the others wait a few
 * seconds and usually find it already done. If a phone closes too early, the next one to open
 * the trip catches up.
 */
export function keepViewFresh(code, viewId) {
  let trip, entries, view;
  let timer;
  let refused; // don't keep retrying something the server turned down
  const synced = (snap) => !snap.metadata.fromCache && !snap.metadata.hasPendingWrites;

  const pending = () => {
    if (!trip || !entries || view === undefined) return null;
    if (trip.viewId !== viewId || view?.v > VIEW_VERSION) return null;
    const data = packView(trip, entries);
    return data === view?.data || data === refused ? null : data;
  };
  const check = () => {
    clearTimeout(timer);
    if (!pending()) return;
    const newest = entries.reduce((a, e) => ((e.updatedAt?.toMillis?.() || 0) > (a?.updatedAt?.toMillis?.() || 0) ? e : a), null);
    const mine = newest?.updatedUid === currentUid();
    timer = setTimeout(publish, !view || mine ? 150 : 2500 + Math.random() * 2500);
  };
  const publish = async () => {
    const data = pending();
    if (!data) return;
    try {
      await ensureUser();
      await writeBatch(db).set(keyRef(viewId), { code }).set(viewRef(viewId), viewDoc(data)).commit();
    } catch {
      refused = data;
    }
  };

  const opts = { includeMetadataChanges: true };
  const ignore = () => {};
  const stops = [
    onSnapshot(tripRef(code), opts, (s) => { trip = synced(s) ? s.data() : null; check(); }, ignore),
    onSnapshot(query(entriesRef(code), orderBy('createdAt', 'desc')), opts, (s) => {
      entries = synced(s) ? s.docs.map((d) => ({ id: d.id, ...d.data() })) : null;
      check();
    }, ignore),
    onSnapshot(viewRef(viewId), opts, (s) => { view = synced(s) ? s.data() ?? null : undefined; check(); }, ignore),
  ];
  return () => { clearTimeout(timer); stops.forEach((stop) => stop()); };
}
