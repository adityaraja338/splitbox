// E2E check (Playwright). See e2e/README.md for how to run it.
// Several people paying one expense: amounts fill in, must add up, survive reopening, and can be undone.
const { chromium } = require('playwright');
const { payerChip } = require('./helpers.cjs');
const BASE = process.env.E2E_BASE || 'http://127.0.0.1:5173';

(async () => {
  const br = await chromium.launch();
  const p = await (await br.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  const ok = (label, good, got = '') => {
    console.log(good ? 'ok  ' : 'FAIL', label, good ? '' : JSON.stringify(got));
    if (!good) process.exitCode = 1;
  };
  const val = (name) => p.inputValue(`input[aria-label="${name} paid"]`);
  const row = () => p.innerText('.expense-row');
  const closed = () => p.waitForSelector('.modal', { state: 'detached' });
  const strip = async () => (await p.$$eval('.strip-bal', (x) => x.map((e) => e.textContent))).join(' ');

  await p.goto(BASE);
  await p.fill('input[aria-label="Trip name"]', 'Payers');
  await p.press('input[aria-label="Trip name"]', 'Enter');
  await p.fill('input[aria-label="Your name"]', 'Asha');
  await p.fill('input[aria-label="Person 2"]', 'Ravi');
  await p.click('.people-rows li:not(.closing):last-child .pn');
  await p.fill('input[aria-label="Person 3"]', 'Meera');
  await p.click('text=Start the trip');
  await p.waitForSelector(':is(.me-chip, .side-me):has-text("Asha") >> visible=true');
  await p.click('text=Add the first expense');
  await p.fill('input[aria-label="Amount"]', '900');
  await p.fill('#exp-title', 'Hotel');
  await p.click('.several-btn');
  await p.waitForSelector('text=Tap everyone who paid');
  await p.click(payerChip('Ravi'));
  ok('starts as an even split of the total', (await val('Asha')) === '450' && (await val('Ravi')) === '450', [await val('Asha'), await val('Ravi')]);
  await p.fill('input[aria-label="Asha paid"]', '600');
  ok('the other payer fills the rest', (await val('Ravi')) === '300', await val('Ravi'));
  await p.fill('input[aria-label="Ravi paid"]', '200');
  await p.click('.modal-foot >> text=Add');
  const msg = await p.innerText('.modal .error').catch(() => '');
  ok('refuses amounts that do not add up', /₹100 less than the total/.test(msg), msg);
  await p.click('button[aria-label="Unlock Ravi, adjust automatically"]');
  await p.click('.modal-foot >> text=Add');
  await closed();
  ok('list shows both payers and what I lent', /You and Ravi paid/.test(await row()) && /you lent ₹300/.test(await row()), await row());
  ok('balances: +300, settled, −300', (await strip()) === '+₹300 settled −₹300', await strip());

  // After a reload the data comes from the server, so this also proves the rules accepted it
  await p.waitForTimeout(1000);
  await p.reload();
  await p.click('.expense-row');
  ok('reopens with the same amounts', (await val('Asha')) === '600' && (await val('Ravi')) === '300');
  await p.click(payerChip('Meera'));
  ok('a third payer joins without moving typed amounts', (await val('Asha')) === '600' && (await val('Meera')) === '0');
  await p.click('.several-btn');
  await p.waitForSelector('.payer-amounts', { state: 'detached' });
  ok('back to one: the biggest payer stays', (await p.getAttribute(payerChip('Asha'), 'aria-checked')) === 'true' && (await p.getAttribute(payerChip('Ravi'), 'aria-checked')) === 'false');
  await p.click('.modal-foot >> text=Save');
  await closed();
  await p.waitForTimeout(1000);
  await p.reload();
  await p.waitForSelector('.expense-row');
  ok('one payer again after a reload', /^You paid/m.test(await row()) && /you lent ₹600/.test(await row()), await row());
  console.log('ERRORS', errs);
  await br.close();
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
