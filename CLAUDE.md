# Splitbox: notes for Claude Code

Trip expense splitter (a free Kittysplit alternative). Frontend-only React app; data lives in Cloud
Firestore; hosted on Firebase Hosting. The trip code is the key; signing in with Google is optional and only saves your list of trips.

- Live: https://splitbox.web.app (the old https://splitter-61a04.web.app redirects there, keeping the path)
- Firebase project: `splitter-61a04` (Spark/free plan, billing disabled, so it cannot generate a bill)
- Test site: https://splitbox-staging.web.app (Firebase project `splitbox-staging`, see "Staging")
- Branches: `staging` (all work goes here first, what the test site runs) and `main` (default; only what the owner approved), see "Staging"
- **Scope: splitting only.** Splitbox tracks who owes whom; it doesn't do payments. A UPI
  pay/request feature was built (Dec 2026) and deliberately removed: payment links need each
  receiver's handle (UPI ID, PayPal, …) and differ by country. People settle up in their own apps
  and tap "I paid" / "Mark paid".
- **Free, without ads or a paid version.** Tips may come later, only as a link to an outside page (Razorpay or Buy Me a Coffee).

## Commands

```bash
npm run dev          # Vite dev server
npm test             # unit tests (vitest): src/logic.test.js
npm run emulators    # local Firestore + Auth emulators (needs Java 21+), project demo-splitter
npm run e2e          # Playwright browser checks (need emulator + dev server; see e2e/README.md)
npm run build        # production build to dist/
npm run deploy       # LIVE: firebase deploy hosting + firestore rules (predeploy rebuilds and verifies)
npm run deploy:staging  # the test site: own Firebase project, own data and rules
npm run screenshots  # regenerate docs/screenshots/*.png and linkedin/cover.png (needs emulator + dev server)
```

For local work against the emulator, put `VITE_USE_EMULATOR=true` in `.env.local` (git-ignored).
**Delete it before deploying.** `scripts/verify-dist.mjs` runs as a predeploy step and blocks any
build that points at the emulator. This exact mistake once took the live app down.

## Staging

Deploy there first and let the owner test it on a phone; go live only after an explicit yes.

1. Commit to `staging` and push it. Never commit to `main` directly.
2. Deploy it from there with `npm run deploy:staging`; the owner tests it.
3. Only after the owner approves: `git switch main`, `git pull --ff-only`, `git merge --ff-only staging`, push, then `git switch staging`.
   If that merge is refused, `main` has something `staging` doesn't: merge `main` into `staging` and test again. Never force-push either.
4. Live is deployed from `main` only, and needs its own clear yes: approving the merge isn't approving the deploy.

- It's **a separate Firebase project** (alias `staging` in `.firebaserc`, web config in `.env.staging`, which is public like
  the live one). Never use Firebase preview channels for this: they use the live database and the live rules.
- `scripts/build-for.mjs` picks the build from the project being deployed to, and `scripts/verify-dist.mjs` refuses a
  build that points at another project, so neither site can end up with the other's data.
- App Check is off there (`VITE_RECAPTCHA_SITE_KEY=` empty). It's called "Splitbox Test"
  (also when installed; just "Test" on phones; a stripe on top was removed because it got in the way) and is hidden from search engines (`testSite` in `vite.config.js`).

## Layout

| Path | Purpose |
| --- | --- |
| `src/logic.js` | Pure money logic: `parseAmount`, `formatMoney` (₹ uses Indian grouping; whole amounts drop ".00"), `distribute` (largest remainder, ids sorted first), `expenseShares`, `computeBalances` (→ balances/paid/spent), `suggestSettlements` (simplified), `pairwiseDebts` (direct), `DUST`/`isSettled` (under one whole unit counts as settled). Unit-tested. |
| `src/split.js` | Pure Exact/Shares editing model: `planSplit` (typed people fixed, the rest share what's left), `seedManual` (reopen a saved split), messages. Unit-tested in `split.test.js`. UI: `components/SplitEditor.jsx`. |
| `src/bill.js` | Pure split-by-item logic (see "Split by item"): `planBill`, `seedItems`, `whoHad`. Unit-tested. UI: `components/BillItems.jsx`, inside `SplitEditor.jsx`. |
| `src/view.js` | Pure `packView`/`unpackView` for view-only links (see "View-only links"). Unit-tested. |
| `src/history.js` | Pure edit-history logic: `content()` (the editable fields), `sameContent`, `changes()` (before/after in words), `restored()`. Unit-tested. UI: `components/History.jsx`, at the bottom of both edit forms. |
| `src/shared.js` | Pure shared-balance logic (see "Shared balances"): `balanceUnits`, `mergeStats`, `selfName`. Unit-tested. UI: `components/SharedBalances.jsx` (People tab), the "Only Asha & Ravi" chip in `SplitEditor.jsx`. |
| `src/repeat.js` | Pure repeating-expense logic (see "Repeating expenses"): `dueRepeats`, `newRepeat`, `nextDate`, `latestOf`. Unit-tested. UI: the Repeat field in `ExpenseForm.jsx`, `components/Repeating.jsx` (People tab). |
| `src/order.js` | Pure order of the expense list (see "Drag to sort"): `compareEntries`, `placeEntry`, `daysBetween`, `monthsBetween`, `stripPause`. Unit-tested. The dragging itself: `src/useSortDrag.js`, and `src/weekStrip.js` for long gaps, used by `components/ExpenseList.jsx`. |
| `src/splitwise.js` | Pure Splitwise import (see "Import from Splitwise"): `readSplitwise`, `planImport`, `groupName`, `symbolOf`. Unit-tested. UI: `components/ImportSheet.jsx`, from the home page. |
| `src/components/AmountInput.jsx` | `AmountHero` (big amount field) and `SumKeys`, the + − × ÷ keys right under an amount field while it's focused, on touch screens only (they were first pinned above the phone's keyboard, but browsers report its position too differently). Amount fields stay `inputMode="decimal"` text inputs, so phones show the number pad. Sums are read by `parseAmount` itself; `resolveSum` shows the result once a field is left. |
| `src/pot.js` | Pure common-pot logic (see "Common pot"): `POT_ID`, `POT`, `potStatus`. Unit-tested. UI: `components/PotCard.jsx` (Balances tab), the Pot chip in the expense and payment forms. |
| `src/api.js` | All Firestore access. People changes go through a transaction (`mutatePeople`). |
| `src/firebase.js` | SDK init. Persistent offline cache plus **forced long-polling** (flaky mobile networks break streaming). Config defaults are inlined; `VITE_FIREBASE_*` env vars override them. App Check, plus silent anonymous Auth (`ensureUser()`, `currentUid()`). |
| `src/sw.js` | Service worker (vite-plugin-pwa `injectManifest`). See "Updates" below. |
| `src/components/Home.jsx` | The home page (see "Home page"): `FirstBill.jsx` (the bill that starts a trip), `TripPhone.jsx` (trips on this device, phones) and `TripWall.jsx` (the same on a computer), both with `PicBills.jsx` (the picture bills; their pictures: the pure, unit-tested `src/scene.js`, their breeze: `src/useBreeze.js`), `src/useTripList.js` (what both do), `Halves.jsx` (the two characters), `JoinField.jsx`, `World.jsx` (the small world that tells a trip, on a computer; its story is the pure, unit-tested `src/story.js`), `HomeParts.jsx`; styles in `src/home.css`. |
| `src/components/HowItWorks.jsx` | `/how-it-works` (see "How it works") and the links to it; words in `src/about.js`. |
| `src/names.js` | Pure logic for the names on the bill: `tidyRows` (one empty line at the end), `removeRow`, `twice`, `whoLine`. Unit-tested. |
| `src/router.js` | Tiny history router: `/`, `/new`, `/how-it-works`, `/privacy`, `/t/:CODE` and `/v/:ID` (view only); restores Home's scroll position. |
| `src/transition.js` | `transition(kind, update)`: animated page/tab changes. |
| `src/components/AddName.jsx` | The one field for adding someone to a trip (people list, People tab, "Who are you?"): one quiet field whose dashed circle becomes their initial, and a small round + that's only there with a name. Never a row of big buttons ("Add", "Done"): that was rejected. In the people list it takes the place of the Add circle and closes by itself when it's left empty: there's no Done button ("why two?"). While someone is being saved, the name stays and the + is a loader until they're in the list. |
| `src/components/motion.jsx` | `<Collapse>` and `usePresence()`: smooth opening and closing. **Mandatory** for new UI, see "UI". |
| `src/useNew.js` | The "new" dots: what other devices added or edited since this one last looked. |
| `src/storage.js` | localStorage: who you are per trip (`me:CODE`), last seen change (`seen:CODE`), recent trips, install hint dismissed. |
| `src/account.js` | Optional Google login (see "Google login"): signing in and out, keeping the list in step, deleting the account. `account-merge.js` = the pure merging and `google.js` = the visit to Google and back; both unit-tested. UI: `components/Account.jsx`, and `components/Privacy.jsx` (`/privacy`). |
| `src/settle.jsx` | `markPaid()` (confirm sheet, then record), `recordPayment()` and `deleteWithUndo()`: both show a toast with **Undo**. |
| `src/filter.js` | `filterEntries()`: search and filters for the expense list (shown from 6 entries). UI: `components/ExpenseFilter.jsx`. Unit-tested. |
| `src/category.js` | Spending categories: `categoryFor(title, chosen)` guesses from the title (first match wins) unless someone picked one, `byCategory()` totals. Unit-tested, including that the ids match `firestore.rules`. UI: `components/Categories.jsx` (People tab; a tap filters the expense list) and the picker in `ExpenseForm.jsx`. |
| `src/export/` | PDF and Excel files, lazy-loaded by `components/ShareSheet.jsx`. `report.js` = the data, `xlsx.js` (zip via `fflate`), `pdf.js` (pages drawn on a canvas, so any script and emoji work; text isn't selectable). Always the whole trip, never the filtered list; no trip link inside, since the link gives edit access. |
| `src/summary.js` | `tripSummary()`: the text sent by Share → Message. Unit-tested. |
| `src/components/Trip.jsx` | Trip page: loads trip + entries, computes stats/settlements, tabs. |
| `src/components/BottomBar.jsx` | `TabBar` (also used by the sidebar) and the phone's folding bottom bar: tabs, your balance, Add. |
| `src/components/Balances.jsx` | Your balance (`MySummary`), everyone's debts (first 5 + Show all; a small Simplify switch + ⓘ in the card footer, hint when off), collapsible per-person rows. |
| `src/components/People.jsx` | Cost per person (each person's share, `stats.spent`) + total; rename/remove behind Edit; trip settings. |
| Budget | `budgetStatus()` in `logic.js`; set in Trip settings (People tab), shown on the balance card, under the People total, and in the PDF, Excel and shared message. The card is taller with one (don't squeeze it in: that looked cramped); `rememberTrip` notes it on the phone so `TripSkeleton` starts at the right height (`e2e/budget.cjs` checks both). |
| `src/components/InviteSheet.jsx` | Invite asks "Can edit" or "View only" before sending a link, or shows either as a QR code. It's drawn on the phone (`uqr`); never use an online QR service, which would see the trip link. Always dark on white with 4 empty squares around it, or cameras can't read it. |
| `src/components/Deleted.jsx` | "Recently deleted" dialog with Restore. |
| `src/components/Pwa.jsx` | `UpdateBanner` (only when a deploy lands while the app is open) and `InstallCard` (Android prompt / iOS steps). |
| `src/components/ui.jsx` | `Modal` (bottom sheet on phones, dialog on desktop), `askConfirm()` + `<ConfirmHost/>` (in-app confirm; **never use `window.confirm`**), `Avatar`/`AvatarStack` (colour by position in trip via `setTripPeople`), `CategoryTile` (icon from the category or title), `Toast`, `CURRENCIES`. |
| `firestore.rules` | Security rules with strict schema checks. |
| `e2e/` | Playwright scripts + runner. `scripts/` holds the deploy guard, screenshot, cover and icon generators. |
| `scripts/logo/` | The logo: one bill torn into two smiling halves, each with the same gold total, on the green of the balance card (`--hero`). `render.py` draws `logo.png` and `logo-maskable.png` (more room, for Android's round icons) in 3D with Blender; `node scripts/make-icons.cjs` makes `public/icons/` from them. `public/favicon.svg` is a separate flat drawing, because the 3D one is too detailed for a browser tab. The 512px icons aren't precached. |
| `docs/app/` | The native Android/iPhone app: plan, decisions and pictures of the 15 designed screens. Nothing built yet. |
| `docs/google-login.md` | Setting up Google login per site, the checklist before it goes live, and the agreed plan for invite-only trips (not built). |
| `docs/screenshots/` | App screenshots (demo data, trip code masked) used by the README. |
| `linkedin/` | Private LinkedIn post draft and cover image. **Git-ignored; never commit it.** |

## Data model (Firestore)

```
trips/{CODE}                      CODE = 10 chars from 23456789ABCDEFGHJKLMNPQRSTUVWXYZ
                                  (older trips: 8; rules accept 6–16)
  name, currency (symbol string), createdAt, createdUid?   (older trips have no createdUid)
  people: [{ id, name }]          APPEND-ONLY (rules). id = random hex; order = avatar colour
  personMeta?: { id: { name?, removed?, group? } }   renames, soft removals and shared balances
                                  (same group id = one balance), overlaid by tripPeople()
  budget?: minor units            optional budget for the whole trip; removing it deletes the field
  simplify?: bool                 absent => ON (only an explicit false turns it off)
  pot?: { holder: personId }      the common pot was started; holder = who keeps the money
  repeats?: { root: { every, start, after } }   repeating expenses, by the id of the first one
  viewId?: 16 chars               the view-only link, if there is one

views/{viewId}                    { data: JSON text, v: format version, updatedAt } read-only copy
views/{viewId}/keys/{uid}         { code } proof that a device knows the trip code; never readable

users/{uid}/trips/{CODE or viewId}  { name, people: [names], me: personId | '', view, budget, at: ms }
                                  a signed-in account's own list; only that account can read it

trips/{CODE}/entries/{id}
  expense: { type:'expense', title, amount, paidBy, date:'YYYY-MM-DD',
             split:{ mode:'equal'|'exact'|'shares', parts:{ personId: n }, manual?:[personId],
                     items?:[{ name, amount, people:[personId] }] },   (exact only, split by item)
             payers?: { personId: minor units }|null,   only with 2+ payers; paidBy = who paid most
             category?: id|null,     only when picked by hand; absent or null = guess from the title
             createdAt, updatedAt, createdBy, updatedBy?, deletedAt?, deletedBy?,
             createdUid?, updatedUid }
           equal: parts = {id: 1}; exact: parts = {id: minor units}; shares: parts = {id: fraction}
           (shares are shown as %, saved as fractions of 1; expenses before Dec 2026 have weights
           like 2:1, which work the same). manual = who was typed by hand (exact/shares only)
  payment: { type:'payment', from, to, amount, date, note, createdAt, updatedAt, createdBy,
             updatedBy?, deletedAt?, deletedBy?, createdUid?, updatedUid }

  both:    order?: number   place within its day once dragged; absent = when it was added

trips/{CODE}/entries/{id}/history/{id}
  { before, after, at, by, uid }  one per edit; before/after = `content(entry)`
```

- **Edit history:** `updateEntry(code, prev, next, by)` saves the edit and its history record in one
  batch. The rules only accept a record together with its edit, with `after` matching what the entry
  becomes; records can't be changed or deleted. `before` is what the phone saw, so it's unverified.
  The rules can't force an edit to have a record (old app versions don't write one), so a forged
  request can still skip it. Restoring is a normal edit, so it's recorded too. A new editable field
  must be added to `FIELDS` in `history.js`, `changes()` and `validEdit` limits in the rules.
  Not shown to view-only visitors. Deletes and restores from "Recently deleted" aren't recorded.
- **Entries are never hard-deleted** (the rules deny it). Delete sets `deletedAt`/`deletedBy`
  (`deleteEntry`), restore removes them (`restoreEntry`); the rules only let those two touch the
  bookkeeping fields. `splitDeleted()` separates live entries from the "Recently deleted" list:
  only live entries go into balances, totals and `isPersonUsed`. A deleted entry that mentions a
  removed person can't be restored until that person is brought back (`canRestore`).
- **People are never dropped either.** The rules make `people` append-only (existing items must stay
  identical, new ones only at the end). Renaming writes `personMeta.<id>.name`; removing writes
  `personMeta.<id>.removed` (People tab → Removed → Restore undoes it). Adding a name that matches a
  removed person brings that person back (same id). Use `tripPeople(trip)` everywhere: `Trip.jsx`
  passes `people` (active) and `allPeople` (incl. removed, for names/colours of old entries).
- **Writes need a signed-in device.** The app signs in anonymously and silently (no login screen).
  The rules require `createdUid`/`updatedUid` == `request.auth.uid`, so they're trustworthy
  per-device stamps. `createdBy`/`updatedBy`/`deletedBy` are the person a device *claims* to be,
  so they're a courtesy trail.
- **Edits never send `createdAt`/`createdBy`/`createdUid`.** `updateEntry` uses `setDoc` with
  `mergeFields` (only the editable fields, each replaced whole), so the server keeps its own
  values. Sending the snapshot's `createdAt` back broke edits made right after adding or while
  offline (it was still a local estimate). `e2e/quick-edit.cjs` guards this.
  Reads stay open to anyone with the code.
- `createdAt`, `createdBy`, `createdUid` and `type` can't change after creation.

- **Read who paid with `expensePayers(e)`, never `e.paidBy` alone** (labels: `payerLabel`; saving:
  `payerFields`). Going back to one payer saves `payers: null`. The rules can't add up a map, so if
  `payers` doesn't match the amount, `expensePayers` scales it.
- **All money is integer minor units (paise/cents).** Never use floats for amounts.
- `stats.spent[id]` = that person's share of expenses (the People tab "cost per person");
  `stats.paid[id]` = what they paid for the group; `stats.balances[id]` = paid − share ± payments.
  Payments never count as spending.
- The rules use `keys().hasOnly([...])`. **Any new field must be added to `firestore.rules`**, or
  writes will be rejected, then deployed with `npx firebase deploy --only firestore:rules`. New rules
  take about a minute to propagate.
- A person can't be removed while any live entry references them (`isPersonUsed`).

## Home page

First visit: a bill to fill in, which starts the trip. With trips on this device: "Your trips", a wall of
picture bills; the same bill is then behind "Start a new trip" (`/new`, so the back button works).

- **Bill:** typing in the last line opens the next one. The first line is always you, so its ✕ only clears the name.
- **It's an ordinary page, only as tall as what's on it. Never add room for the keyboard or scroll for it:** phones keep the field being typed in above
  the keyboard by themselves. Lifting the bill (with extra page height to do so) was removed: it left an empty space that came and went. When the page
  is scrolled the halves ride into the bar on the bill.
- **The code field is at the bottom of the screen**, like on "Your trips" (`.h-more`), or right after the bill when that's longer; both in view at first on a
  412×800 phone, and the bill with its button on 360×640 (`e2e/home.cjs`). On computers it's right under the bill. Fields here have a quiet focus outline; a bright one was rejected.
- **Opening a code** (`JoinField.jsx`, `findTrip` in api.js): the button becomes a loader, "Still looking" after 3s, gives up after 12s. Messages go
  **above** the field: below it the keyboard covered them, and it looked as if nothing happened (`e2e/join.cjs`).
- **When starting fails** (`start` in `FirstBill.jsx`, `createTrip`): offline is said at once, without the plane; "Slow connection" after 3s; gives up after
  12s, and the plane rolls back. These are the same toast as everywhere (`TROUBLE`), with "Try again", at the bottom for 7s; only
  where the Start button is down there too (short phones) it sits right above it (`lift`). A bar of its own at the top was rejected: one kind of toast. **What's wrong with what was typed is said right at that field**, never in a toast. Between the currency and the button
  (pushing it down) was rejected. **The same trip tried again keeps its code and ids**: the first try may have reached the server after all, and it mustn't become two
  (`e2e/start.cjs`).
- **Whoever starts a trip isn't asked "Who are you?"**: the first line said "Your name" (`setMe` in `FirstBill.jsx`). Only when it's left empty, and everyone who joins.
- **One step:** the name, who's in and the currency are on the bill from the start, with one button. Opening the names while typing was disturbing on phones,
  and a second step behind an "Add people" button wasn't needed once the code field had left the bill. Nothing opens or moves while the trip's name is typed.
  Everything else is one line under the headline and two quiet
  links at the bottom. Before adding anything here: three fuller versions felt cluttered or overwhelming, and hiding the code behind a link was rejected too.
- **On a phone (`TripPhone.jsx`)**: the same picture bills as on a computer, the newest across and the others two beside each other (a pile of torn
  bills before that). Scrolling shrinks the headline into the bar. **Start a new trip and the code field stay at the bottom of the screen**: the field hides on
  the way down and is back at the least scroll up (3px), and at both ends of the list. Start never moves. If everything fits, nothing scrolls.
  The halves stand on the first bill, so they float along with it (`rider`), and stand still once they're on the bar. Nothing on that bill may stick out at the top (on the others it may): it ran into them.
  Small bills say "Total", and at 350px and below only the amount. The pictures are saved by the service worker, so they're there offline.
- "Edit this list" takes trips off it, with Undo (without its code there'd be no way back in). Newest opened first. Taking off the last one, or
  undoing that, changes the page: always through `show()` in `Home.jsx`, which moves it like the other home pages.
- **On a computer (`TripWall.jsx`, from 840×560)** it's a wall of picture bills, chosen by the owner from several mockups. Each trip has its own place on a hill; the
  newest is twice as wide. Before it, a list beside the trip that's pointed at had only two trips in view, and smaller rows for it were rejected.
  - **Picture and colour** come from the trip's name (`GUESSES`), or else its code, so they're the same on every visit and device. Nothing is saved for them.
  - **Each shows what the trip cost in all, not your own balance** (that's inside the trip), from one lakh up in K (`shortMoney`). `Trip.jsx` notes it on the device (`sum:CODE`),
    so it's the total this device last saw. Never ask the server for it here: every expense read counts towards the free 50,000 a day. Not seen yet: "Open it to see the total".
  - **The breeze:** each bill floats a few pixels in its own rhythm, never in step. It rests when pointed at, while someone types or edits the list, and 20s after the last touch.
    Keep it this soft. **Pointing at a bill only zooms it:** an animation playing on hover was rejected as annoying.
  - Playwright waits for things to stand still, so checks tap a bill with `force: true`. That doesn't wait for a page change to be over or a toast to be gone: wait for those first.
- **The small world (`World.jsx`, computers only) tells a trip without words.** Two suitcases, one in the colour of each half, leave home, take a taxi, fly,
  lie on the beach, share a pizza, sleep in a hotel and come home; whoever pays sends a coin to the bill (the halves hop), and at home one gives the other a
  coin: settled. Loose things moving at random (taxi, coffee, coins…) were there before: "nice, but they don't convey any message". So anything added must be a step in the story.
  - What happens when is in `src/story.js` (pure, unit-tested; 34s, the end is the start). Everything is drawn from that one time `t`, so `.world`'s `tell(seconds)`
    shows any moment (the checks use it). No words or signs in it.
  - On "Your trips" it's below the last trip, in the middle, at the end of the page; with one row of trips everything fits on one screen (from 800px of height). Out of view it waits. Squeezed in beside the
    halves it "feels in a weird position". There's no bill there, so the coin flies up to the trips. In very tall windows a first visit has it in the middle too.
  - At home for 5s between two trips (12s on "Your trips", seen often), at most 3 trips (`TRIPS`), then it stays home until the page is opened again.
  - When someone types it goes on to the next calm moment (`STOPS`, 5.5s at most) and waits there: freezing at once left suitcases hanging in the air. It rests at
    home once nobody has moved the mouse or tapped for 20s. Reduced motion: still, at home. Starting a trip: it sinks away.
  - It must stay clear of the words and links at every size and every moment (`e2e/things.cjs`): `--u` keeps it under the headline, `.w-land` fades out before the code field.
  - Pictures: `scripts/things/render.py` (Blender); phones only load the plane and those on the picture bills, and the service worker saves only those (`globIgnores` in `vite.config.js`).
- **The plane, on phones and computers (`src/takeoff.js`)**: Start the trip is its runway. It rolls along the button (`.h-plane`) while the trip is being made, then
  lifts off from there and flies out at the top right (1.4s, once). **A quick trip waits for it on purpose**: counted from the tap, it lifts off after
  0.6s at the earliest and the trip opens after 1.3s (`LIFT`, `OPEN`); at once hid the take-off. Loading counts as part of that: when it takes longer, the trip opens the
  moment it's there. Never add the plane's time to a slow load. Meanwhile `loadAhead()` loads a trip opened by its code, so it opens complete.
  On phones that's all there is of the trip, since there's no room for more. It was phones only at first; the owner wanted it on computers too. It has its own layer in the page change (`view-transition-name: takeoff`), and
  without a plane nothing waits: no picture yet (loaded once the trip has a name, or a code is being typed), reduced motion or a failed start = no plane.
  **The code field does the same** (`.join-run` in `JoinField.jsx`): the whole field is the runway while the trip is looked up. Opening a trip from "Your trips" has none: that's done often.
- Trips opened before Dec 2026 show their code until opened once: only then does the phone know who's in them.
- On a first visit on a computer, and on a phone held sideways, the headline is on the left and the bill with the halves and the code field on the right.
- **The halves:** eyes and mouth are CSS on top of the pictures (`src/images/half-*.webp`), so they can move. They look at
  the field in use, blink, and rest after 5s without a touch (WCAG 2.2.2). The opening (one bill tears in two) plays once
  per device: the one exception to "nothing animates on first load". Text and buttons never wait for it.
- Scroll effects write styles directly. Don't put state they set in a class React also writes (hence `data-ready`,
  `data-past`).
- **Opening a trip:** the tapped bill turns into the balance card and its name glides into the bar, and back
  (`data-opens` in `transition.js`, end of `home.css`). **The browser drops a view transition the moment one of its elements
  is replaced**, so: `prepareTrip()` reads the trip from the phone's cache first (no server reads, 250ms at most) and it
  opens complete; if it isn't there, the loading shapes stay until the movement is over (`afterTransition`).
  450ms to open and 350ms back, starting gently: as in Material's container transform and on iPhones. 280ms felt rushed.
- Copy: plain words. "Split the trip, not the friendship" was dropped because half a dozen similar apps use it.

## How it works

Its own page (`/how-it-works`), so the first screen has one job.

- **The link is in the same place on both home pages** (WCAG 3.2.6, Consistent Help): in the top bar, before Sign in, on phones and computers.
  Always plain and underlined: "Start" is the only button that stands out. One link per screen. At 350px and below the logo loses its word to make room.
- **The bill comes along** (`data-home` in `transition.js`, end of `home.css`): between the pages under `/` the bill, the halves and the
  logo stay or glide, and the rest fades. The paper itself never fades: its old lines go, then the new ones come (`data-arrived`).
  Same timing as opening a trip. "Your trips" has no such bill, so there only the halves and the logo move.
- **The bill stays in view and fills in as the steps scroll by** (`data-step`): names, what people paid, who pays whom. Everything is laid
  out from the start (`Turn` = two texts in one place), so nothing shifts. Scrolling never opens another page by itself.
  Under 560px of height it can't stay in view, so it's complete from the start.
- What was typed on the bill is kept while reading it or the privacy page (`draft` in `FirstBill.jsx`, in memory only).

## Being found on Google

- `src/about.js` holds the words. `vite.config.js` writes them into `index.html` and `how-it-works.html` (invisible until the app replaces
  them, visible without JavaScript) for crawlers that don't run the app, plus structured data. **Every claim there must stay true.**
- `how-it-works.html` is the same app with its own title, description and address (`howPage`), served by a rewrite in `firebase.json`.
  The service worker never saves it, since all pages share one saved copy (`src/sw.js`).
- The home page's title and description are in `index.html` (title also as `TITLE` in `about.js`; the build stops if they differ); `robots.txt` and `sitemap.xml` in `public/`. Never disallow `/t/` or `/v/` in
  robots.txt: search engines must be able to fetch those to see their `noindex` header.
- The `google-site-verification` tag in `index.html` proves to Google Search Console that the site is ours; never remove it.
- `verify-dist.mjs` checks the words and that tag are in the build, and that only the test site is hidden from search engines.

## Shared balances

A couple or family that owes and gets paid back as one. It's an overlay: entries, splits (each person
still counts as one) and cost per person don't change, so it can be made or undone at any time.

- **Unit** = a single person, or everyone with the same `personMeta.<id>.group`; its id is the first
  active member's id. Who-owes-whom, the balance card, the people strip and "you lent" go by unit:
  use `unitStats`/`unitById`/`myUnit` in `Trip.jsx`, never `stats.balances` directly.
- `stats` (per person) is for costs and the exports' "Per person" table; exports add a "Shared
  balances" table with the sums.
- A payment is always between two people: `markPaid` records it for whoever holds the phone, or else
  the unit's first member.
- What members owe each other is hidden while they share, and shows again once separated.
- A group with fewer than two active members counts as no group.

## Drag to sort

Hold a row (320ms, or move a mouse 5px) and drag it to another place or day. A tap or swipe does what it always did.

- **Always sort with `compareEntries`** (list, exports, view-only copy): date, then `order` or else `createdAt`, then id.
  `order` is in milliseconds like `createdAt`, so new expenses still land on top and a move writes one entry. Only when
  two neighbours have no room between them (imports) is that day numbered again.
- **Another date is a normal edit** (history, "Edited" dot, Undo). **Only another order isn't:** the rules let `order`
  change alone, without stamps (`onlyOrder`). It isn't in `FIELDS`, so older versions' edits leave it alone.
- **Only the gap the row is dragged into opens, never two at once**, and it closes when the row leaves (`openGap`,
  `closeGap`). Up to 3 empty days are listed, more become a week strip (`LIST_UP_TO`). Dragging past quickly (`CALM`) or
  while the page scrolls doesn't open any. Above the newest day it goes up to today, below the oldest
  ten years back; both start at the day next to the list. Past the far side of a strip the picked day just stays.
- **Week strip:** sideways picks the day, holding at an arrow brings other weeks, and up or down only ever leaves the gap
  (keep going to land on the day beyond it; the page then waits 0.7s before scrolling on). Gaps of `MONTHS_FROM` days or
  more also get month letters, on the far side of where the finger came in. The row becomes a small label above it, so
  nothing covers the days. A rolling wheel was tried first and rejected as ugly.
- While dragging, cards must still look like whole cards: each row draws its part, with corners only at the card's ends
  (`shape()` sets `data-top`/`data-end`) and lines in between. The free place counts as a row.
- **React only draws the list again at the drop** (`flushSync`); until then `useSortDrag.js` writes transforms and adds the
  open gap to `<body>` itself. Entering a gap from below scrolls the page by its height, so what's below stays put. What's far
  off screen gets `content-visibility: hidden`, and `Row` is memoised: without those, 500 expenses drop frames.
- The list shows what was dropped (`moved`) until Firestore sends it back, so it can't jump.
- The `touchmove` listener is on the list from the start and not passive: iPhones ignore `preventDefault` otherwise.

## Split by item

- **Saved as an ordinary exact split plus `split.items`**, so balances, exports and older app versions
  need no special case. An edit always replaces `split` whole, so `parts` and `items` can't disagree.
- What the total has on top of the items (tax, tip, or a discount if negative) is shared in proportion
  to what each person had. A blank amount means "just the items", and the amount field shows their sum.
- While editing, an item with nobody picked is shared by everyone who was there (the ticked people);
  saving writes their ids, so someone who joins the trip later isn't added.
- At most 60 items (`MAX_ITEMS` and the rules).

## Repeating expenses

- **No server, so whoever opens the trip adds what's due** (`addRepeats`, 1.2s after loading and on coming
  back to the app). If nobody opens it, they're added, with the right dates, at the next visit.
- **The schedule is on the trip**, never on expenses. `start` anchors the day of the month; only dates after
  `after` count, so turning it on never adds past ones.
- **Each one's id is `root_YYYY-MM-DD`.** That makes duplicates impossible, and a deleted one (still
  stored, as `deletedAt`) isn't added again. `isAutomatic(id)`, "Added automatically" and the repeat icon go by the id.
- New ones copy the newest that isn't deleted, so a changed rent carries on. Adding goes through a
  transaction: it needs the server, and never flashes something that turns out to exist already.
- The rules refuse one before its day (14 hours' leeway for time zones), in case a phone's clock is wrong.

## Import from Splitwise

The home page makes a new trip from Splitwise's CSV export (`importTrip` in api.js). The file never leaves the phone.

- **Its person columns are net** (paid minus share), so who paid what is worked out: one payer is exact; several
  are taken to share what nobody else owes equally. Balances are always exact, and the preview compares them
  with the file's own "Total balance" rows.
- Columns go by position, since headings follow the account's language. Only "Payment" needs translating (`PAYMENT`).
- Anything unclear (dates changed by Excel, `12,50`) refuses the whole file rather than guess at money.
- One currency per trip: the preview lets people pick. Refunds become payments; rows that change nobody's
  balance are left out. Both are said in the preview.
- **At most 500 entries** (`MAX_ROWS`): every phone that opens a trip reads them all, and the free plan has 50,000
  reads a day. Older ones become one opening balance.
- An equal split whose odd paisa went to someone else is saved as exact with `manual: []`; the list shows it as equal.

## Common pot

Money everyone puts in at the start; shared costs come out of it.

- **The pot is a pretend person with the fixed id `pot`** in `from`, `to`, `paidBy` and `payers`. Putting
  money in = a payment to it, paying from it = it's a payer (also one of several), giving back = a
  payment from it. So balances add up with no special maths, and settle-up says "The pot owes you".
- It's never in `trip.people` and never in a split. `byId` includes it; `people`/`allPeople` don't, so
  add `POT` where someone picks or names a payer. `<Avatar>` draws the piggy bank.
- `trip.pot.holder` is only a note of who has the cash and changes no balances. Undoing the start
  removes `trip.pot`; a pot that entries still use shows even without it.
- `addToPot()` writes one payment per person in one batch. The pot paying more than it has is allowed
  (the form warns): it shows as "short", and the group owes it.

## Google login

Optional. It saves the list of trips on the device, and who you are in each, to `users/{uid}/trips`. Trips don't know about it.

- **The device's own list (localStorage) stays the one shown**; the account adds to it. Never wait for the account in the UI.
- **Merging** (`mergeTrips`) compares with what was in the account last time (`base`): only here = new, unless it was in `base`,
  then it was taken off on another device. It only removes or saves once the server has answered, never from the cache alone.
- **Before trips disappear, `stillExists()` checks the account**: if it was deleted on another device, the trips stay here.
- **Going to Google is a normal page visit** (`google.js`), not Firebase's pop-up or redirect: pop-ups fail in some installed apps, and
  both need outside scripts and a frame the CSP refuses. Google returns to `/signed-in` with an ID token; `state` and `nonce` make
  sure this device asked for it. `account.js` is the first import in `main.jsx`, so the token leaves the address bar before anything renders.
- **The first sign-in links Google to the device's silent account, so the id stays.** On a second device the id changes to the account's:
  Firestore keeps unsent changes per id, so `sendAll()` waits for them first, or refuses. `getPastUids()` keeps the "new" dots right.
- Signing out asks whether the trips stay on the device. Deleting the account asks Google again first.
- Google refuses to sign in inside other apps' browsers (`inOtherApp`): the sheet explains and offers to copy the address.
- **Every line on `/privacy` must stay true**: update it when something new is saved or another service is used.
- No client ID (`VITE_GOOGLE_CLIENT_ID`, in `.env.staging` or `.env.production`) = no login anywhere, and How it works and `/privacy` don't mention it
  (`questions`, `privacyParts` in `about.js`). `verify-dist` refuses a build where the two don't match. Live has none yet.

## View-only links

The trip code is the edit key, so a view-only link can't contain it, and hiding buttons isn't enough.
`/v/{viewId}` shows a separate copy, `views/{viewId}`, which never includes the code, device ids or
deleted entries. `<Trip readOnly>` renders it: any new control that writes must be hidden when
`readOnly` (`e2e/view-link.cjs` checks this).

- **No server, so the phones keep the copy fresh.** `keepViewFresh()` (api.js) runs while a trip with a
  link is open: it compares the copy with what the server has and rewrites it if different. Whoever
  made the change goes first (0.15s), others wait 2.5–5s. If nobody has the trip open after a change
  (the phone closed too early), the copy stays old until someone opens the trip.
- `packView` must give identical text on every phone (sorted keys and entries). **If you change what
  it outputs, raise `VIEW_VERSION`**, or old and new app versions keep overwriting each other.
- **Rules:** writing the copy needs `views/{id}/keys/{uid}` holding the code of a trip whose `viewId`
  is this id. Nobody can read keys. `viewId` can be added or removed, never swapped. Turning a link
  off deletes the copy; a new link gets a new id.
- **The home page doesn't accept a bare view-only code, on purpose** (a pasted link works): there's
  one kind of code to type, the edit code, so the two can't be mixed up.
- `firebase.json` sends `X-Robots-Tag: noindex, nofollow` for `/t/` and `/v/` pages.
- Up to 900,000 characters per copy (thousands of expenses); beyond that the rules refuse updates.

## Hosting, updates and PWA

- `firebase.json` has two hosting targets (see `.firebaserc`): `app` → site `splitbox`, and
  `legacy` → site `splitter-61a04`, which 302-redirects everything to splitbox (regex rule keeps
  the path). Both deploy together.
- **Updates:** the HTML page is NOT precached. The service worker fetches it network-first (5s
  timeout, then the cached copy), so a refresh or app launch always gets the latest deploy when
  online. Hashed JS/CSS are precached for offline use. A new worker activates immediately.
  `version.json` (emitted at build) plus `__BUILD_ID__` let the open app detect a newer deploy and
  show the **Update** banner; that's the only time a button appears. `window.__SPLITBOX_BUILD__`
  shows the running build.
- **The manifest is never served from the service worker's cache** (`src/sw.js` filters it out), or a
  phone could install or update the app with the previous deploy's settings. Installed Android apps
  still pick up manifest changes late (a day or more), outside our control.
- **No `theme_color` in the manifest:** installed Android apps paint the phone's navigation bar with it
  (one colour for light and dark). The status bar uses the two `<meta name="theme-color">` tags.
- Every page address (`/`, `/new`, `/t/…`, …), `sw.js`, `version.json` and `manifest.webmanifest` are served with
  `Cache-Control: no-cache` (firebase.json headers). The rules go by address, not by file: one for `/index.html` doesn't cover `/`,
  and Firebase then lets browsers keep the page for an hour. **Add new page addresses there.**

## Behaviour worth knowing

- A cache-only snapshot of a missing trip means "can't reach the server", not "trip not found"
  (`watchTrip` passes `fromCache`). Don't regress this: it once showed "Trip not found" on a bad
  mobile network.
- **All windows on a device share one Firestore connection** (the installed app, tabs). One window with a stuck connection used to leave the others
  waiting forever. `src/connection.js`: no answer after 2s = the others let go, after 6.5s = its own starts again.
- **Exact/Shares editing:** typed values never move; everyone else is automatic and splits the rest
  equally, also after reopening or changing the total. Only the list of typed people is saved
  (`split.manual`); each mode has its own typed values in the form and only the active mode is
  saved, so saving under another tab resets the first. Emptying a field, its lock, or "Reset to
  equal" makes people automatic again. If everyone is typed, the values must add up.
  - Automatic shares are saved at full precision, never as the rounded percentage shown (33.33%
    three ways would split money unevenly).
  - At 350px and below the field wraps under the name (`.split-list.custom`).
  - A part of 0 is kept so the person stays included; it doesn't count as "involved".
  - Expenses without `manual` reopen as all automatic if even, all typed if uneven.
- **Never `await` a Firestore write in the UI.** The promise only settles once the server replies,
  so offline it never does. The screen updates immediately anyway; use `.catch(flash)`.
- **New dots** are per device and only in localStorage; nothing is written to Firestore. "Seen" is
  the server time of the newest change by another device (`updatedUid`), never the phone's clock.
  Dots stay for the visit and are gone at the next one (reload, or 5+ minutes away). A first visit
  shows none.
- **Undo** (`flash(msg, { undo })`, 7s): undoing a payment soft-deletes it, undoing a delete
  restores it. New entries get their id on the phone (`newEntryId`) so this works before syncing.
- Simplify debts is on by default. Off means direct pairwise debts.
- Amount splits use largest-remainder rounding so parts always sum exactly to the total.
- **Splits must not depend on map key order.** The real Firestore returns maps sorted by key, while
  the phone that wrote an expense keeps insertion order (the emulator also keeps it, so it hides
  the problem). `distribute()` sorts ids first; leftover paise go to the lowest ids. Before this,
  phones could disagree by a paisa per expense, and "Mark paid" on one phone left dust like ₹0.07
  "owed" on the others. Unit test: "mark-paid on one phone settles exactly on another".
- **Rounding dust:** settle-up lines under one whole unit (`DUST` = 100 minor units, i.e. ₹1) are
  dropped, and balances that small show as "settled" (a note says so when it applies). This also
  absorbs dust already recorded in old trips and UPI payments rounded to the rupee.

## Security

- The Firebase web API key in `src/firebase.js` is public by design. In Google Cloud it's restricted
  to the Cloud Firestore, Firebase App Check, Identity Toolkit and Token Service APIs (the last two
  are for Auth), and to the splitbox/splitter-61a04/localhost
  referrers. Firestore itself ignores the key; **the rules are the real protection** (get by exact
  code only, no listing, schema validation, no hard deletes). If you add a custom domain, add it to
  the key's referrers (Google Cloud Console → APIs & Services → Credentials) and to the reCAPTCHA
  key's domains.
- **App Check** is on: see "App Check" below.
- **Anonymous Auth** must stay enabled (Firebase console → Authentication → Sign-in method →
  Anonymous). If it's turned off, every write fails. Auth uses `initializeAuth` without a
  popup/redirect resolver, so no firebaseapp.com iframe loads (and the CSP doesn't allow one).
- `firebase.json` sends a strict CSP plus `Referrer-Policy: strict-origin` (not `no-referrer`:
  the API key's referrer restriction needs the origin), `X-Frame-Options: DENY` and `nosniff`.
  **Any new third-party host (script, API, font, image) must be added to the CSP**, or the browser
  blocks it. The dev server doesn't send these headers, so check new hosts with a production build.
- Never commit `.env`, `.env.local`, service-account keys or debug logs.

## App Check

Proves Firestore requests come from the real site, so a script can't burn the free daily quota.

- **Provider:** reCAPTCHA Enterprise (Google now calls it "Fraud Defense") via
  `ReCaptchaEnterpriseProvider` in `src/firebase.js`. The classic reCAPTCHA v3 provider no longer
  accepts new App Check registrations, so don't switch back to it.
- **Key:** `Splitbox`, ID `6LcjSC0uAAAAAG1h5NpWSu2LTV20BXykI_ZrQ0MU` (public, inlined as
  `RECAPTCHA_SITE_KEY`). Type Website · Score, domains `splitbox.web.app` and `localhost`, domain
  verification on. It was made in the classic admin console and shows up in Google Cloud →
  Security → reCAPTCHA; manage it there. Its "secret key" isn't used by App Check.
  `VITE_RECAPTCHA_SITE_KEY` overrides it; an empty value turns App Check off.
- **Firebase console → App Check → Apps:** the web app is registered with reCAPTCHA Enterprise and
  a **1-day token TTL**. Keep it long: billing is off, so reCAPTCHA runs on the free tier of
  10,000 checks a month (about one per device per day at this TTL) and returns errors past that
  instead of charging. If App Check were enforced then, the app would stop loading data.
- **Enforcement** (App Check → APIs → Cloud Firestore): **enforced since 2026-11-23**. Requests
  without a valid token get 403. **Unenforce** there is the quick rollback if real users get
  rejected (e.g. browsers that block reCAPTCHA show up as "unknown origin" in the metrics).
  Authentication is still on Monitoring (its enforcement is a Preview feature).
- **Emulator:** App Check is skipped when `VITE_USE_EMULATOR=true`, so E2E tests don't touch it. A
  dev server on `localhost` without `.env.local` uses the real key and gets real tokens.
- **Check it on the live site:** in the browser, the `exchangeRecaptchaEnterpriseToken` request
  should return 200 with `"ttl": "86400s"`. A request with no token, such as
  `curl "https://firestore.googleapis.com/v1/projects/splitter-61a04/databases/(default)/documents/trips/ZZZZZZZZ?key=<api key>" -H "Referer: https://splitbox.web.app/"`,
  returns 403 now that it's enforced (it returned 404 before).
- reCAPTCHA logs `requestStorageAccess: Permission denied` in headless Chrome. It comes from
  Google's frame and is harmless.
- **New domain:** add it to the reCAPTCHA key's domain list, the API key's referrers and (if it
  loads anything new) the CSP.

## UI

- Design tokens (colours, radii, shadows, motion) are CSS variables at the top of `src/styles.css`,
  with a dark-mode block. Use them; don't hard-code colours.
- **Corners: decided with the owner (Jan 2027), so don't guess.** Things you read or fill in have soft corners; small and
  floating controls are fully round.

  | What | Corners |
  | --- | --- |
  | Cards, sheets, dialogs, the week strip | soft: `--r` or `--r-lg` |
  | Text fields, big buttons (`.btn`, Start the trip), the code field, icon tiles, tabs inside a page (`<Segmented>`) | soft: 10–16px |
  | **Toasts** and the Update banner | soft (14–16px), never a pill: they're messages to read, and can wrap to two lines |
  | **Phone's bottom bar**, its highlight, the balance strip, the + button | fully round: they float over the page and stay there |
  | Small buttons and chips (Invite, You are…, Settle up, `.small-btn`, `.chip`), small labels (+₹5,200), switches, progress bars | fully round |
  | Avatars, and round buttons with only an icon that float or add something | circle |

  - The bottom bar, balance strip and + always change together, never one alone: they fold into one row. Soft corners for them were shown
    side by side and not chosen.
  - Something inside another with soft corners gets a smaller radius (the outer one minus the gap), so the curves run parallel.
  - Something new takes the row it fits best. Don't add another radius or style.
- **MANDATORY: everything that appears, disappears or changes place is animated, both in AND
  out.** This applies to every new page, panel, sheet, message, list or button. A bare
  `{open && <Panel/>}` that snaps is a bug. Use the existing pieces, don't invent new ones:

  | What | Use |
  | --- | --- |
  | New page or tab | `transition()` in `src/transition.js` (via `navigate()` / `switchTab`) |
  | Any tabs or segmented control | `<Segmented>` in `ui.jsx`, or class `slider` with `<SlideThumb index count />` as first child: one highlight slides to the active tab, stretching on the way and squashing as it lands. What the tab changes fades in |
  | Sheet or dialog | `Modal` / `askConfirm()`; the exit is built in (`useExitAnimation`) |
  | Panel, details, form, hint, error, "show more" inside a page | `<Collapse>{open && <Panel/>}</Collapse>` in `components/motion.jsx` |
  | Floating message or banner | `usePresence(value, ms)` + a `.closing` CSS animation (see `Toast`). One kind of toast everywhere: soft corners (14px, not a pill), at the bottom |
  | Small badge, icon or button that pops up | the `pop-in` or `fade-in` keyframes |
  | Colour, border or pressed state | a CSS `transition` (0.12–0.2s) |

  - **MANDATORY: every animation and transition holds a stable 60 fps** (16.7ms a frame), also on slow
    phones. `e2e/fps.cjs` enforces it; add each new animation there.
    - Animate only `transform`/`translate`/`scale`/`rotate` and `opacity` (plus `visibility`): the
      graphics chip does those alone. To "resize" or move something, lay both states out once and
      cross-fade while they move (see `BottomBar.jsx`).
    - Never animate size, position, margin, padding, gap, `filter`, `backdrop-filter`, gradients or
      `background-position`, and never write `transition: all` or `transition: background` (use
      `background-color`). Colours, borders and shadows may change on small controls only.
    - `<Collapse>` (grid rows) is the only exception, since what's below must make room.
    - No `backdrop-filter` on anything that stays on screen while scrolling: it's redrawn every frame.
    - Scroll listeners are passive and must not redraw the trip: keep their state in a small component
      (`BottomBar`) or set an attribute directly (`useScrolledMark`). No layout reads in a loop.
    - Judge real frame times on an optimised build; the dev server is several times slower (e2e/README.md).

  Rules: 120–280ms (the tab squash settles by 420ms; opening a trip is a whole-page movement and takes 450ms), exits quicker than entrances, easing `var(--ease)`; nothing animates on first load; reduced motion must still
  work (the global CSS block handles CSS; JS timers must not depend on `transitionend`); never
  block taps while animating. Data arriving from other phones doesn't need an animation.
  Before finishing UI work, add the new element to `e2e/motion.cjs`, which checks that things
  open and close gradually, and run it together with `e2e/layout-shift.cjs` and `e2e/fps.cjs`.
- **Page transitions** use the View Transitions API (plain switch where unsupported). The app bar,
  tab bar, FAB and sidebar have a `view-transition-name`, so they stay put; keep names unique on
  screen.
- **No layout shifts** (`e2e/layout-shift.cjs` measures them): `TripSkeleton` must match the loaded
  page's sizes; the trip waits for its first entries snapshot (max 2.5s) so "₹0" never flashes;
  things that appear late must not push content (the offline note replaces the "3 people" line, the
  install card is last on the home page, below the first screen, the split help is below the list). Fonts are preloaded in
  `index.html`, with a size-matched Arial fallback; `scrollbar-gutter: stable` keeps the width.
- Font: Plus Jakarta Sans (variable), self-hosted via `@fontsource-variable/plus-jakarta-sans` and
  precached by the service worker (`woff2` in `globPatterns`). The ₹ glyph lives in its latin-ext
  subset. The slashed 0 comes from `src/fonts/zero.woff2`, a font with only that character, first in
  `--font` (the font has no `zero` feature, so `font-variant-numeric: slashed-zero` does nothing).
  `scripts/make-zero.py` rebuilds it. Fonts must stay separate files (`assetsInlineLimit: 0`): the CSP
  blocks inlined ones. Icons: `lucide-react`.
- **Adaptive layout (Material 3 breakpoints)**, all in the "Adaptive layout" block of `styles.css`:
  - compact < 600 and medium 600–839: one pane; the `<aside class="sidebar">` uses
    `display: contents`, so only the fixed bottom bar (`BottomBar.jsx`) shows: the tabs, with a strip
    above them holding your balance (tap = Balances) and a round Add button, on every tab.
    **Scrolling down folds it into one row** (current tab · balance · Add); scrolling up a little, a new
    tab or tapping the tab icon opens it. The strip and Add only show once there's an expense;
    view-only visitors get no Add button.
    The tabs are 64px (`--nav-h`) so icon + label keep 8px above and below inside the highlight;
    sideways (height < 520) it's 52px with the icon beside the label, Add next to it, no strip, no folding.
  - expanded ≥ 840: the sidebar is a sticky left column (trip, "You are…" + balance, vertical nav,
    Add expense, Invite); the app bar is hidden; `useMedia('(min-width: 840px)')` keeps the Add
    button on every tab there.
    The page's bottom padding must not exceed the sidebar's bottom gap, or the end of the page
    pushes the sidebar up. Sideways (height < 520) the sidebar scrolls on its own
    when it's too tall, so Expenses also has a floating Add button (`.fab-float`).
  - large ≥ 1200: Expenses is two panes (list + sticky people column); Balances and People use
    two columns.
  - The installed app rotates (no `orientation` in the manifest; it was locked to portrait before).
    `body` has side safe-area padding for the notch; fixed elements at a side need their own.
  - short windows (height < 520, phones in landscape): slim chrome; with the sidebar showing, the
    balance card is hidden (the sidebar already shows total and your balance).
  - `(hover: none)` removes sticky hover highlights; `(pointer: coarse)` enlarges small buttons.
  - The big balance card only appears on the Expenses tab (Balances has "Your balance").
  - One real `<h1>` per page: the sidebar title is `role="heading"`, not a second h1.
  - `node e2e/responsive.cjs` checks overflow at 320/390/768/1280.
- Trip screen: sticky app bar (phones), gradient balance card, folding bottom bar with Add. Forms are sheets; "Paid by", From and To are avatar chips
  (`.payer-chip[data-name]`), not selects.
- E2E helpers in `e2e/helpers.cjs`: `autoConfirm(page)` auto-taps confirm sheets (the in-app
  replacement for `page.on('dialog', accept)`), `payerChip(name)` selects a payer.

## Working conventions

- **New UI must animate in and out** (see the MANDATORY rule under "UI").
- Test against the emulator, never production data. Check new UI at 320px and in dark mode
  (`node e2e/responsive.cjs` catches overflow).
- Run `npm test` and `npm run e2e` before deploying; deploy with `npm run deploy` after
  `npx firebase login` (the account that owns `splitter-61a04`).
- Commit to `staging`, never straight to `main` (see "Staging").
