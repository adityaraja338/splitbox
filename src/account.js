// Optional Google login: saves this device's list of trips, and who you are in each, to an account. Trips themselves
// don't change, and nothing about the account goes into them. See "Google login" in CLAUDE.md.
import { useSyncExternalStore } from 'react';
import { OAuthProvider, deleteUser, linkWithCredential, onAuthStateChanged, reauthenticateWithCredential, signInWithCredential, signOut } from 'firebase/auth';
import { clearIndexedDbPersistence, collection, deleteDoc, doc, getDocsFromServer, onSnapshot, setDoc, terminate, waitForPendingWrites, writeBatch } from 'firebase/firestore';
import { GOOGLE_CLIENT_ID, auth, db, ensureUser } from './firebase.js';
import { backFromGoogle, goToGoogle, isFresh } from './google.js';
import { mergeTrips } from './account-merge.js';
import { addPastUid, clearTrips, getMe, getRecent, getSynced, onTrips, setFromAccount, setSynced } from './storage.js';

/* ---- What the screen shows: { on, busy, user: { name, email } | null, saved: trips in the account, message } ---- */

// The name is kept with the last sync, so the page doesn't start with "Sign in" for a moment
let state = { on: Boolean(GOOGLE_CLIENT_ID), busy: false, user: getSynced()?.user || null, saved: null, message: null };
const watchers = new Set();
const set = (more) => { state = { ...state, ...more }; for (const fn of watchers) fn(); };
export const useAccount = () => useSyncExternalStore((fn) => { watchers.add(fn); return () => watchers.delete(fn); }, () => state);

let hide;
const say = (message) => {
  clearTimeout(hide);
  set({ message: { message, id: Date.now() } });
  hide = setTimeout(() => set({ message: null }), 4500);
};
export const hush = () => { if (state.message) set({ message: null }); };

const google = () => auth.currentUser?.providerData.find((p) => p.providerId === 'google.com');
const showUser = () => {
  const g = google();
  set({ user: g ? { name: g.displayName || g.email || 'You', email: g.email || '' } : null });
};

/* ---- Keeping the list in step ---- */

const keepBase = (uid, base) => setSynced({ uid, base, user: state.user });

const saved = (uid) => collection(db, 'users', uid, 'trips');
let sync = null; // { uid, stop, remote: { code: data } | null, synced, told }
const refused = new Set(); // what the server turned down: don't try again and again

function startSync(uid) {
  if (sync?.uid === uid || deleting) return;
  stopSync();
  const mine = { uid, remote: null, synced: false };
  sync = mine;
  const last = getSynced();
  keepBase(uid, last?.uid === uid ? last.base : {});
  mine.stop = onSnapshot(saved(uid), { includeMetadataChanges: true }, async (snap) => {
    const remote = Object.fromEntries(snap.docs.map((d) => [d.id, d.data()]));
    mine.latest = { remote, synced: !snap.metadata.fromCache || mine.synced };
    if (mine.checking) return;
    // Trips are gone from the account: taken off the list on another device, or the whole account was deleted
    // there. Then they stay on this device
    if (mine.latest.synced && Object.keys(getSynced()?.base || {}).some((code) => !(code in remote))) {
      mine.checking = true;
      await new Promise((r) => { setTimeout(r, 2500); });
      const there = sync === mine && await stillExists();
      mine.checking = false;
      if (!there) return;
    }
    if (sync !== mine) return;
    Object.assign(mine, mine.latest);
    step();
  }, () => {}); // refused or signed out: the list on this device just stays as it is
}
function stopSync() {
  sync?.stop?.();
  sync = null;
}

/** Put both lists together, show the result and save what the account doesn't have yet. */
function step() {
  if (!sync?.remote) return;
  const local = getRecent();
  const me = Object.fromEntries(local.map((t) => [t.code, getMe(t.code)]));
  const out = mergeTrips({ local, me, remote: sync.remote, base: getSynced()?.base || {}, synced: sync.synced });
  if (sync.synced) keepBase(sync.uid, out.base);
  const same = JSON.stringify(local) === JSON.stringify(out.list) && Object.entries(out.me).every(([c, id]) => (id || null) === (me[c] || null));
  if (!same) setFromAccount(out.list, out.me);
  const { uid } = sync;
  for (const [code, data] of Object.entries(out.save)) {
    const key = code + JSON.stringify(data);
    if (refused.has(key)) continue;
    sync.remote = { ...sync.remote, [code]: data };
    setDoc(doc(saved(uid), code), data).catch(() => refused.add(key));
  }
  const count = Object.keys(sync.remote).length;
  if (state.saved !== count) set({ saved: count });
  if (sync.synced) firstSync?.(count);
}
let firstSync = null;

onTrips(({ byUser, removed }) => {
  if (!byUser || !sync?.remote) return;
  const { uid, remote } = sync;
  const gone = removed.filter((code) => code in remote);
  if (gone.length) {
    const base = { ...getSynced()?.base };
    const rest = { ...remote };
    for (const code of gone) { delete base[code]; delete rest[code]; deleteDoc(doc(saved(uid), code)).catch(() => {}); }
    sync.remote = rest;
    keepBase(uid, base);
  }
  step();
});

async function stillExists() {
  try {
    await auth.currentUser.reload();
    return true;
  } catch (e) {
    if (!/user-not-found|user-token-expired|user-disabled/.test(e.code)) return false;
    stopSync();
    setSynced(null);
    await signOut(auth).catch(() => {});
    ensureUser().catch(() => {});
    return false;
  }
}

/* ---- Signing in, out, and deleting the account ---- */

export const signIn = () => { set({ busy: true }); return goToGoogle('in'); };
/** Google asks again who you are first; the rest happens in finish(). */
export const deleteAccount = () => { set({ busy: true }); return goToGoogle('delete', state.user?.email); };

/** Unsent changes belong to the id they were made with, so they have to go out before it changes. */
async function sendAll() {
  let timer;
  const late = new Promise((_, no) => { timer = setTimeout(() => no(Object.assign(new Error('unsent'), { code: 'unsent' })), 10000); });
  await Promise.race([waitForPendingWrites(db), late]).finally(() => clearTimeout(timer));
}

/** `clear`: also take the trips off this device. */
export async function leave(clear) {
  const uid = auth.currentUser?.uid;
  set({ busy: true });
  try {
    await sendAll();
  } catch {
    set({ busy: false });
    say("Can't sign out yet: some changes haven't been sent. Try again when you're online.");
    return false;
  }
  stopSync();
  setSynced(null);
  if (!clear) {
    addPastUid(uid);
    await signOut(auth);
    ensureUser().catch(() => {});
    set({ busy: false, saved: null });
    say('Signed out');
    return true;
  }
  await signOut(auth);
  clearTrips();
  // The trips' contents are also in the browser's database. Another open tab can hold on to it: then it stays, unlisted
  await terminate(db).then(() => clearIndexedDbPersistence(db)).catch(() => {});
  location.replace('/');
  return true;
}

const WHY = {
  cancelled: 'Not signed in',
  lost: "Couldn't finish signing in. Please try again.",
  unsent: "Couldn't sign in yet: some changes haven't been sent. Try again when you're online.",
  'auth/network-request-failed': "Can't reach Google. Check your internet connection and try again.",
  'auth/user-mismatch': "That's another Google account, so nothing was deleted",
  'auth/user-disabled': "Can't sign in: this account is blocked",
};

async function finish(back) {
  if (back.error) return say(WHY[back.error] || WHY.lost);
  set({ busy: true });
  try {
    if (!(await isFresh(back))) throw Object.assign(new Error('lost'), { code: 'lost' });
    const credential = new OAuthProvider('google.com').credential({ idToken: back.token, rawNonce: back.nonce });
    await auth.authStateReady();
    const user = auth.currentUser;
    if (back.task === 'delete') {
      if (!google()) throw Object.assign(new Error('lost'), { code: 'lost' });
      await reauthenticateWithCredential(user, credential);
      await remove();
      say('Your account is deleted. The trips on this device are still here.');
    } else {
      if (user?.isAnonymous) {
        try {
          await linkWithCredential(user, credential); // the first time: this device's own id becomes the account's
        } catch (e) {
          if (e.code !== 'auth/credential-already-in-use') throw e;
          await sendAll();
          addPastUid(user.uid);
          await signInWithCredential(auth, credential);
        }
      } else await signInWithCredential(auth, credential);
      const count = await new Promise((done) => {
        firstSync = done;
        setTimeout(done, 8000);
        showUser();
        startSync(auth.currentUser.uid);
      });
      firstSync = null;
      say(count ? `Signed in. ${count === 1 ? 'Your trip is' : `Your ${count} trips are`} saved to your account.` : 'Signed in. Your trips will be saved to your account.');
    }
  } catch (e) {
    say(WHY[e.code] || WHY.lost);
  } finally {
    deleting = false;
    showUser();
    if (google()) startSync(auth.currentUser.uid); // deleting didn't work out
    set({ busy: false });
  }
  return undefined;
}

let deleting = false;
async function remove() {
  const user = auth.currentUser;
  deleting = true; // no more syncing: it would save the trips again, or empty this device's list
  stopSync();
  const codes = (await getDocsFromServer(saved(user.uid))).docs.map((d) => d.id);
  setSynced(null);
  for (let i = 0; i < codes.length; i += 400) {
    const batch = writeBatch(db);
    for (const code of codes.slice(i, i + 400)) batch.delete(doc(saved(user.uid), code));
    await batch.commit();
  }
  addPastUid(user.uid);
  await deleteUser(user);
  deleting = false;
  set({ saved: null });
  ensureUser().catch(() => {});
}

if (state.on) {
  const back = backFromGoogle();
  onAuthStateChanged(auth, () => {
    showUser();
    if (google()) startSync(auth.currentUser.uid);
    else { stopSync(); setSynced(null); }
  });
  if (back) finish(back);
}
