// E2E check (Playwright). See e2e/README.md for how to run it.
// Splitting a bill by item: who had what, tax in proportion, total that follows the items, reopening,
// history, switching modes, search, other phones and the view-only link.
const { chromium } = require('playwright');
const { autoConfirm, payerChip, openTab } = require('./helpers.cjs');
const BASE = process.env.E2E_BASE || 'http://127.0.0.1:5173';

(async () => {
  const br = await chromium.launch();
  const errs = [];
  const open = async (width = 390) => {
    const ctx = await br.newContext({ viewport: { width, height: 844 }, permissions: ['clipboard-read', 'clipboard-write'] });
    const p = await ctx.newPage();
    p.setDefaultTimeout(10000);
    p.on('pageerror', (e) => errs.push(e.message));
    await autoConfirm(p);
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
  const row = (n) => `.bill-items > li:nth-child(${n})`;
  const who = (n, name) => `${row(n)} .bill-face[data-name="${name}"]`;
  const share = (name) => `.modal .split-list li:has-text("${name}")`;

  const a = await open();
  await a.goto(BASE);
  await a.fill('input[aria-label="Trip name"]', 'Bills');
  await a.press('input[aria-label="Trip name"]', 'Enter');
  await a.fill('input[aria-label="Your name"]', 'Asha');
  await a.fill('input[aria-label="Person 2"]', 'Ravi');
  await a.click('.people-rows li:not(.closing):last-child .pn'); await a.fill('input[aria-label="Person 3"]', 'Meera');
  await a.click('text=Start the trip');
  await a.waitForSelector(':is(.me-chip, .side-me):has-text("Asha") >> visible=true');
  const code = a.url().split('/t/')[1];

  await a.click('button:has-text("Add the first expense")');
  await a.fill('#exp-title', 'Dinner');
  await a.click('.segmented >> text=Items');
  await a.click('.modal-foot .primary');
  await reads('needs an item', a, '.modal .error', /Add at least one item/);
  // Keyboard only: Enter goes name → price → next line, and never submits the form
  await a.fill(`${row(1)} input[aria-label="Item name"]`, 'Pizza');
  await a.keyboard.press('Enter');
  await a.keyboard.type('600');
  await a.keyboard.press('Enter');
  await a.waitForSelector(row(2));
  await a.waitForTimeout(350);
  await a.keyboard.type('Beer');
  await a.click('.modal-foot .primary');
  await reads('needs a price', a, '.modal .error', /Add a price for Beer/);
  await a.fill(`${row(2)} .small-input input`, '300');
  await a.click(who(2, 'Ravi'));
  await reads('says who had it', a, row(2), /Ravi$/);
  await reads('and everyone when nobody is picked', a, row(1), /Everyone$/);
  ok('the amount follows the items', (await a.inputValue('input[aria-label="Amount"]')) === '900');
  await reads('each person pays for theirs', a, share('Ravi'), /₹500/);
  await a.fill('input[aria-label="Amount"]', '1080');
  await reads('tax and tip on top', a, '.bill-sum', /Items ₹900 Tax, tip & other ₹180 Shared in proportion/);
  await reads('in proportion (more)', a, share('Ravi'), /₹600/);
  await reads('in proportion (less)', a, share('Meera'), /₹240/);
  await a.fill('input[aria-label="Amount"]', '2000');
  await reads('asks about a big gap', a, '.bill-sum', /Is an item missing/);
  await a.fill('input[aria-label="Amount"]', '810');
  await reads('a discount', a, '.bill-sum', /Discount −₹90/);
  await a.fill('input[aria-label="Amount"]', '1080');
  await a.click(payerChip('Meera'));
  await a.click('.modal-foot .primary'); await closed(a);
  await reads('in the list', a, '.expense-row', /Meera paid · everyone · by item ₹1,080 you owe ₹240/);

  const b = await open(320);
  await b.goto(`${BASE}/t/${code}`);
  await b.click('.pick:has-text("Ravi")');
  await b.click('.expense-row');
  await b.waitForSelector(row(2));
  ok('another phone reopens it as it was (saved on the server)', (await b.inputValue('input[aria-label="Amount"]')) === '1080'
    && (await b.inputValue(`${row(2)} input[aria-label="Item name"]`)) === 'Beer' && (await b.getAttribute(who(2, 'Ravi'), 'aria-pressed')) === 'true'
    && (await b.getAttribute(who(2, 'Asha'), 'aria-pressed')) === 'false');
  ok('fits 320px', await b.evaluate(() => { const m = document.querySelector('.modal-body'); return m.scrollWidth <= m.clientWidth; }));
  await b.click(`${row(2)} [aria-label="Remove Beer"]`);
  await b.fill('input[aria-label="Amount"]', '');
  await b.click('#exp-title');
  ok('emptying the amount follows the items again', (await b.inputValue('input[aria-label="Amount"]')) === '600');
  await b.uncheck(`${share('Meera')} input`);
  await reads('only who was there shares', b, share('Asha'), /₹300/);
  ok('and only they can be picked', !(await b.$(who(1, 'Meera'))));
  await b.click('.modal-foot .primary'); await closed(b);
  await reads('the edit arrives', a, '.expense-row', /2 people · by item ₹600 you owe ₹300/);

  await a.click('.expense-row');
  await a.click('.history-btn');
  await reads('history names the items', a, '.history-list', /Items Pizza ₹600 \(Everyone\), Beer ₹300 \(Ravi\) Pizza ₹600 \(Everyone\)/);
  await a.click('.history-list >> text=Restore'); await closed(a);
  await reads('an earlier bill comes back', a, '.expense-row', /everyone · by item ₹1,080/);
  await a.click('.expense-row');
  await a.waitForSelector(row(2));
  await a.click('.segmented >> text=Equal');
  await a.click('.modal-foot .primary'); await closed(a);
  await reads('back to an equal split', a, '.expense-row', /everyone ₹1,080 you owe ₹360/);
  await a.click('.expense-row');
  ok('leaves no items behind', (await a.getAttribute('.segmented >> text=Equal', 'aria-pressed')) === 'true');
  await a.click('.history-btn');
  await a.click('.history-list li:first-child >> text=Restore'); await closed(a);
  await reads('restored once more', a, '.expense-row', /by item/);

  // A new bill: the total typed nowhere survives a switch to Equal
  await a.click('.fab');
  await a.click('.segmented >> text=Items');
  await a.fill(`${row(1)} .small-input input`, '250');
  await a.click('.segmented >> text=Equal');
  ok('switching keeps the total', (await a.inputValue('input[aria-label="Amount"]')) === '250');
  await a.click('.modal-foot >> text=Cancel'); await closed(a);

  await a.click('.invite-btn');
  await a.click('.invite-list .share-row:has-text("View only")');
  await a.waitForTimeout(1500);
  const link = (await a.evaluate(() => navigator.clipboard.readText())).match(/https?:\S+\/v\/\w+/)?.[0];
  const v = await open(320);
  await v.goto(link || BASE);
  await v.click('.expense-row');
  await reads('viewers see the items', v, '.modal', /Items Pizza Everyone ₹600 Beer Ravi ₹300/i);
  await openTab(b, 'Balances');
  await reads('balances add up', b, '.my-summary', /₹600 to pay in total/);

  ok('no page errors', !errs.length, errs);
  await br.close();
})().catch((e) => { console.error('FAIL', e.message); process.exit(1); });
