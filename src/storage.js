// Per-device preferences (no accounts): which person you are in each trip, and recently opened trips.
const safe = (fn, fallback) => {
  try { return fn(); } catch { return fallback; }
};

export function getMe(code) {
  return safe(() => localStorage.getItem(`me:${code}`), null);
}
export function setMe(code, personId) {
  safe(() => (personId ? localStorage.setItem(`me:${code}`, personId) : localStorage.removeItem(`me:${code}`)));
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
  setRecent(list.slice(0, 20));
}
export function setRecent(list) {
  safe(() => localStorage.setItem('recentTrips', JSON.stringify(list)));
}
export function forgetTrip(code) {
  setRecent(getRecent().filter((t) => t.code !== code));
}

/** The home page's opening (one bill tears into two) plays once per device. */
export const getMet = () => safe(() => localStorage.getItem('met') === '1', true);
export const setMet = () => safe(() => localStorage.setItem('met', '1'));
