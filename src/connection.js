import { disableNetwork, enableNetwork } from 'firebase/firestore';
import { db } from './firebase.js';

/**
 * All windows of Splitbox on a device (the installed app, browser tabs) share one connection, held by one of them.
 * If that window's connection is stuck, the others get no answer either, however good their own would be. So a window that
 * hears nothing asks the others to let go, and then starts its own again (also for a connection that died in its sleep).
 */
const ASK = 2000;
const RESTART = 6500; // late: on a connection that's only slow it costs time
const LENT = 6000; // long enough for the window that asked
const windows = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('splitbox-connection');

let waiting = 0; // questions without an answer yet
let asked = 0; // when this window last asked the others
let lent = false; // another window has it for now
const pause = () => disableNetwork(db).catch(() => {});
const resume = () => enableNetwork(db).catch(() => {});
const restart = () => { if (!lent && waiting && navigator.onLine) { pause(); resume(); } }; // takes the connection if it's free

if (windows) {
  windows.onmessage = async ({ data }) => {
    if (data === 'free') return restart();
    // Two windows that ask at the same moment mustn't both let go
    if (lent || (document.visibilityState === 'visible' && Date.now() - asked < 1000)) return undefined;
    lent = true;
    setTimeout(() => { lent = false; resume(); }, LENT);
    await pause();
    setTimeout(() => windows.postMessage('free'), 200); // once it's noted that this one is off
    return undefined;
  };
}

/** Call when asking the server something; call what it returns once it has answered, or nobody waits for it any more. */
export function expectAnswer() {
  waiting++;
  const timers = [
    setTimeout(() => { if (!lent) { asked = Date.now(); windows?.postMessage('let go'); } }, ASK),
    setTimeout(restart, RESTART),
  ];
  let done = false;
  return () => {
    if (done) return;
    done = true;
    waiting--;
    timers.forEach(clearTimeout);
  };
}
