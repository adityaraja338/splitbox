# E2E checks

Browser checks written with Playwright. They drive the real app against the **local Firestore
emulator**, so they never touch production data.

## One-time setup

```bash
npm i -D playwright@latest      # not a regular dependency, install when you need it
npx playwright install chromium
```

## Run the suite

Three terminals:

```bash
# 1. Firestore + Auth emulators (needs Java 21+)
npm run emulators

# 2. Dev server pointed at the emulator
echo "VITE_USE_EMULATOR=true" > .env.local
npm run dev -- --port 5173 --host 127.0.0.1

# 3. The checks
npm run e2e
```

Delete `.env.local` when you're done. Deploys refuse to ship a build made with it anyway
(`scripts/verify-dist.mjs`).

Screenshots from the runs land in `e2e/screenshots/` (git-ignored). Each script can also be run on
its own: `node e2e/balances.cjs`. Set `E2E_BASE` to use a different dev-server URL.

| Script | What it checks |
| --- | --- |
| `account.cjs` | Optional Google login. The script plays Google (the Auth emulator takes unsigned tokens): trips on a second device, privacy against other accounts, signing out both ways, offline, deleting the account |
| `start.cjs` | Starting a trip when that fails: offline, slow, no answer at all, an answer that got lost (trying again must not make a second trip), refused; the plane stays on the ground |
| `join.cjs` | Opening a trip by its code: the loader, slow and hanging connections, offline and back, wrong codes; messages above the field and in view; the plane takes off from it |
| `wall.cjs` | "Your trips" on a computer: the wall of picture bills. Totals as on the trip's own page, the breeze (every bill by itself; still when pointed at, while typing and when nobody is there), the zoom, taking trips off, fits from 840×560 up |
| `plane.cjs` | The plane that takes off when a trip starts, on phones and computers: one, off the button, taps go through it; none with reduced motion, without its picture or when starting fails |
| `how.cjs` | How it works (`/how-it-works`): the link in the same place on both home pages at nine sizes, the bill that comes along and fills in on scroll, back with what was typed, sideways, reduced motion |
| `home.cjs` | Home page: names on the bill (next line, ✕, doubles), the bill lifts and comes back, your trips on phones (picture bills at every size, the headline shrinks, the code field hides and returns), taking a trip off the list + Undo, back button, sideways, computer, reduced motion |
| `core-flows.cjs` | Create and join a trip (link and code), equal/exact/shares splits, validation, live sync between two users, Mark paid, edit sync, add/remove people, trip not found |
| `new-trip-people.cjs` | People rows on the start page (Enter adds a row, remove), quick-add strip, duplicate names |
| `balances.cjs` | Your-balance card, direct vs simplified debts, the toggle syncing to others, "I paid" |
| `people-tab.cjs` | Cost per person and total (payments excluded), Edit mode rename |
| `deleted.cjs` | Delete moves an entry to Recently deleted (synced to others), Restore brings it back, a removed person blocks restoring until restored from People → Removed, re-adding a removed name brings the same person back, "Added by / last edited by" line |
| `new-dot.cjs` | The dot on expenses others added or edited since your last visit: not on your own, not on a first visit, gone next time, and the dot on the Expenses tab |
| `search-export.cjs` | Search and filters on the expense list, and the PDF and Excel files from the Share sheet |
| `undo-share.cjs` | Undo after deleting an expense and after "Mark paid" (online and offline), and the text of Share summary |
| `split.cjs` | Exact and Shares: typed values stay fixed and the others adjust, also after saving, reopening and changing the total; the two tabs are independent; unlock, clear, Reset to equal, and resetting by saving another tab |
| `budget.cjs` | Trip budget: set, change, remove + Undo, over budget, synced, shown to view-only visitors, in the shared message, loading screen as tall as the balance card, bad values refused by the rules |
| `items.cjs` | Split by item: who had what, tax/tip/discount in proportion, amount follows the items, Enter moves on, reopening on another phone at 320px, history + restore, switching modes, view-only visitors |
| `drag-ends.cjs` | A trip with no recent expenses: dragging above the newest day (up to today) and below the oldest, months and days from both sides |
| `drag.cjs` | Hold and drag in the expense list with real touch events: within a day, onto an empty day, the week strip and month letters for a gap of a year, past a gap to the day below it, scrolling at the edge, tap and swipe still work, cancel, Undo, a second phone, mouse and Escape |
| `qr.cjs` | Invite by QR code: a real decoder (jsQR) reads a screenshot of it, at 320px and in dark mode; the edit code opens the trip, the view-only one a read-only copy; opens and closes gradually |
| `import.cjs` | Import from Splitwise: what the preview says, the trip matches it, several payers, payments, two currencies, wrong files, 700 rows, opens on another phone |
| `repeat.cjs` | Repeating expenses, using phones with their clocks moved: added once when due even if two phones open together, copies the latest amount, deleted ones stay deleted, a fast clock is refused by the rules, stopping, only looks ahead |
| `sums.cjs` | `450+120` in the amount, a person's exact amount and bill items; the + − × ÷ keys on a phone (320px): only under the focused amount, open and close gradually, number pad stays; none on a computer |
| `pot.cjs` | Common pot: start, pay all or part from it, warning when it's too small, top up + Undo, who put in what (also with a shared balance), change the keeper, money back, view-only visitors at 320px |
| `categories.cjs` | Categories guessed from titles, changed by hand (and back), synced; totals on People; tap to filter |
| `payers.cjs` | Several people paying one expense: amounts fill in, must add up, survive a reload, and switch back to one payer |
| `view-link.cjs` | View-only link: live updates, nothing editable, refused by the rules when calling the database directly, repaired copies, turning it off |
| `history.cjs` | Edit history: who changed what, restore, offline edits, forged records refused; Invite asks which link to send |
| `shared.cjs` | Shared balances: a couple owes as one on every phone and for viewers, settling, separating, undo |
| `motion.cjs` | Everything that opens or closes does so gradually, both ways, and still works with reduced motion. Add new UI here |
| `fps.cjs` | The 60 fps rule: only properties the graphics chip handles animate, page work per frame stays under 16.7ms on a 4× slower processor, and the bottom bar folds and opens. Prints late frames; for true timings run it alone against an optimised build: `VITE_USE_EMULATOR=true npx vite build --outDir /tmp/fps && npx vite preview --outDir /tmp/fps --port 5180 --host 127.0.0.1`, then `E2E_BASE=http://127.0.0.1:5180 node e2e/fps.cjs` |
| `layout-shift.cjs` | Nothing jumps: measures every layout shift while loading, moving between pages and tabs, and opening sheets, on phone and desktop with a slow font and network |
| `quick-edit.cjs` | Editing an expense right after adding it, and adding + editing while offline, both sync once the server is reachable |
| `back-button.cjs` | Phone back closes Add/Edit expense (and other dialogs) instead of leaving the trip; no stray history entries |
| `big-group.cjs` | 12 people: collapsible per-person rows, "Show all", the Simplify hint |
| `offline.cjs` | Unreachable server shows "Can't reach the server" (not "Trip not found"), offline banner, recovery |
| `responsive.cjs` | No sideways overflow on any screen or dialog at 320, 390, 768 and 1280px |
| `autoupdate.cjs` | *Not in `npm run e2e`.* Service-worker update flow; see the comments in the file. It needs a production build served by the hosting emulator: `npx firebase emulators:start --only firestore,auth,hosting:app --project splitter-61a04` with `.env.local` containing `VITE_USE_EMULATOR=true` and `VITE_FIREBASE_PROJECT_ID=splitter-61a04` |
