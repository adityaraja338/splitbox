// E2E check (Playwright). See e2e/README.md for how to run it.
// Exact/Shares splits: typed values stay fixed, everyone else adjusts, across save and reopen.
const { payerChip } = require('./helpers.cjs');
const path = require('path');
const SHOTS = path.join(__dirname, 'screenshots') + '/';
require('fs').mkdirSync(SHOTS, { recursive: true });
const { chromium } = require('playwright');
const BASE = process.env.E2E_BASE || 'http://127.0.0.1:5173';

(async () => {
  const br = await chromium.launch();
  const errs = [];
  const p = await (await br.newContext({ viewport: { width: 400, height: 1000 } })).newPage();
  p.on('pageerror', (e) => errs.push(e.message));

  const field = (n, kind) => `input[aria-label="${n}'s ${kind}"]`;
  const read = (kind) => Promise.all(['Asha', 'Ravi', 'Meera'].map((n) => p.inputValue(field(n, kind))));
  const expect = async (label, kind, want) => {
    const got = await read(kind);
    const ok = got.join() === want.join();
    console.log(ok ? 'ok  ' : 'FAIL', label, got.join(' / '), ok ? '' : `(wanted ${want.join(' / ')})`);
    if (!ok) process.exitCode = 1;
  };
  const tab = (t) => p.click(`.segmented >> text=${t}`);
  const save = async () => { await p.click('.modal-foot >> text=Save'); await p.waitForSelector('.modal', { state: 'detached' }); };
  const open = async () => { await p.click('.list-item:has-text("Hotel")'); await p.waitForSelector('.split-list'); };

  await p.goto(BASE);
  await p.fill('input[aria-label="Trip name"]', 'Split test');
  await p.press('input[aria-label="Trip name"]', 'Enter');
  await p.fill('input[aria-label="Your name"]', 'Asha');
  await p.fill('input[aria-label="Person 2"]', 'Ravi');
  await p.click('.people-rows li:not(.closing):last-child .pn'); await p.keyboard.type('Meera');
  await p.click('text=Start the trip');
  await p.waitForSelector(':is(.me-chip, .side-me):has-text("Asha") >> visible=true');
  await p.click('text=Add the first expense');
  await p.fill('.modal input[aria-label="Amount"]', '900');
  await p.fill('input[placeholder="Dinner, taxi, hotel…"]', 'Hotel');
  await p.click(payerChip('Asha'));

  await tab('Exact');
  await expect('exact starts equal', 'amount', ['300', '300', '300']);
  await p.fill(field('Asha', 'amount'), '100');
  await expect('person 1 typed', 'amount', ['100', '400', '400']);
  await p.fill(field('Ravi', 'amount'), '300');
  await expect('person 2 typed, person 3 fills in', 'amount', ['100', '300', '500']);
  await p.screenshot({ path: SHOTS + 'split-exact.png' });
  await p.click(field('Meera', 'amount')); await p.keyboard.type('500');
  if (!(await p.$('button[aria-label^="Unlock Meera"]'))) { console.log('FAIL typing the shown value should lock it'); process.exitCode = 1; }
  await p.click('button[aria-label^="Unlock Meera"]');
  await tab('Shares');
  await expect('shares not affected by exact', 'percentage', ['33.33', '33.33', '33.33']);
  await tab('Exact');
  await p.click('.modal-foot >> text=Add');
  await p.waitForSelector('.list-item:has-text("Hotel")');
  await p.waitForTimeout(800);
  await p.reload(); await p.waitForSelector('.list-item:has-text("Hotel")');

  await open();
  await p.fill(field('Asha', 'amount'), '200');
  await expect('reopened: only person 3 moves', 'amount', ['200', '300', '400']);
  await p.fill('.modal input[aria-label="Amount"]', '1200');
  await expect('total changed: only person 3 moves', 'amount', ['200', '300', '700']);
  await save(); await open();
  await expect('saved and reopened', 'amount', ['200', '300', '700']);

  // Emptying a field and leaving it, or tapping a lock, makes that person automatic
  await p.fill(field('Ravi', 'amount'), '');
  await p.click('input[placeholder="Dinner, taxi, hotel…"]');
  await expect('cleared field is automatic again', 'amount', ['200', '500', '500']);
  await p.click('.split-reset');
  await expect('Reset to equal', 'amount', ['400', '400', '400']);
  await p.click('.modal-foot >> text=Cancel');

  // Saving under another tab resets the exact values
  await open(); await tab('Equal'); await save(); await open(); await tab('Exact');
  await expect('saved as Equal: exact is equal again', 'amount', ['400', '400', '400']);

  await tab('Shares');
  await p.fill(field('Asha', 'percentage'), '50');
  await p.fill(field('Ravi', 'percentage'), '20');
  await expect('percent fills to 100', 'percentage', ['50', '20', '30']);
  await p.screenshot({ path: SHOTS + 'split-shares.png' });
  await save(); await open();
  await p.fill(field('Asha', 'percentage'), '40');
  await expect('percent reopened: only person 3 moves', 'percentage', ['40', '20', '40']);
  await p.fill(field('Meera', 'percentage'), '10');
  await p.click('.modal-foot >> text=Save');
  const msg = await p.textContent('.modal .error');
  if (!/30% isn't assigned/.test(msg)) { console.log('FAIL message', msg); process.exitCode = 1; }
  await p.click('button[aria-label^="Unlock Ravi"]');
  await expect('unlocking one person fills the gap', 'percentage', ['40', '50', '10']);
  await save();
  await p.waitForSelector('.list-item:has-text("by percentage"):has-text("₹720")');

  console.log('ERRORS', errs);
  await br.close();
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
