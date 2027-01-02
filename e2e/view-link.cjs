// E2E check (Playwright). See e2e/README.md for how to run it.
// View-only link: viewers see live data but can't change anything, not even by calling the database
// directly, and can't find the trip code. Turning the link off cuts them off.
const { chromium } = require('playwright');
const { autoConfirm, openTab } = require('./helpers.cjs');
const BASE = process.env.E2E_BASE || 'http://127.0.0.1:5173';
// Same as the app's, or the rules would refuse the forged writes just for being an older format
const VERSION = require('fs').readFileSync(`${__dirname}/../src/view.js`, 'utf8').match(/VIEW_VERSION = (\d+)/)[1];
const DB = 'http://127.0.0.1:8080/v1/projects/demo-splitter/databases/(default)/documents';
const AUTH = 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=x';

(async () => {
  const br = await chromium.launch();
  const errs = [];
  const open = async () => {
    const ctx = await br.newContext({ viewport: { width: 390, height: 844 }, permissions: ['clipboard-read', 'clipboard-write'] });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errs.push(e.message));
    await autoConfirm(p);
    return p;
  };
  const ok = (label, good, got = '') => {
    console.log(good ? 'ok  ' : 'FAIL', label, good ? '' : JSON.stringify(got));
    if (!good) process.exitCode = 1;
  };
  const sees = (p, sel) => p.waitForSelector(sel, { timeout: 12000 }).then(() => true, () => false);
  const tab = (p, t) => openTab(p, t);
  const add = async (p, amount, title) => {
    await p.click('.fab, button:has-text("Add the first expense")'); // waits for whichever shows
    await p.fill('.modal input[aria-label="Amount"]', amount);
    await p.fill('#exp-title', title);
    await p.click('.modal-foot >> text=Add');
    await p.waitForSelector('.modal', { state: 'detached' });
  };

  const a = await open();
  await a.goto(BASE);
  await a.fill('input[aria-label="Trip name"]', 'Shared trip');
  await a.press('input[aria-label="Trip name"]', 'Enter');
  await a.fill('input[aria-label="Your name"]', 'Asha');
  await a.fill('input[aria-label="Person 2"]', 'Ravi');
  await a.click('text=Start the trip');
  await a.waitForSelector(':is(.me-chip, .side-me):has-text("Asha") >> visible=true');
  await add(a, '900', 'Hotel');
  const code = a.url().split('/t/')[1];
  await tab(a, 'People');
  await a.click('text=Create link');
  await a.click('.view-box >> text=Copy link');
  const link = await a.evaluate(() => navigator.clipboard.readText());
  const id = link.split('/v/')[1];
  ok('the link has its own id, not the trip code', /^[2-9A-Z]{16}$/.test(id) && !link.includes(code), link);
  await a.waitForTimeout(800);

  const v = await open();
  await v.goto(link);
  ok('a viewer sees the trip', await sees(v, '.expense-row:has-text("Hotel")'));
  const badges = await v.$$eval('.view-badge', (x) => x.filter((e) => e.getClientRects().length).length);
  ok('one "View only" badge', badges === 1, badges);
  const controls = '.fab, .invite-btn, .strip-add, .row-actions, .card-foot, .add-name, .code-box';
  for (const t of ['Expenses', 'Balances', 'People']) {
    await tab(v, t);
    await v.waitForTimeout(450);
    const found = await v.$$eval(controls, (x) => x.filter((e) => e.getClientRects().length).map((e) => e.className));
    ok(`nothing to edit on ${t}`, found.length === 0, found);
  }
  ok('the page never contains the trip code', !(await v.content()).includes(code));
  await tab(v, 'Expenses');
  await v.click('.expense-row');
  ok('a tap shows the details', (await sees(v, '.entry-details')) && /₹450/.test(await v.innerText('.entry-details')) && !(await v.$('.modal input')));
  await v.click('.modal button[aria-label="Close"]');

  await tab(a, 'Expenses');
  await add(a, '300', 'Taxi');
  ok('new expenses reach the viewer', await sees(v, '.expense-row:has-text("Taxi")'));
  // Edited by another phone, from the same trip code
  const b = await open();
  await b.goto(`${BASE}/t/${code}`);
  await b.click('.pick:has-text("Ravi")');
  await add(b, '100', 'Chai');
  ok('and those added on another phone', await sees(v, '.expense-row:has-text("Chai")'));
  await a.click('.expense-row:has-text("Taxi")');
  await a.click('.modal-foot >> text=Delete');
  ok('deleted expenses disappear for the viewer', await v.waitForSelector('.expense-row:has-text("Taxi")', { state: 'detached', timeout: 12000 }).then(() => true, () => false));

  // Someone with only the view link, talking to the database directly
  const { idToken, localId } = await (await fetch(AUTH, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"returnSecureToken":true}' })).json();
  const call = async (method, path, fields) => (await fetch(`${DB}${path}`, {
    method, headers: { Authorization: `Bearer ${idToken}`, 'Content-Type': 'application/json' }, body: fields && JSON.stringify({ fields }),
  })).status;
  const commit = async (...writes) => (await fetch(`${DB}:commit`, {
    method: 'POST', headers: { Authorization: `Bearer ${idToken}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ writes }),
  })).status;
  const name = (path) => `projects/demo-splitter/databases/(default)/documents${path}`;
  const key = (c) => ({ update: { name: name(`/views/${id}/keys/${localId}`), fields: { code: { stringValue: c } } } });
  const fake = {
    update: { name: name(`/views/${id}`), fields: { data: { stringValue: '{}' }, v: { integerValue: VERSION } } },
    updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
  };
  ok('direct: can read the copy', (await call('GET', `/views/${id}`)) === 200);
  ok('direct: the copy does not contain the code', !(await (await fetch(`${DB}/views/${id}`)).text()).includes(code));
  ok('direct: cannot change the copy', (await commit(fake)) === 403);
  ok('direct: cannot change it with a wrong code', (await commit(key('ABCDEFGH23'), fake)) === 403);
  ok('direct: cannot delete it', (await call('DELETE', `/views/${id}`)) === 403);
  ok('direct: cannot list links', (await call('GET', '/views')) === 403);
  ok('direct: cannot read or list the keys', (await call('GET', `/views/${id}/keys`)) === 403 && (await call('GET', `/views/${id}/keys/${localId}`)) === 403);
  ok('direct: cannot write into the trip through the link', (await commit({ update: { name: name(`/trips/${id}/entries/x`), fields: {} } })) === 403);
  // The refusals above must come from the rules, not from a badly formed request
  ok('control: the same write works for someone with the trip code', (await commit(key(code), fake)) === 200);

  // That wrote rubbish into the copy: an open trip notices and repairs it
  await v.waitForTimeout(6500);
  ok('an open trip repairs the copy', await sees(v, '.expense-row:has-text("Hotel")'));

  await v.goto(BASE);
  ok('recent trips mark it as view only', /View only/.test(await v.innerText('.wall')) && !(await v.innerText('.wall')).includes(id));
  await v.fill('input[aria-label="Trip code or link"]', link);
  await v.click('.join-row button');
  ok('a pasted view link opens', await sees(v, '.appbar .view-badge'));

  await tab(a, 'People');
  await a.click('.view-off');
  ok('turning it off cuts the viewer off', await sees(v, 'text=This link doesn\'t work'));
  ok('and the copy is gone', (await call('GET', `/views/${id}`)) === 404);
  await a.waitForTimeout(500);
  await a.click('text=Create link');
  await a.click('.view-box >> text=Copy link');
  ok('a new link is a different one', !(await a.evaluate(() => navigator.clipboard.readText())).includes(id));
  console.log('ERRORS', errs);
  await br.close();
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
