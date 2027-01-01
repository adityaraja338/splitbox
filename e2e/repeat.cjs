// E2E check (Playwright). See e2e/README.md for how to run it.
// Repeating expenses: start one, it's added when due (once, however many phones), copies the latest, a deleted one
// stays deleted, stopping works, and a phone with a wrong clock can't add ahead of time.
const { chromium } = require('playwright');
const { autoConfirm, openTab } = require('./helpers.cjs');
const BASE = process.env.E2E_BASE || 'http://127.0.0.1:5173';
const DAY = 86400000;

(async () => {
  const br = await chromium.launch();
  const errs = [];
  // `days`: how far this phone's clock is from now
  const open = async (days = 0, width = 390) => {
    const ctx = await br.newContext({ viewport: { width, height: 844 } });
    const p = await ctx.newPage();
    p.setDefaultTimeout(10000);
    p.on('pageerror', (e) => errs.push(e.message));
    await autoConfirm(p);
    if (days) await p.clock.setFixedTime(Date.now() + days * DAY);
    return p;
  };
  const ok = (label, good, got = '') => {
    console.log(good ? 'ok  ' : 'FAIL', label, good ? '' : JSON.stringify(got));
    if (!good) process.exitCode = 1;
  };
  const closed = (p) => p.waitForSelector('.modal', { state: 'detached' });
  const reads = async (label, p, sel, re) => {
    let got = '';
    for (let i = 0; i < 40; i++) {
      got = (await p.$(sel)) ? (await p.innerText(sel).catch(() => '')).replace(/\s+/g, ' ') : '';
      if (re.test(got)) return ok(label, true);
      await p.waitForTimeout(200);
    }
    return ok(label, false, got);
  };
  const count = async (label, p, n) => {
    await p.waitForFunction((want) => document.querySelectorAll('.expense-row').length === want, n).catch(() => {});
    await p.waitForTimeout(1600); // long enough for one too many
    const got = await p.locator('.expense-row').count();
    ok(label, got === n, got);
  };
  const visit = async (p, who) => { await p.goto(`${BASE}/t/${code}`); await p.click(`.pick:has-text("${who}")`); await closed(p); };
  const repeat = async (p, label) => { await p.click('.repeat-btn'); await p.click(`.repeat-chips >> text=${label}`); };
  const save = async (p) => { await p.click('.modal-foot .primary'); await closed(p); };

  // Three weeks ago: rent, every 2 weeks, so one is due by now
  const past = await open(-20);
  await past.goto(BASE);
  await past.fill('input[aria-label="Trip name"]', 'Flat 4B');
  await past.press('input[aria-label="Trip name"]', 'Enter');
  await past.fill('input[aria-label="Your name"]', 'Asha');
  await past.fill('input[aria-label="Person 2"]', 'Ravi');
  await past.click('text=Start the trip');
  await past.waitForSelector(':is(.me-chip, .side-me):has-text("Asha") >> visible=true');
  const code = past.url().split('/t/')[1];
  await past.click('button:has-text("Add the first expense")');
  await past.fill('.modal input[aria-label="Amount"]', '9000');
  await past.fill('#exp-title', 'Rent');
  await repeat(past, 'Every 2 weeks');
  await reads('says when the next one is', past, '.repeat-note', /copying the latest one\. Next: \d+ \w+|Next: \w+ \d+/);
  await save(past);
  await count('only the first one so far', past, 1);
  ok('marked as repeating', await past.locator('.expense-row .repeat-icon').count() === 1);
  await past.click('.expense-row');
  await past.fill('.modal input[aria-label="Amount"]', '9500');
  await save(past);
  await past.waitForTimeout(500);
  await past.context().close();

  // Two phones open it at the same moment
  const [a, b] = [await open(), await open(0, 320)];
  await Promise.all([visit(a, 'Asha'), visit(b, 'Ravi')]);
  await count('the one that was due is added once', a, 2);
  await count('and the other phone agrees', b, 2);
  await reads('with the changed amount', a, '.expense-row >> nth=0', /Rent.*₹9,500/);
  await a.click('.expense-row >> nth=0');
  await reads('says it was added automatically', a, '.modal .audit', /Added automatically/);
  ok('knows it repeats', /Every 2 weeks/.test(await a.innerText('.repeat-btn')));
  await a.click('.modal-foot >> text=Cancel'); await closed(a);

  await openTab(b, 'People');
  await reads('listed on the People tab', b, '.repeat-card', /Rent Every 2 weeks · next .* ₹9,500/);
  ok('fits 320px', await b.evaluate(() => document.documentElement.scrollWidth <= innerWidth));

  // Deleted stays deleted
  await a.click('.expense-row >> nth=0');
  await a.click('.modal-foot .danger'); await closed(a);
  await count('deleted', a, 1);
  await a.reload();
  await a.waitForSelector('.expense-row');
  await count('and not added again', a, 1);

  // A phone set 60 days ahead wants to add several more; the server refuses
  const fast = await open(60);
  await visit(fast, 'Ravi');
  await count('a wrong clock can\'t add ahead of time', fast, 1);
  await fast.context().close();

  // Stop from the People tab, then check nothing comes back
  await b.click('.repeat-card .cat-row');
  await repeat(b, 'Never');
  await save(b);
  await b.waitForSelector('.repeat-card', { state: 'detached' });
  ok('stopping it empties the list', true);
  await reads('the other phone sees it stopped', a, '.expense-row', /Rent/);
  await a.waitForSelector('.repeat-icon', { state: 'detached' });

  // Turning it on for an old expense only looks ahead
  await a.click('.expense-row');
  await repeat(a, 'Every week');
  await save(a);
  await count('turning it on adds nothing for the past', a, 1);

  ok('no page errors', !errs.length, errs);
  await br.close();
})().catch((e) => { console.error('FAIL', e.message); process.exit(1); });
