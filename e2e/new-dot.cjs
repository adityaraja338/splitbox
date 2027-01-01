// E2E check (Playwright). See e2e/README.md for how to run it.
// Dots on expenses other devices added or edited since this one last looked.
const { autoConfirm } = require('./helpers.cjs');
const { chromium } = require('playwright');
const path = require('path');
const S = path.join(__dirname, 'screenshots') + '/';
require('fs').mkdirSync(S, { recursive: true });
const BASE = process.env.E2E_BASE || 'http://127.0.0.1:5173';

(async () => {
  const br = await chromium.launch();
  const errs = [];
  const mk = async () => {
    const p = await (await br.newContext({ viewport: { width: 400, height: 860 } })).newPage();
    p.on('pageerror', (e) => errs.push(e.message));
    await autoConfirm(p);
    return p;
  };
  const add = async (p, title, amt) => {
    await p.click((await p.$('.fab')) ? '.fab' : 'text=Add the first expense');
    await p.fill('.modal input[aria-label="Amount"]', amt);
    await p.fill('input[placeholder="Dinner, taxi, hotel…"]', title);
    await p.click('.modal-foot >> text=Add');
    await p.waitForSelector(`.expense-row:has-text("${title}")`);
  };
  const expect = async (p, label, want) => {
    await p.waitForTimeout(700);
    const got = (await p.$$eval('.expense-row', (r) => r.filter((x) => x.querySelector('.new-dot'))
      .map((x) => `${x.querySelector('.title-line').textContent}:${x.querySelector('.new-dot').getAttribute('aria-label')}`))).sort().join();
    console.log(got === want ? 'ok  ' : 'FAIL', label, `[${got}]`);
    if (got !== want) process.exitCode = 1;
  };
  const tabDot = async (p, want, label) => {
    await p.waitForTimeout(700);
    const got = Boolean(await p.$('.tabs .new-dot'));
    console.log(got === want ? 'ok  ' : 'FAIL', label);
    if (got !== want) process.exitCode = 1;
  };
  const reload = async (p) => { await p.reload(); await p.waitForSelector('.expense-row'); };

  const a = await mk();
  await a.goto(BASE);
  await a.fill('input[aria-label="Trip name"]', 'Dot trip');
  await a.press('input[aria-label="Trip name"]', 'Enter');
  await a.fill('input[aria-label="Your name"]', 'Asha');
  await a.fill('input[aria-label="Person 2"]', 'Ravi');
  await a.click('text=Start the trip');
  await a.waitForSelector(':is(.me-chip, .side-me):has-text("Asha") >> visible=true');
  await add(a, 'Hotel', '900');
  await add(a, 'Cab', '300');
  await expect(a, 'own expenses have no dot', '');

  const b = await mk();
  await b.goto(a.url());
  await b.click('.pick:has-text("Ravi")');
  await b.waitForSelector('.expense-row:has-text("Cab")');
  await expect(b, 'first visit: no dots', '');

  await add(b, 'Lunch', '200');
  await a.waitForSelector('.expense-row:has-text("Lunch")');
  await expect(a, 'arrives while looking', 'Lunch:New');
  await expect(b, 'not for the person who added it', '');
  await reload(a);
  await expect(a, 'next visit: seen', '');

  // While A is away: one new, one edited
  const url = a.url();
  await a.goto('about:blank');
  await add(b, 'Fuel', '500');
  await b.click('.expense-row:has-text("Hotel")');
  await b.fill('.modal input[aria-label="Amount"]', '950');
  await b.click('.modal-foot >> text=Save');
  await b.waitForTimeout(1000);
  await a.goto(url);
  await a.waitForSelector('.expense-row:has-text("Fuel")');
  await expect(a, 'back: new and edited', 'Fuel:New,Hotel:Edited');
  await a.screenshot({ path: S + 'new-dot.png' });
  await a.click('.expense-row:has-text("Fuel")');
  await a.click('.modal-foot >> text=Cancel');
  await expect(a, 'opening one clears it', 'Hotel:Edited');

  // On another tab: the Expenses tab gets a dot, until it's looked at
  await a.click('.tabs >> text=Balances');
  await tabDot(a, false, 'no tab dot for what was already seen');
  await add(b, 'Chai', '40');
  await tabDot(a, true, 'tab dot when something arrives');
  await a.screenshot({ path: S + 'new-dot-tab.png' });
  await a.click('.tabs >> text=Expenses');
  await tabDot(a, false, 'tab dot gone after looking');
  await expect(a, 'and the row has it', 'Chai:New,Hotel:Edited');
  await reload(a);
  await expect(a, 'next visit: all seen', '');

  console.log('ERRORS', errs);
  await br.close();
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
