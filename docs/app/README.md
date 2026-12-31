# The Android and iPhone app: plan and designs

**Status (31 Dec 2026): 15 screens designed, no app code yet. Paused while optional Google login is planned
([google-login.md](../google-login.md)).** Ask the owner before starting the app.

The owner wants a full native app, **not the website in a wrapper**: Android first, iPhone probably later.

## Decisions

- **React Native with Expo:** one app for both phones, and it can reuse the pure files (`logic.js`, `split.js`, `bill.js`,
  `order.js`, …) with their tests. Expo can build the iPhone version in the cloud, without a Mac.
- **Same trips as the website:** same Firestore data and rules, so people with and without the app share a trip.
- Same scope: splitting only, no payments, free, no login needed.
- The website keeps its look for now. Bringing the new look to it was offered, not decided.

## Steps

1. Design the screens. Done; the owner's final OK is still open.
2. A small Android version on the **test site's** data: open a trip, add an expense, see who owes whom. It includes the
   real tearing and sliding movements. Needs a free Expo account.
3. Everything else, then the Play Store's closed test.
4. Launch on Android, then iPhone.

## Before launch

- **Play Store:** the $25 fee is once per developer account, not per app. Personal accounts made after 13 Nov 2023 need
  12 testers, opted in for 14 days in a row, for each new app. **Apple:** $99 a year.
- **App Check is enforced**, so the app must be registered there (Play Integrity on Android, App Attest on iPhone), or
  every request gets 403.
- A privacy policy page (Google login needs one too), store texts and pictures.
- Check each store's current rules again at that point.

## The design

**The whole app is one bill**: a mint background, torn bills with zigzag edges, dashed lines like on a receipt, and the two
halves from the logo looking over the edge.

- Colours, light: background `#c9ede2`, bill `#0b6153`, second bill `#10806d`, receipts white, text and main button
  `#06332c`, highlight `#5eead4`, owed to you `#0a6e42`, you owe `#b3261e`. Dark: background `#0d463c`, bill `#128270`,
  receipts `#06291f`, main button `#5eead4` (last picture of the second row).
- Plus Jakarta Sans with the slashed zero, as on the website.
- **Paying someone back = tearing off the stub** ("Got it" / "Paid").
- The bar at the bottom is the website's: a rounded bar with three tabs and a round Add button. It has no balance strip,
  since the bill shows your balance. Scrolling down folds it into tab · balance · Add, as on the website.
- **Every block needs a label.** An earlier People screen showed costs as big plain blocks; it looked broken.
- The same motion rules as the website (see "UI" in `CLAUDE.md`).

![Your trips, the bill, adding an expense, who owes whom, people and costs, all settled, the bill in dark mode](screens-1.png)

![Starting a trip, exact amounts, split by item, one expense, inviting, the common pot, trip settings, the bill scrolled](screens-2.png)

| Screen | What's on it |
| --- | --- |
| Your trips | All trips as a pile of torn bills; start a new one, or join with a code |
| The bill | Your balance, then the expenses by day |
| Add an expense | Title, amount, who paid, when, split, with its own number keys (+ − × ÷) |
| Who owes whom | One ticket per payment with a stub to tear off, then everyone's balance |
| People and costs | Total, what each person paid and their share, spending by category |
| All settled | The two halves back together, and "Share the final bill" |
| Start a trip | Trip name, names and currency on one bill |
| Exact amounts | Typed amounts stay (lock), the others share the rest |
| Split by item | Tap who had each thing; tax and tip are shared in proportion |
| One expense | Shares, what changed and by whom, edit, delete |
| Invite friends | Can edit / View only, QR code, trip code, send a link |
| The common pot | What's left, who put money in, what it paid for |
| Trip settings | Name, currency, budget, fewer payments, pot, repeating, shared balances, deleted |
| The bill, scrolled | The folded bar |

**Not drawn yet**, to be designed with each part: search, splitting by shares, several payers, date picker, currency list,
view-only trips, import from Splitwise, signing in.

The editable originals are the owner's private canvas "Splitbox app screens" on claude.ai.
