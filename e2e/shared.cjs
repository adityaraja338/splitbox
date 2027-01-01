// E2E check (Playwright). See e2e/README.md for how to run it.
// Shared balances: a couple owes and is paid back as one, on every phone and for viewers; costs stay
// per person; one partner can settle for both; separating (also by Undo) brings everything back.
const { chromium } = require('playwright');
const { autoConfirm, payerChip, openTab } = require('./helpers.cjs');
const BASE = process.env.E2E_BASE || 'http://127.0.0.1:5173';

(async () => {
  const br = await chromium.launch();
  const errs = [];
  const open = async (width = 390) => {
    const ctx = await br.newContext({ viewport: { width, height: 844 }, permissions: ['clipboard-read', 'clipboard-write'] });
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
  const tab = async (p, t) => { await openTab(p, t); await p.waitForTimeout(450); };
  const text = async (p, sel) => (await p.innerText(sel)).replace(/\s+/g, ' ');
  const closed = (p) => p.waitForSelector('.modal', { state: 'detached' });
  const add = async (p, amount, title, payer, only) => {
    await p.click('.fab, button:has-text("Add the first expense")');
    await p.fill('.modal input[aria-label="Amount"]', amount);
    await p.fill('#exp-title', title);
    await p.click(payerChip(payer));
    if (only) await p.click('.only-chip');
    await p.click('.modal-foot >> text=Add');
    await closed(p);
  };

  // Both faces of every double avatar on screen show, side by side inside the space of one
  const faces = async (p, where) => {
    const bad = await p.$$eval('.avatar.duo', (all) => all.filter((d) => d.getClientRects().length).map((d) => {
      const o = d.getBoundingClientRect();
      const [x, y] = [...d.children].map((c) => c.getBoundingClientRect());
      return [x.width / o.width, y.width / o.width, (y.left - x.left) / o.width, (o.right + 1 - y.right)].map((n) => +n.toFixed(2));
    }));
    ok(`both faces show: ${where}`, bad.length > 0 && bad.every(([x, y, gap, edge]) => x > 0.6 && x < 0.72 && y > 0.6 && y < 0.72 && gap > 0.3 && edge >= 0), bad);
  };

  const a = await open();
  await a.goto(BASE);
  await a.fill('input[aria-label="Trip name"]', 'Couples');
  await a.press('input[aria-label="Trip name"]', 'Enter');
  await a.fill('input[aria-label="Your name"]', 'Asha');
  await a.fill('input[aria-label="Person 2"]', 'Ravi');
  for (const [i, n] of [[3, 'Meera'], [4, 'Kabir']]) { await a.click('.people-rows li:not(.closing):last-child .pn'); await a.fill(`input[aria-label="Person ${i}"]`, n); }
  await a.click('text=Start the trip');
  await a.waitForSelector(':is(.me-chip, .side-me):has-text("Asha") >> visible=true');
  const code = a.url().split('/t/')[1];
  await add(a, '4000', 'Hotel', 'Meera');
  await add(a, '400', 'Taxi', 'Ravi');

  await tab(a, 'People');
  await a.click('.shared-add');
  ok('needs at least two people', await a.isDisabled('.modal-foot .primary'));
  await a.click('.group-chip[data-name="Asha"]');
  await a.click('.group-chip[data-name="Ravi"]');
  // The new line opens gradually
  await a.evaluate(() => {
    window.__h = [];
    const f = () => { window.__h.push(Math.round(document.querySelector('.shared-card .list')?.closest('.collapse')?.getBoundingClientRect().height ?? 0)); if (window.__h.length < 90) requestAnimationFrame(f); };
    requestAnimationFrame(f);
  });
  await a.click('.modal-foot >> text=Save');
  ok('it shows on the People tab with the cost together', await sees(a, '.shared-card .list-item:has-text("Asha & Ravi"):has-text("₹2,200")'), await text(a, '.shared-card'));
  await a.waitForFunction(() => window.__h.length >= 90);
  const h = await a.evaluate(() => window.__h);
  ok('it opens gradually', new Set(h.filter((x) => x > 2 && x < h.at(-1) - 2)).size >= 2, h);
  ok('costs stay per person', /Asha \(you\) ₹1,100 R Ravi ₹1,100/.test(await text(a, '.cost-list')), await text(a, '.cost-list'));

  await tab(a, 'Expenses');
  // Each owes 1,100. Asha & Ravi: 2,200 − 400 paid = 1,800
  ok('the balance card is for both', /You & Ravi owe ₹1,800/i.test(await text(a, '.hero-card')), await text(a, '.hero-card'));
  await faces(a, 'people list');
  ok('one place in the people list', (await a.$$('.strip-person:not(.strip-add)')).length === 3);
  ok('an expense shows the effect on both', /you lent ₹200/.test(await text(a, '.expense-row:has-text("Taxi")')), await text(a, '.expense-row:has-text("Taxi")'));
  await add(a, '600', 'Massage', 'Asha', true);
  ok('an expense only for the couple changes nothing between units', /You & Ravi owe ₹1,800/i.test(await text(a, '.hero-card')) && /2 people/.test(await text(a, '.expense-row:has-text("Massage")')), await text(a, '.hero-card'));

  // The partner and an outsider agree, on their own phones
  const r = await open(320);
  await r.goto(`${BASE}/t/${code}`);
  await r.click('.pick:has-text("Ravi")');
  await tab(r, 'Balances');
  const mine = await text(r, '.my-summary');
  ok('the partner sees the same debt', /You & Asha · shared/i.test(mine) && /You owe Meera ₹1,800/i.test(mine), mine);
  await faces(r, 'balances at 320px');
  ok('fits at 320px', await r.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  const m = await open();
  await m.goto(`${BASE}/t/${code}`);
  await m.click('.pick:has-text("Meera")');
  await tab(m, 'Balances');
  ok('others see one debt for the couple', /Asha & Ravi owe you ₹1,800/.test(await text(m, '.my-summary')), await text(m, '.my-summary'));
  await faces(m, 'balances');
  await m.setViewportSize({ width: 1280, height: 800 });
  await m.waitForTimeout(300);
  await faces(m, 'balances on a computer');
  await m.setViewportSize({ width: 390, height: 844 });
  await m.click('label.switch');
  ok('also with Simplify off', await m.waitForFunction(() => /Asha & Ravi/.test(document.querySelector('.my-summary').innerText) && !document.querySelector('label.switch input').checked).then(() => true, () => false));
  await m.click('label.switch');

  // A viewer sees it too
  await a.click('.invite-btn');
  await a.click('.invite-list .share-row:has-text("View only")');
  await closed(a);
  const v = await open();
  await v.goto(await a.evaluate(() => navigator.clipboard.readText()));
  await sees(v, '.strip-name:has-text("Asha & Ravi")');
  await tab(v, 'People');
  ok('viewers see it but can\'t change it', /Asha & Ravi/.test(await text(v, '.shared-card')) && !(await v.$('.shared-card button')));

  // Ravi pays for both
  await r.click('.my-summary >> text=I paid');
  await sees(r, '.my-summary:has-text("all settled up")');
  ok('one partner settles for both', await a.waitForSelector('.hero-card:has-text("All settled")', { timeout: 12000 }).then(() => true, () => false));
  ok('recorded as paid by the one who paid', await sees(a, '.payment:has-text("Ravi paid Meera")'));

  // Separate: what they owe each other shows again. Undo puts it back
  await tab(a, 'People');
  await a.click('.shared-card .icon-btn');
  await a.click('.modal-foot >> text=Separate');
  await a.waitForSelector('.shared-card .list-item', { state: 'detached' });
  await tab(a, 'Balances');
  // Asha: 600 − 300 − 1,100 = −800. Ravi: 400 + 1,800 − 1,100 − 300 = 800
  ok('separating shows what they owe each other', /You owe Ravi ₹800/i.test(await text(a, '.my-summary')), await text(a, '.my-summary'));
  await a.click('.toast >> text=Undo');
  ok('undo brings the shared balance back', await sees(a, '.my-summary:has-text("all settled up")'));

  console.log('ERRORS', JSON.stringify(errs));
  await br.close();
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
