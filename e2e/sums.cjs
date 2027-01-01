// E2E check (Playwright). See e2e/README.md for how to run it.
// Sums in amount fields, and the + − × ÷ keys under the focused one on a phone.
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
  const p = await (await br.newContext({ viewport: { width: 320, height: 700 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 })).newPage();
  p.setDefaultTimeout(10000);
  p.on('pageerror', (e) => errs.push(e.message));
  await autoConfirm(p);
  const amount = '.modal input[aria-label="Amount"]';
  const key = (name) => p.tap(`.sum-keys [aria-label="${name}"]`);
  const text = (sel) => p.innerText(sel).then((t) => t.replace(/\s+/g, ' '));

  await p.goto(BASE);
  await p.fill('input[aria-label="Trip name"]', 'Sums');
  await p.press('input[aria-label="Trip name"]', 'Enter');
  await p.fill('input[aria-label="Your name"]', 'Asha');
  await p.fill('input[aria-label="Person 2"]', 'Ravi');
  await p.click('text=Start the trip');
  await p.waitForSelector(':is(.me-chip, .side-me):has-text("Asha") >> visible=true');
  await p.click('button:has-text("Add the first expense")');
  await p.waitForTimeout(300);
  ok('keys are there while the amount is focused', await p.locator('.amount-hero .sum-keys').isVisible());
  ok('the symbols are in the middle of their buttons, and the row in the middle of the sheet', await p.evaluate(() => {
    const mid = (el) => { const r = el.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; };
    const near = (a, b) => Math.abs(a - b) <= 0.6;
    const keys = [...document.querySelectorAll('.amount-hero .sum-keys button')];
    const centred = keys.every((b) => { const [a, c] = [mid(b), mid(b.querySelector('svg'))]; return near(a[0], c[0]) && near(a[1], c[1]); });
    return keys.length === 4 && centred && near((mid(keys[0])[0] + mid(keys[3])[0]) / 2, mid(document.querySelector('.modal'))[0]);
  }));
  ok('it asks for the number pad', (await p.getAttribute(amount, 'inputmode')) === 'decimal');
  // Heights of the keys on every frame after a tap
  const steps = async (tap) => {
    await p.evaluate(() => {
      window.__h = []; window.__done = false;
      const end = performance.now() + 600;
      const f = () => { window.__h.push(Math.round(document.querySelector('.amount-hero .sum-keys')?.closest('.collapse').getBoundingClientRect().height ?? 0)); if (performance.now() < end) requestAnimationFrame(f); else window.__done = true; };
      requestAnimationFrame(f);
    });
    await tap();
    await p.waitForFunction(() => window.__done);
    const h = await p.evaluate(() => window.__h);
    return { last: h.at(-1), between: new Set(h.filter((x) => x > 2 && x < 54)).size };
  };
  const shut = await steps(() => p.tap('#exp-title'));
  ok('they close gradually on another field', shut.last === 0 && shut.between >= 2, shut);
  const back = await steps(() => p.tap(amount));
  ok('and open gradually again', back.last > 50 && back.between >= 2, back);
  await p.keyboard.type('450');
  await key('Times'); await key('Plus'); // the second replaces the first
  await p.keyboard.type('120');
  ok('they type into the field and keep it focused', (await p.inputValue(amount)) === '450+120', await p.inputValue(amount));
  await key('Plus');
  await p.keyboard.type('80.50');
  await p.waitForTimeout(300);
  ok('and under the amount', (await text('.sum-total')) === '= ₹650.50');
  ok('a long sum fits 320px', await p.evaluate(() => { const m = document.querySelector('.modal-body'); return m.scrollWidth <= m.clientWidth; }));
  if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT });
  await p.fill('#exp-title', 'Autos');

  await p.click('.segmented >> text=Exact');
  await p.tap('input[aria-label="Ravi\'s amount"]');
  await p.keyboard.type('100');
  await key('Plus');
  await p.keyboard.type('50');
  await p.waitForTimeout(350);
  ok('one set of keys, with the result', (await p.locator('.sum-keys').count()) === 1 && (await text('.sum-result')) === '= ₹150');
  ok('the result isn\'t cut off, on one line with the keys', await p.evaluate(() => { const r = document.querySelector('.sum-result'); return r.scrollWidth <= r.clientWidth && document.querySelector('.sum-keys').clientHeight < 60; }));
  if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT.replace('.png', '-exact.png') });
  await p.click('#exp-title');
  ok('a person\'s amount takes a sum too', (await p.inputValue('input[aria-label="Ravi\'s amount"]')) === '150' && (await p.inputValue('input[aria-label="Asha\'s amount"]')) === '500.50');
  await p.click('.segmented >> text=Items');
  await p.fill('.bill-line > input', 'Beer');
  await p.fill('.bill-line .small-input input', '3x180');
  await p.waitForTimeout(350);
  ok('bill items have the keys too', (await text('.bill .sum-result')) === '= ₹540');
  if (process.env.SHOT) { await p.locator('.bill').scrollIntoViewIfNeeded(); await p.screenshot({ path: process.env.SHOT.replace('.png', '-item.png') }); }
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

  await p.tap('#exp-title');
  await p.tap(amount);
  await p.tap('.modal-foot >> text=Cancel');
  await p.waitForSelector('.modal', { state: 'detached' });

  // On a computer there are no keys: people type them
  const pc = await (await br.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
  await pc.goto(p.url());
  await pc.click('.pick:has-text("Ravi")');
  await pc.waitForSelector('.modal', { state: 'detached' });
  await pc.click('.expense-row');
  await pc.fill(amount, '45*2');
  await pc.waitForTimeout(350);
  ok('no keys on a computer, sums still work', !(await pc.$('.sum-keys')) && /₹90/.test(await pc.innerText('.sum-total')));

  ok('no page errors', !errs.length, errs);
  await br.close();
})().catch((e) => { console.error('FAIL', e.message); process.exit(1); });
