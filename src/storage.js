// Per-device preferences: which person you are in each trip, and recently opened trips. With Google login
// (account.js) the list and who you are also go to the account; this device's copy is always the one shown.
const safe = (fn, fallback) => {
  try { return fn(); } catch { return fallback; }
};

const MAX_TRIPS = 100;
const listeners = new Set();
/** fn({ byUser, removed }) after the list of trips or who you are changed. Not by the account itself: byUser is false then. */
export function onTrips(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
const tell = (byUser, removed = []) => { for (const fn of [...listeners]) fn({ byUser, removed }); };

export function getMe(code) {
  return safe(() => localStorage.getItem(`me:${code}`), null);
}
export function setMe(code, personId) {
  safe(() => (personId ? localStorage.setItem(`me:${code}`, personId) : localStorage.removeItem(`me:${code}`)));
  tell(true);
}

/** Server time (ms) of the newest change by others this device has shown; null = never looked. */
export function getSeen(code) {
  return safe(() => {
    const v = localStorage.getItem(`seen:${code}`);
    return v === null ? null : Number(v) || 0;
  }, null);
}
export function setSeen(code, ms) {
  safe(() => localStorage.setItem(`seen:${code}`, String(ms)));
}

/** What a trip cost in all when this device last saw it: { total (minor units), currency }, or null. For the list of trips on a computer. */
export const getSum = (code) => safe(() => JSON.parse(localStorage.getItem(`sum:${code}`)), null);
export const setSum = (code, { total, currency }) => safe(() => localStorage.setItem(`sum:${code}`, JSON.stringify({ total, currency })));

/** Has dragged an expense on this device, so the hint about it can go. */
export const getSorted = () => safe(() => localStorage.getItem('sorted') === '1', false);
export const setSorted = () => safe(() => localStorage.setItem('sorted', '1'));

export function getRecent() {
  return safe(() => JSON.parse(localStorage.getItem('recentTrips') || '[]'), []);
}
/**
 * `view` = opened with a view-only link (then `code` is the link's id). `budget` = has one, for the
 * loading screen. `people` = the names of who's in it, shown on the home page.
 */
export function rememberTrip(code, name, { view = false, budget = false, people = [] } = {}) {
  const list = getRecent().filter((t) => t.code !== code);
  list.unshift({ code, name, at: Date.now(), people, ...(view && { view }), ...(budget && { budget }) });
  store(list);
  tell(true);
}
const store = (list) => safe(() => localStorage.setItem('recentTrips', JSON.stringify(list.slice(0, MAX_TRIPS))));
/** The person changed the list: took a trip off it, or put it back. */
export function setRecent(list) {
  const removed = getRecent().filter((t) => !list.some((x) => x.code === t.code)).map((t) => t.code);
  store(list);
  tell(true, removed);
}
/** What the account knows: the list, and who you are in each trip ({ code: personId }). */
export function setFromAccount(list, me) {
  store(list);
  for (const [code, id] of Object.entries(me)) if (id) safe(() => localStorage.setItem(`me:${code}`, id));
  tell(false);
}

/** The account this device last synced with: { uid, base }, where base = what was in it (account-merge.js). */
export const getSynced = () => safe(() => JSON.parse(localStorage.getItem('account')), null);
export const setSynced = (v) => safe(() => (v ? localStorage.setItem('account', JSON.stringify(v)) : localStorage.removeItem('account')));

/** Ids this device had before signing in or out: what it wrote with those is still its own (useNew.js). */
export const getPastUids = () => safe(() => JSON.parse(localStorage.getItem('pastUids')) || [], []);
export const addPastUid = (uid) => safe(() => localStorage.setItem('pastUids', JSON.stringify([...new Set([uid, ...getPastUids()])].slice(0, 20))));

/** Signing out and clearing: nothing about any trip stays behind. */
export function clearTrips() {
  safe(() => {
    for (const k of Object.keys(localStorage)) if (/^(me|seen|sum):|^(recentTrips|account|pastUids)$/.test(k)) localStorage.removeItem(k);
  });
  tell(false);
}

/** The home page's opening (one bill tears into two) plays once per device. */
export const getMet = () => safe(() => localStorage.getItem('met') === '1', true);
export const setMet = () => safe(() => localStorage.setItem('met', '1'));
