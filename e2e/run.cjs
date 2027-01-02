// Runs the browser E2E checks one after another. Needs the Firestore emulator and the dev server
// running (see e2e/README.md). Exits non-zero if any check fails or reports page errors.
const { spawnSync } = require('child_process');
const path = require('path');

const SUITE = [
  'core-flows.cjs', // create/join trip, all split types, edits sync, settle up, people
  'home.cjs', // the bill lifts with many names, remove + retype, your trips on phones, code field hides, back button
  'new-trip-people.cjs', // people rows on the start page, quick-add strip
  'balances.cjs', // your balance card, simplify toggle, I paid / Got it
  'people-tab.cjs', // cost per person + total, edit mode
  'budget.cjs', // set, change, remove + undo, over budget, other phones, view-only, bad values refused
  'pot.cjs', // common pot: start, pay all or part from it, top up, undo, give back, view-only
  'categories.cjs', // guessed and picked categories, totals, tap to filter
  'deleted.cjs', // soft delete, Recently deleted + restore, audit line
  'new-dot.cjs', // dots on what others added or edited since the last visit
  'search-export.cjs', // search + filters, PDF and Excel files
  'undo-share.cjs', // Undo on delete / mark paid (also offline), Share summary
  'split.cjs', // exact/percent: typed values stay fixed, the rest adjust, across save + reopen
  'items.cjs', // splitting a bill by item: tax in proportion, total follows the items, history, view-only
  'drag-ends.cjs', // dragging above the newest day and below the oldest
  'drag.cjs', // hold and drag expenses: order, dates, the week strip for long gaps, touch and mouse
  'qr.cjs', // invite by QR code: a scanner reads the right link, on light, dark and small screens
  'import.cjs', // a Splitwise export becomes a trip: preview, currencies, bad files, long histories
  'repeat.cjs', // repeating expenses: added once when due, copy the latest, stop, wrong clocks
  'sums.cjs', // 450+120 in amount fields, + − × ÷ keys under the focused amount
  'payers.cjs', // several people paying one expense
  'view-link.cjs', // view-only link: live, read-only (also against direct database calls), can be turned off
  'history.cjs', // edit history + restore, forged records refused, Invite asks which link
  'start.cjs', // starting a trip: every way it can fail
  'join.cjs', // opening a trip by its code: the loader, and every way it can fail
  'wall.cjs', // "Your trips" on a computer: picture bills, totals, the breeze, taking trips off
  'things.cjs', // the small world on the home page on a computer, and the plane that takes off
  'how.cjs', // How it works on its own page: the links to it, the bill that fills in, back with what was typed
  'account.cjs', // optional Google login: trips on another device, privacy, signing out, deleting the account
  'shared.cjs', // couples and families with one shared balance
  'motion.cjs', // panels, details and messages open AND close gradually
  'fps.cjs', // the 60 fps rule: only cheap properties animate; the bottom bar folds and opens
  'layout-shift.cjs', // nothing jumps while loading, changing tabs or opening sheets
  'quick-edit.cjs', // edits right after adding / while offline still sync
  'back-button.cjs', // phone back closes add/edit forms instead of leaving the trip
  'big-group.cjs', // 12-person trip: per-person list, show all, simplify hint
  'offline.cjs', // "Can't reach the server" state, offline banner, recovery
  'responsive.cjs', // no horizontal overflow at 320/390/768/1280 on every screen
];

let failed = 0;
for (const file of SUITE) {
  process.stdout.write(`▶ ${file} … `);
  const r = spawnSync(process.execPath, [path.join(__dirname, file)], { encoding: 'utf8', timeout: 5 * 60 * 1000 });
  const out = `${r.stdout || ''}${r.stderr || ''}`;
  const pageErrors = /ERRORS:? \[\s*[^\]\s]/.test(out); // "ERRORS []" means clean
  const overflow = /OVERFLOW/.test(out);
  if (r.status !== 0 || pageErrors || overflow) {
    failed++;
    console.log('FAILED');
    console.log(out.split('\n').map((l) => '    ' + l).join('\n'));
  } else {
    console.log('ok');
  }
}
console.log(failed ? `\n${failed} check(s) failed` : '\nAll E2E checks passed');
process.exit(failed ? 1 : 0);
