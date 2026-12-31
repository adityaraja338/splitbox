// Going to Google's sign-in page and back, as a normal page visit. No pop-up (blocked in some installed apps), no
// outside script and no hidden frame (the CSP allows neither). Google sends back a signed note of who you are (an ID
// token) in the part of the address after #, which is never sent to a server, and account.js gives it to Firebase.
import { GOOGLE_CLIENT_ID } from './firebase.js';

export const RETURN_PATH = '/signed-in';
const KEY = 'signingIn';
const LIMIT = 15 * 60 * 1000;

const random = () => [...crypto.getRandomValues(new Uint8Array(24))].map((b) => b.toString(16).padStart(2, '0')).join('');
const sha256 = async (s) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))]
  .map((b) => b.toString(16).padStart(2, '0')).join('');

/** Leaves the page. `task`: what to do after coming back ('in' | 'delete'), `email`: the account to suggest. */
export async function goToGoogle(task, email) {
  const state = random();
  const nonce = random();
  // Not sessionStorage: an installed app on an iPhone can come back in a new session
  localStorage.setItem(KEY, JSON.stringify({ state, nonce, task, at: Date.now() }));
  const q = new URLSearchParams({
    client_id: GOOGLE_CLIENT_ID,
    redirect_uri: location.origin + RETURN_PATH,
    response_type: 'id_token',
    scope: 'openid email profile',
    state,
    nonce: await sha256(nonce),
    ...(email ? { login_hint: email } : { prompt: 'select_account' }),
  });
  location.assign(`https://accounts.google.com/o/oauth2/v2/auth?${q}`);
}

/**
 * Coming back from Google: { token, nonce, task }, { error: 'cancelled' | 'lost' | other }, or null for any other visit.
 * Must run before the first render: it takes the token out of the address bar and shows the home page there.
 */
export function backFromGoogle() {
  if (location.pathname !== RETURN_PATH) return null;
  const got = new URLSearchParams(location.hash.slice(1) || location.search);
  history.replaceState(null, '', '/');
  let asked = null;
  try {
    asked = JSON.parse(localStorage.getItem(KEY));
    localStorage.removeItem(KEY);
  } catch { /* storage is off: handled as lost */ }
  if (got.get('error')) return { error: got.get('error') === 'access_denied' ? 'cancelled' : got.get('error') };
  // Only accept what this device asked for, and recently: anyone can make a link with a token in it
  if (!asked || !got.get('id_token') || got.get('state') !== asked.state || Date.now() - asked.at > LIMIT) return { error: 'lost' };
  return { token: got.get('id_token'), nonce: asked.nonce, task: asked.task };
}

/** The token was made for this very visit. (Firebase checks the signature and that it's for our app.) */
export async function isFresh({ token, nonce }) {
  try {
    const body = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))));
    return body.nonce === await sha256(nonce);
  } catch {
    return false;
  }
}

/** Google refuses to sign people in inside other apps' own browsers (WhatsApp, Instagram, …). Unit-tested. */
export function inOtherApp(ua, standalone = false) {
  if (/\bwv\)|FBAN|FBAV|FB_IAB|Instagram|WhatsApp|Line\/|Twitter|LinkedInApp|Snapchat|MicroMessenger|GSA\//.test(ua)) return true;
  return /iPhone|iPad|iPod/.test(ua) && !/Safari\//.test(ua) && !standalone;
}
