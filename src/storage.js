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
/** `view` = opened with a view-only link (then `code` is the link's id). `budget` = has one, for the loading screen. */
export function rememberTrip(code, name, view = false, budget = false) {
  const list = getRecent().filter((t) => t.code !== code);
  list.unshift({ code, name, at: Date.now(), ...(view && { view }), ...(budget && { budget }) });
  safe(() => localStorage.setItem('recentTrips', JSON.stringify(list.slice(0, 20))));
}
export function forgetTrip(code) {
  safe(() => localStorage.setItem('recentTrips', JSON.stringify(getRecent().filter((t) => t.code !== code))));
}
