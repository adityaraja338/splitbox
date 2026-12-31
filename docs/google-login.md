# Optional Google login: plan

**Status (31 Dec 2026): planned, nothing built.** The owner's go-ahead is needed before building.

## Why

The trip list lives only on the phone. Lose the phone or clear the browser, and you're locked out of your trips unless
someone sends the link again. Signing in saves the list to your account.

**It stays optional.** Everything works without it, and nobody needs it to join a trip.

## First version

- **Sign in with Google** from the home page. The trips on this device and who you are in each one are saved to your account;
  on another device, signing in brings them back.
- After that, trips you open, join, start or take off the list are kept in step on your devices.
- **Sign out** also takes the list off the device (it may be borrowed); the trips are safe in the account.
- **Delete my account** removes the login and the saved list. The trips stay, since they belong to the group.
- A short **privacy page** that says what is stored.

**Not in it:** adding people by email, and limiting who can edit. The trip code stays the key: whoever has it can edit,
signed in or not. Those are later steps, only if needed: people by email first as a convenience, then a per-trip "only
people I add can edit".

## How

- **Data:** `users/{uid}/trips/{CODE or viewId}` with who you are, the name, view-only or not, and when it was last opened. A
  trip code gives edit access, so the rules must let **only that account** read the list. Nothing about the account goes
  into a trip (no email, no photo).
- **Keep the device's id.** Every device already has a silent account (`ensureUser`). The first sign-in links Google to it, so
  its uid stays the same. If that Google account is already in use from another device, linking fails
  (`auth/credential-already-in-use`): sign in to the existing account and merge the lists.
- **When the uid does change**, check: the "new" dots (they compare `updatedUid`), `views/{id}/keys/{uid}` (needs writing
  again), and changes still waiting to be sent, which carry the old uid and would be refused. So send those first.
- **Signing in on phones is the risky part.** Firebase's redirect breaks in browsers that block third-party storage. Firebase's
  fix for a `web.app` site is to use that site as `authDomain`, with `https://splitbox.web.app/__/auth/handler` as an allowed
  redirect address. Pop-ups are sometimes blocked on phones, more so in installed apps.
  - The service worker must leave `/__/` alone, and the CSP needs Google's sign-in hosts.
  - Google refuses to sign in inside some apps' built-in browsers (WhatsApp, Instagram): say "open in your browser".
  - Load the sign-in code only when it's needed, so the home page stays as fast as now.
- **Offline:** the phone's own list stays the one shown; the account only adds to it. Never wait for the account.

## Setting up

First for the test site (`splitbox-staging`), later for the live one (`splitter-61a04`):

1. Firebase console → Authentication → Sign-in method → Google → Enable; public name "Splitbox" and a support email.
   Anonymous must stay on.
2. Authentication → Settings → Authorized domains: the site's address.
3. Google Cloud console → Credentials → the web client Firebase made: add `https://<site>/__/auth/handler` as a redirect
   address.

The client **secret** is never needed in the app; don't copy it anywhere.

## Checks before going live

Rules tests (nobody else can read a list), two devices with one account, sign out and back in, offline, and by hand on a real
Android phone and iPhone: in the browser, in the installed app, and from a link in WhatsApp.

Sources: [redirect sign-in](https://firebase.google.com/docs/auth/web/redirect-best-practices),
[linking accounts](https://firebase.google.com/docs/auth/web/account-linking).
