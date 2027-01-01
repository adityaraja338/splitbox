# Optional Google login

**Built (31 Dec 2026): signing in saves your list of trips.** How it works is in `CLAUDE.md` under "Google login".
**Next, agreed but not built: invite-only trips.**

## Setting up a site

1. Firebase console → Authentication → Sign-in method → Google → Enable. Public name "Splitbox", and a support email. Anonymous stays on.
2. Google Cloud console → APIs & Services → Credentials → OAuth 2.0 Client IDs → "Web client (auto created by Google Service)" →
   **Authorized redirect URIs** → add `https://<site>/signed-in`. It can take a few minutes to work.
3. Put the client ID (public, ends in `.apps.googleusercontent.com`) in `VITE_GOOGLE_CLIENT_ID`: `.env.staging` for the test site, a new
   `.env.production` for the live one. The lines about signing in on How it works and Privacy then appear by themselves. The client **secret** isn't used; don't copy it anywhere.

| | Google enabled | Address added | Client ID in the code |
| --- | --- | --- | --- |
| Test site (`splitbox-staging`) | yes | ask the owner | yes |
| Live (`splitter-61a04`) | no | no | no |

## Before going live

- Tried by hand on a real Android phone and iPhone: in the browser, in the installed app, and from a link opened inside WhatsApp.
- Consent screen in the live project: published (not "Testing", which only lets listed people in), with the home page and
  `https://splitbox.web.app/privacy`.
- The three steps above for the live project. The rules go out with `npm run deploy`.
- The privacy page has no contact address yet: ask the owner which one to show.

## Invite-only trips (agreed, not built)

- One question when starting a trip, only when signed in: **"Who can join?"** *Anyone with the link* (the default) or *Only people we let in*.
- Joining an invite-only trip: open the link, see only the trip's name, sign in, **Ask to join**. Anyone in the trip accepts and
  picks which name it is, or "Someone new". It's then saved to their account.
- Only the person who made the trip can take away someone's access. Their expenses stay.
- The view-only link keeps working without signing in.
- **Left out on purpose:** inviting by email (Splitbox can't send any, so people would still need the link), admins and roles, and switching
  existing trips to invite-only (friends without an account would be locked out).
- No notifications yet: people in the trip see a request when they open Splitbox.
