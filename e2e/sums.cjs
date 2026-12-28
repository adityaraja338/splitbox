// E2E check (Playwright). See e2e/README.md for how to run it.
// Sums in amount fields, and the + − × ÷ keys above a phone's keyboard (the keyboard itself is faked:
// a browser under test has none, so the visible area is shrunk the way a real one does).
const { chromium } = require('playwright');
const { autoConfirm } = require('./helpers.cjs');
const BASE = process.env.E2E_BASE || 'http://127.0.0.1:5173';

(async () => {
  const br = await chromium.launch();
  const errs = [];
  const ok = (label, good, got = '') => {
    console.log(good ? 'ok  ' : 'FAIL', label, good ? '' : JSON.stringify(got));
    if (!good) process.exitCode = 1;
  };
  const p = await (await br.newContext({ viewport: { width: 320, height: 700 } })).newPage();
  p.setDefaultTimeout(10000);
  p.on('pageerror', (e) => errs.push(e.message));
  await autoConfirm(p);
  await p.addInitScript(() => {
    const vv = Object.assign(new EventTarget(), { height: window.innerHeight, offsetTop: 0, scale: 1 });
    Object.defineProperty(window, 'visualViewport', { value: vv });
    window.keyboard = (h) => { vv.height = window.innerHeight - h; vv.dispatchEvent(new Event('resize')); };
  });
  const amount = '.modal input[aria-label="Amount"]';
  const key = (name) => p.click(`.sum-keys [aria-label="${name}"]`);
  const text = (sel) => p.innerText(sel).then((t) => t.replace(/\s+/g, ' '));

  await p.goto(BASE);
  await p.fill('input[placeholder="Goa 2026"]', 'Sums');
  await p.fill('input[aria-label="Your name"]', 'Asha');
  await p.fill('input[aria-label="Person 2"]', 'Ravi');
  await p.click('text=Create trip');
  await p.click('.pick:has-text("Asha")');
  await p.click('button:has-text("Add the first expense")');
  await p.waitForTimeout(300);
  await p.click(amount);
  ok('no keys without a keyboard', !(await p.$('.sum-keys')));
  await p.evaluate(() => window.keyboard(280));
  await p.waitForSelector('.sum-keys');
  await p.waitForTimeout(250);
  const box = await p.locator('.sum-keys').boundingBox();
  ok('keys sit right on top of the keyboard', Math.abs(box.y + box.height - 420) <= 1, box);
  await p.keyboard.type('450');
  await key('Times'); await key('Plus'); // the second replaces the first
  await p.keyboard.type('120');
  ok('they type into the field and keep it focused', (await p.inputValue(amount)) === '450+120', await p.inputValue(amount));
  ok('the result shows by the keys', (await text('.sum-result')) === '= 570');
  await key('Plus');
  await p.keyboard.type('80.50');
  await p.waitForTimeout(300);
  ok('and under the amount', (await text('.sum-total')) === '= ₹650.50');
  ok('a long sum fits 320px', await p.evaluate(() => { const m = document.querySelector('.modal-body'); return m.scrollWidth <= m.clientWidth; }));
  if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT });
  await p.fill('#exp-title', 'Autos');
  await p.waitForSelector('.sum-keys', { state: 'detached' });
  ok('other fields have no keys', true);
  await p.evaluate(() => window.keyboard(0));

  await p.click('.segmented >> text=Exact');
  await p.fill('input[aria-label="Ravi\'s amount"]', '100+50');
  await p.click('#exp-title');
  ok('a person\'s amount takes a sum too', (await p.inputValue('input[aria-label="Ravi\'s amount"]')) === '150' && (await p.inputValue('input[aria-label="Asha\'s amount"]')) === '500.50');
  await p.click('.segmented >> text=Items');
  await p.fill('.bill-line > input', 'Beer');
  await p.fill('.bill-line .small-input input', '3x180');
  await p.click('#exp-title');
  ok('so does a bill item', (await p.inputValue('.bill-line .small-input input')) === '540');
  await p.click('.segmented >> text=Equal');
  await p.fill(amount, '10/0');
  await p.click('.modal-foot .primary');
  await p.waitForSelector('.modal .error');
  ok('nonsense is refused', /valid amount/.test(await text('.modal .error')));
  await p.fill(amount, '1200/2+50');
  await p.click('.modal-foot .primary');
  await p.waitForSelector('.modal', { state: 'detached' });
  ok('the result is saved', /₹650/.test(await text('.expense-row')), await text('.expense-row'));
  await p.click('.expense-row');
  ok('and reopens as a plain amount', (await p.inputValue(amount)) === '650');

  ok('no page errors', !errs.length, errs);
  await br.close();
})().catch((e) => { console.error('FAIL', e.message); process.exit(1); });
