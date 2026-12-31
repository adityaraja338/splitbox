import { useCallback, useEffect, useMemo, useState } from 'react';
import { ensureUser, currentUid } from './firebase.js';
import { getPastUids, getSeen, setSeen } from './storage.js';

const ms = (e) => e.updatedAt?.toMillis?.() || 0;
const AWAY = 5 * 60 * 1000; // leaving the app this long starts a new visit

/** Pure part, unit-tested: entries another device added or changed after `since`. `mine` = the ids this device has had. */
export function changedSince(entries, mine, since) {
  return entries.filter((e) => !mine.includes(e.updatedUid) && ms(e) > since);
}
export const latestFromOthers = (entries, mine) =>
  entries.reduce((max, e) => (!mine.includes(e.updatedUid) ? Math.max(max, ms(e)) : max), 0);

/**
 * Which expenses and payments are new since this device last looked. Kept only in localStorage
 * (seen:CODE), as the time of the newest change by someone else that was on screen. That's the
 * server's time, so a wrong phone clock doesn't matter; our own changes are left out.
 *
 * Dots compare with where this VISIT started, so they stay while you read and are gone next time.
 *   loaded   entries are real data, not "nothing arrived yet"
 *   viewing  the Expenses tab is showing
 * Returns { marks: Map(id → 'New' | 'Edited'), unseen: something arrived while on another tab, open }
 */
export function useNew({ code, entries, loaded, viewing }) {
  const [uid, setUid] = useState(currentUid);
  const mine = useMemo(() => [uid, ...getPastUids()], [uid]); // signing in or out changes the id
  const [since, setSince] = useState(() => getSeen(code)); // null = first time on this device
  const [seen, setSeenNow] = useState(since);
  const [visible, setVisible] = useState(() => document.visibilityState === 'visible');
  const [opened, setOpened] = useState({}); // id → the version that was opened, to clear its dot

  useEffect(() => {
    let live = true;
    ensureUser().then(() => live && setUid(currentUid())).catch(() => {}); // offline and never signed in
    return () => { live = false; };
  }, []);

  useEffect(() => {
    let left = 0;
    const on = () => {
      const now = document.visibilityState === 'visible';
      if (!now) left = Date.now();
      else if (left && Date.now() - left > AWAY) setSince(getSeen(code));
      setVisible(now);
    };
    document.addEventListener('visibilitychange', on);
    return () => document.removeEventListener('visibilitychange', on);
  }, [code]);

  useEffect(() => {
    if (!uid || !loaded) return;
    const latest = latestFromOthers(entries, mine);
    if (since === null) setSince(latest); // first visit: nothing is "new", everything is
    else if (!viewing || !visible) return;
    const next = Math.max(latest, since ?? 0, getSeen(code) ?? 0);
    setSeen(code, next);
    setSeenNow(next);
  }, [code, uid, mine, loaded, viewing, visible, entries, since]);

  const marks = useMemo(() => {
    if (!uid || since === null) return new Map();
    return new Map(
      changedSince(entries, mine, since)
        .filter((e) => opened[e.id] !== ms(e))
        .map((e) => [e.id, (e.createdAt?.toMillis?.() || 0) > since ? 'New' : 'Edited']),
    );
  }, [entries, uid, mine, since, opened]);

  const unseen = Boolean(uid) && seen !== null && !viewing && changedSince(entries, mine, seen).length > 0;
  const open = useCallback((e) => setOpened((o) => ({ ...o, [e.id]: ms(e) })), []);
  return { marks, unseen, open };
}
