// E2E check (Playwright). See e2e/README.md for how to run it.
// Trip budget: set, change, remove (with Undo), over budget, other phones, view-only visitors.
const { chromium } = require('playwright');
const { autoConfirm, openTab } = require('./helpers.cjs');
const BASE = process.env.E2E_BASE || 'http://127.0.0.1:5173';

(async () => {
  const br = await chromium.launch();
  const errs = [];
  const open = async (width = 390) => {
    const p = await (await br.newContext({ viewport: { width, height: 844 }, permissions: ['clipboard-read', 'clipboard-write'] })).newPage();
    p.on('pageerror', (e) => errs.push(e.message));
    await autoConfirm(p);
    await p.addInitScript(() => {
      const look = () => {
        const s = document.querySelector('.skel-hero');
        if (s) window.__skel = s.offsetHeight;
        if (!document.querySelector('.hero-card')) requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    });
    return p;
  };
  const ok = (label, good, got = '') => {
    console.log(good ? 'ok  ' : 'FAIL', label, good ? '' : JSON.stringify(got));
    if (!good) process.exitCode = 1;
  };
  const sees = (p, sel) => p.waitForSelector(sel, { timeout: 12000 }).then(() => true, () => false);
  // Loading screen and card must be equally tall, or the page jumps when the trip arrives
  const heights = async (p) => {
    await p.reload();
    await p.waitForSelector('.hero-card');
    return [await p.evaluate(() => window.__skel), await p.$eval('.hero-card', (e) => e.offsetHeight)];
  };
  const field = '.budget-form input';
  const save = '.budget-form button';

  const a = await open();
  await a.goto(BASE);
  await a.fill('input[aria-label="Trip name"]', 'Budget trip');
  await a.press('input[aria-label="Trip name"]', 'Enter');
  await a.fill('input[aria-label="Your name"]', 'Asha');
  await a.fill('input[aria-label="Person 2"]', 'Ravi');
  await a.click('text=Start the trip');
  await a.waitForSelector(':is(.me-chip, .side-me):has-text("Asha") >> visible=true');
  const add = async (title, amount) => {
    await openTab(a, 'Expenses');
    await a.click('.fab, button:has-text("Add the first expense")');
    await a.fill('.modal input[aria-label="Amount"]', amount);
    await a.fill('#exp-title', title);
    await a.click('.modal-foot >> text=Add');
    await a.waitForSelector('.modal', { state: 'detached' });
  };
  await add('Hotel', '3000');
  const plain = await heights(a);
  ok('loading screen as tall as the card', Math.abs(plain[0] - plain[1]) <= 1, plain);
  ok('no budget: nothing about one on the card', !(await a.$('.hero-budget')));

  await openTab(a, 'People');
  ok('Save is off until something changes', await a.isDisabled(save));
  await a.fill(field, 'abc');
  ok('text is refused with a hint', await sees(a, '.budget-form .error') && await a.isDisabled(save));
  await a.fill(field, '10,000');
  await a.click(save);
  ok('People tab: what is left', await sees(a, '.budget-line:has-text("₹7,000 left")'));
  await openTab(a, 'Expenses');
  ok('card: what is left', await sees(a, '.hero-top:has-text("Left of ₹10,000"):has-text("₹7,000")'));
  const tall = await heights(a);
  ok('…also with a budget, when the card is taller', Math.abs(tall[0] - tall[1]) <= 1 && tall[1] > plain[1], tall);

  const b = await open(320);
  await b.goto(a.url());
  await b.click('.pick:has-text("Ravi")');
  ok('another phone sees it', await sees(b, '.hero-top:has-text("₹7,000")'));

  await openTab(a, 'People');
  await a.click('text=Create link');
  await a.click('.view-box >> text=Copy link');
  const v = await open();
  await v.goto(await a.evaluate(() => navigator.clipboard.readText()));
  ok('view-only visitors see it', await sees(v, '.hero-top:has-text("₹7,000")'));
  await openTab(v, 'People');
  ok('…but can\'t change it', await sees(v, '.budget-line') && !(await v.$('.budget-form')));

  await add('Boat', '9000');
  ok('over budget', await sees(a, '.hero-top:has-text("Over ₹10,000") .over:has-text("₹2,000")'));
  ok('over budget on the other phone', await sees(b, '.hero-top:has-text("Over ₹10,000")'));

  await openTab(b, 'People');
  await b.fill(field, '15000');
  await b.click(save);
  await openTab(a, 'People');
  ok('changed on one phone, updated in the other\'s field', await sees(a, '.budget-line:has-text("₹3,000 left")') && await a.inputValue(field) === '15000');

  await a.fill(field, '');
  ok('emptying it offers Remove', await sees(a, `${save}:has-text("Remove")`));
  await a.click(save);
  await a.waitForSelector('.budget-line', { state: 'detached' });
  await a.click('.toast >> text=Undo');
  ok('Undo brings it back', await sees(a, '.budget-line:has-text("₹3,000 left")') && await a.inputValue(field) === '15000');

  await openTab(a, 'Expenses');
  await a.click('text=Export or share');
  await a.click('.share-row:has-text("Message")');
  await a.waitForSelector('.modal', { state: 'detached' });
  const message = await a.evaluate(() => navigator.clipboard.readText()).then((t) => t.replaceAll('\r\n', '\n')); // Windows' clipboard changes line breaks
  ok('the shared message has it', message.includes('\nBudget: ₹15,000 (₹3,000 left)\n'), message);

  const refused = await a.evaluate(async (code) => {
    const { updateTrip } = await import('/src/api.js');
    const out = [];
    for (const budget of [-5, 0, 1.5, '100', 100000000000]) out.push(await updateTrip(code, { budget }).then(() => budget, (e) => e.code));
    return out;
  }, a.url().split('/t/')[1]);
  ok('the rules refuse bad values', refused.every((c) => c === 'permission-denied'), refused);

  console.log('ERRORS', errs);
  await br.close();
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
