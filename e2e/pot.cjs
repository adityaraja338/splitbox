// E2E check (Playwright). See e2e/README.md for how to run it.
// Common pot: start it, pay from it (all or part), what's left, who put in what, getting it back,
// undo, shared balances, the view-only link, and that the rules accept all of it.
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
  const tab = async (p, t) => { await openTab(p, t); await p.waitForTimeout(450); };
  const closed = (p) => p.waitForSelector('.modal', { state: 'detached' });
  // Waits until an element's text matches (syncing and animations take a moment)
  const reads = async (label, p, sel, re) => {
    let got = '';
    for (let i = 0; i < 40; i++) {
      got = (await p.$(sel)) ? (await p.innerText(sel).catch(() => '')).replace(/\s+/g, ' ') : '';
      if (re.test(got)) return ok(label, true);
      await p.waitForTimeout(200);
    }
    return ok(label, false, got);
  };
  const chip = (kind, n) => `.${kind}-chip[data-name="${n}"]`;
  const expense = async (p, amount, title) => {
    await p.click('.fab, button:has-text("Add the first expense")');
    await p.fill('.modal input[aria-label="Amount"]', amount);
    await p.fill('#exp-title', title);
  };
  const submit = async (p) => { await p.click('.modal-foot .primary'); await closed(p); };

  // Started by mistake: Undo removes it completely
  const oops = async () => {
    const c = await open();
    await c.goto(BASE);
    await c.fill('input[aria-label="Trip name"]', 'Oops');
    await c.press('input[aria-label="Trip name"]', 'Enter');
    await c.fill('input[aria-label="Your name"]', 'Asha');
    await c.click('text=Start the trip');
    await c.waitForSelector(':is(.me-chip, .side-me):has-text("Asha") >> visible=true');
    await tab(c, 'Balances');
    await c.click('.pot-start');
    await c.fill('input[aria-label="Amount each"]', '100');
    await submit(c);
    await reads('started', c, '.pot-card', /₹100 left/);
    await c.click('.toast >> text=Undo');
    await reads('undoing the start removes the pot', c, '.pot-card', /Everyone chips in.*Start$/);
  };
  const undoing = oops();

  const a = await open();
  await a.goto(BASE);
  await a.fill('input[aria-label="Trip name"]', 'Potluck');
  await a.press('input[aria-label="Trip name"]', 'Enter');
  await a.fill('input[aria-label="Your name"]', 'Asha');
  await a.fill('input[aria-label="Person 2"]', 'Ravi');
  await a.click('.people-rows li:not(.closing):last-child .pn'); await a.fill('input[aria-label="Person 3"]', 'Meera');
  await a.click('text=Start the trip');
  await a.waitForSelector(':is(.me-chip, .side-me):has-text("Asha") >> visible=true');
  const code = a.url().split('/t/')[1];

  await a.click('button:has-text("Add the first expense")');
  ok('no pot to pay from before it exists', !(await a.$(payerChip('Pot'))));
  await a.click('.modal-foot >> text=Cancel'); await closed(a);

  await tab(a, 'Balances');
  await a.click('.pot-start');
  await a.click('.modal-foot .primary');
  await reads('needs an amount', a, '.modal .error', /Enter how much/);
  await a.fill('input[aria-label="Amount each"]', '5000');
  await a.click(chip('holder', 'Ravi'));
  await reads('adds up what everyone gives', a, '.pot-sum', /₹15,000 from 3 people/);
  await submit(a);
  await reads('shows what is in it and who has it', a, '.pot-card', /Ravi keeps the money ₹15,000 left ₹15,000 put in · ₹0 spent/);
  await reads('money put in is owed back', a, '.my-summary', /₹5,000 coming back to you.*The pot owes you · Ravi has it/);

  await tab(a, 'Expenses');
  await expense(a, '9000', 'Hotel');
  await a.click(payerChip('Pot'));
  await reads('says what will be left', a, '.pot-note', /₹6,000 left in the pot after this/);
  ok('the pot never shares a cost', !/Pot/.test(await a.innerText('.modal .split-list')));
  await submit(a);
  await reads('a pot expense is your share, not a debt', a, '.expense-row:has-text("Hotel")', /Pot paid · everyone.*your share ₹3,000/);
  await reads('putting money in reads well', a, '.payment >> nth=0', /put money in the pot/);

  const b = await open();
  await b.goto(`${BASE}/t/${code}`);
  await b.click('.pick:has-text("Ravi")');
  await tab(b, 'Balances');
  await reads('another phone sees it (saved on the server)', b, '.pot-card', /You keep the money ₹6,000 left/);
  await reads('each gets back an equal rest', b, '.my-summary', /₹2,000 coming back to you/);
  ok('no "has it" for whoever has it', !/has it/.test(await b.innerText('.my-summary')));

  await expense(a, '7000', 'Boat');
  await a.click(payerChip('Pot'));
  await reads('warns when the pot is too small', a, '.pot-note', /only has ₹6,000.*Several people/);
  await a.click('.several-btn');
  await a.click(payerChip('Asha'));
  await a.fill('input[aria-label="Pot paid"]', '6000');
  await reads('the rest can come from someone', a, '.pot-note', /₹0 left in the pot after this/);
  await submit(a);
  await reads('part from the pot', a, '.expense-row:has-text("Boat")', /You and Pot paid/);
  await tab(a, 'Balances');
  await reads('empty pot', a, '.pot-card', /₹0 left ₹15,000 put in · ₹15,000 spent/);

  await a.click('.pot-add');
  await a.click(chip('giver', 'Asha')); await a.click(chip('giver', 'Meera'));
  await a.fill('input[aria-label="Amount each"]', '300');
  await submit(a);
  await reads('top up by one person', a, '.pot-card', /₹300 left ₹15,300 put in/);
  await a.click('.pot-who-btn');
  await reads('who put in what', a, '.pot-who', /Ravi ₹5,300.*You ₹5,000|Ravi ₹5,300.*Meera ₹5,000/);
  await a.click('.toast >> text=Undo');
  await reads('undo takes it out again', a, '.pot-card', /₹0 left ₹15,000 put in/);

  // Shared balance: each person's own money stays under their own name
  await tab(a, 'People');
  await a.click('.shared-add');
  await a.click(chip('group', 'Asha')); await a.click(chip('group', 'Meera'));
  await a.click('.modal-foot .primary'); await closed(a);
  await tab(a, 'Balances');
  await a.click('.pot-who-btn');
  await reads('names stay single with a shared balance', a, '.pot-who', /^(?!.*&).*Meera ₹5,000/);

  // Give back: delete the hotel, then the pot pays everyone
  await a.click('.pot-card button[aria-label="Change who keeps the pot"]');
  ok('a used pot cannot be removed', !(await a.$('.modal >> text=Remove pot')));
  await a.click(chip('holder', 'Meera'));
  await a.click('.modal-foot .primary'); await closed(a);
  await reads('the keeper can change', b, '.pot-card', /Meera keeps the money/);
  await tab(a, 'Expenses');
  await a.click('.expense-row:has-text("Hotel")');
  await a.click('.modal-foot .danger'); await closed(a);
  await tab(b, 'Balances');
  await reads('deleting an expense puts money back', b, '.pot-card', /₹9,000 left/);
  await b.click('.my-summary .settle:has-text("The pot") >> text=Got it');
  await reads('got money back from the pot', b, '.pot-card', /₹\S+ left.*given back/);
  await tab(b, 'Expenses');
  await reads('and it reads well', b, '.expense-list', /You got money back from the pot/);

  await a.click('.invite-btn');
  await a.click('.invite-list .share-row:has-text("View only")');
  await a.waitForTimeout(1500);
  const link = (await a.evaluate(() => navigator.clipboard.readText())).match(/https?:\S+\/v\/\w+/)?.[0];
  const v = await open(320);
  await v.goto(link || BASE);
  await v.waitForSelector('.expense-row');
  await tab(v, 'Balances');
  await reads('viewers see the pot', v, '.pot-card', /Meera keeps the money/);
  ok('but cannot change it', !(await v.$('.pot-add, .pot-start, .pot-card .icon-btn')));
  ok('fits 320px', await v.evaluate(() => document.documentElement.scrollWidth <= innerWidth));

  await undoing;
  ok('no page errors', !errs.length, errs);
  await br.close();
})().catch((e) => { console.error('FAIL', e.message); process.exit(1); });
