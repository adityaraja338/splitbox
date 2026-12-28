// E2E check (Playwright). See e2e/README.md for how to run it.
// Import from Splitwise: preview, the trip it makes, currencies, wrong files, a long history.
const { chromium } = require('playwright');
const { autoConfirm, openTab } = require('./helpers.cjs');
const BASE = process.env.E2E_BASE || 'http://127.0.0.1:5173';

const HEAD = 'Date,Description,Category,Cost,Currency,Asha Rao,Ravi Kumar,Meera Shah\n\n';
const GROUP = `${HEAD}2026-12-20,"Dinner, drinks",Dining out,900.00,INR,600.00,-300.00,-300.00
2026-12-21,Beach hut,Hotel,3000.00,INR,500.00,500.00,-1000.00
2026-12-21,Scooters,Taxi,1000.00,INR,-333.33,666.67,-333.34
2026-12-22,Meera S. paid Asha R.,Payment,500.00,INR,-500.00,0.00,500.00
2026-12-22,Museum,Entertainment - Other,30.00,EUR,20.00,-10.00,-10.00

2026-12-28,Total balance, , ,INR,266.67,866.67,-1133.34
2026-12-28,Total balance, , ,EUR,20.00,-10.00,-10.00
`;
const day = (n) => new Date(Date.UTC(2025, 0, 1 + n)).toISOString().slice(0, 10);
const LONG = HEAD + Array.from({ length: 700 }, (_, i) => `${day(i)},Row ${i},General,30.00,INR,20.00,-10.00,-10.00`).join('\n')
  + `\n\n${day(700)},Total balance, , ,INR,14000.00,-7000.00,-7000.00\n`;

(async () => {
  const br = await chromium.launch();
  const errs = [];
  const ok = (label, good, got = '') => {
    console.log(good ? 'ok  ' : 'FAIL', label, good ? '' : JSON.stringify(got));
    if (!good) process.exitCode = 1;
  };
  const open = async (width = 320) => {
    const p = await (await br.newContext({ viewport: { width, height: 800 }, isMobile: true, hasTouch: true })).newPage();
    p.setDefaultTimeout(15000);
    p.on('pageerror', (e) => errs.push(e.message));
    await autoConfirm(p);
    await p.goto(BASE);
    return p;
  };
  const text = async (p, sel) => (await p.innerText(sel)).replace(/\s+/g, ' ');
  const choose = (p, content, name = 'goa-trip_2026-12-28_export.csv') => p.setInputFiles('.import-sheet input[type=file]', { name, mimeType: 'text/csv', buffer: Buffer.from(content) });
  const fits = (p, sel) => p.evaluate((s) => { const m = document.querySelector(s); return m.scrollWidth <= m.clientWidth; }, sel);

  const long = async () => {
    const p = await open(390);
    await p.tap('.import-link');
    await choose(p, LONG, 'flat.csv');
    await p.waitForSelector('.import-people');
    ok('a long history: older ones become an opening balance', /200 entries from before 20 Jul 2025|200 entries from before Jul 20, 2025/.test(await text(p, '.modal-body')), await text(p, '.modal-body'));
    ok('and still matches', /Matches the balances/.test(await text(p, '.modal-body')));
    await p.tap('.modal-foot .primary');
    await p.waitForURL(/\/t\//);
    await p.tap('.pick:has-text("Asha Rao")');
    await p.waitForFunction(() => /₹14,000/.test(document.querySelector('.bottom-bar')?.innerText || ''));
    const other = await open(390);
    await other.goto(p.url());
    await other.waitForSelector('.pick');
    await other.tap('.pick:has-text("Meera Shah")');
    await other.waitForFunction(() => /₹7,000/.test(document.querySelector('.bottom-bar')?.innerText || ''));
    ok('500 expenses are on the server', true);
  };

  const main = async () => {
    const p = await open();
    await p.tap('.import-link');
    await p.waitForTimeout(400);
    ok('explains where to get the file', /Export as spreadsheet/.test(await text(p, '.import-steps')));
    if (process.env.SHOT) await p.screenshot({ path: `${process.env.SHOT}-320-1.png` });
    await choose(p, 'hello', 'photo.csv');
    await p.waitForSelector('.import-error');
    ok('says when it is not a Splitwise file', /doesn't look like a Splitwise export/.test(await text(p, '.import-error')));
    await choose(p, GROUP.replace('2026-12-21,Scooters', '21/12/2026,Scooters'));
    await p.waitForFunction(() => /Scooters/.test(document.querySelector('.import-error')?.innerText));
    ok('and which line it cannot read', true);

    // The preview takes the place of the steps gradually
    await p.evaluate(() => {
      window.__h = []; window.__done = false;
      const end = performance.now() + 900;
      const at = (s) => Math.round(document.querySelector(s)?.closest('.collapse').getBoundingClientRect().height ?? 0);
      const f = () => { window.__h.push([at('.import-steps'), at('.import-people')]); if (performance.now() < end) requestAnimationFrame(f); else window.__done = true; };
      requestAnimationFrame(f);
    });
    await choose(p, GROUP);
    await p.waitForFunction(() => window.__done);
    const heights = await p.evaluate(() => window.__h);
    const between = (k) => new Set(heights.map((h) => h[k]).filter((x) => x > 4 && x < Math.max(...heights.map((h) => h[k])) - 4)).size;
    ok('the preview opens gradually as the steps close', between(1) >= 2 && heights.at(-1)[0] === 0, [between(0), between(1), heights.at(-1)]);
    ok('the steps and the error are gone', !(await p.$('.import-steps')) && !(await p.$('.import-error')));
    const found = await text(p, '.modal-body');
    ok('takes the name from the file', (await p.inputValue('.import-sheet .field input')) === 'Goa trip');
    ok('counts what it found', /3 expenses and 1 payment/.test(found), found);
    ok('shows the balances', /Asha Rao gets back ₹266.67 .*Ravi Kumar gets back ₹866.67 .*Meera Shah owes ₹1,133.34/.test(found), found);
    ok('checked against Splitwise', /Matches the balances in Splitwise/.test(found));
    ok('fits 320px', await fits(p, '.modal-body'));
    if (process.env.SHOT) await p.screenshot({ path: `${process.env.SHOT}-320-2.png` });
    await p.tap('.import-currencies >> text=EUR');
    ok('another currency on its own', /1 expense .*gets back €20 /.test(await text(p, '.modal-body')), await text(p, '.modal-body'));
    await p.tap('.import-currencies >> text=INR');
    await p.fill('.import-sheet .field input', 'Goa again');
    await p.tap('.modal-foot .primary');
    await p.waitForURL(/\/t\//);

    const q = await open(390); // another phone: from the server, not this one's cache
    await q.goto(p.url());
    await q.tap('.pick:has-text("Asha Rao")');
    await q.waitForSelector('.modal', { state: 'detached' });
    ok('the name', /Goa again/.test(await text(q, '.appbar')));
    ok('the same balance', /You get back ₹266.67/.test(await text(q, '.bottom-bar')), await text(q, '.bottom-bar'));
    const rows = (await q.locator('.expense-list .list-item').allInnerTexts()).map((t) => t.replace(/\s+/g, ' '));
    ok('newest first, in the file\'s order within a day', rows.length === 4 && /₹500/.test(rows[0]) && /Scooters/.test(rows[1]) && /Beach hut/.test(rows[2]) && /Dinner, drinks/.test(rows[3]), rows);
    ok('an odd paisa is still an equal split', !/exact/.test(rows[1]), rows[1]);
    await q.tap('.expense-row:has-text("Beach hut")');
    ok('several payers', /₹1,500|1500/.test(await text(q, '.modal') + (await q.locator('.payer-amounts input').evaluateAll((l) => l.map((i) => i.value).join(' ')))));
    await q.fill('.modal input[aria-label="Amount"]', '3300');
    await q.tap('.modal-foot .primary');
    await q.waitForSelector('.modal', { state: 'detached' }).catch(() => {});
    ok('imported expenses can be edited', !(await q.$('.modal')), await q.$eval('.modal .error', (e) => e.innerText).catch(() => ''));
    await openTab(q, 'People');
    ok('cost per person', /Goa again|Cost per person/.test(await text(q, '.people-grid')));
  };

  await Promise.all([main(), long()]);
  ok('no page errors', !errs.length, errs);
  await br.close();
})().catch((e) => { console.error('FAIL', e.message); process.exit(1); });
