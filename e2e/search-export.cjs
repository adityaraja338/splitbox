// E2E check (Playwright). See e2e/README.md for how to run it.
// Search and filters on the expense list; PDF and Excel files from the Share sheet.
const { autoConfirm, payerChip, openTab } = require('./helpers.cjs');
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const S = path.join(__dirname, 'screenshots') + '/';
fs.mkdirSync(S, { recursive: true });
const BASE = process.env.E2E_BASE || 'http://127.0.0.1:5173';
const EXTRA = Number(process.env.EXTRA || 0); // more expenses, to look at a long PDF

(async () => {
  // Without a UTF-8 locale, Chromium on Linux can't write Hindi or emoji file names
  const br = await chromium.launch({ env: { ...process.env, LC_ALL: 'C.UTF-8' } });
  const errs = [];
  const ctx = await br.newContext({ viewport: { width: 400, height: 860 }, acceptDownloads: true });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errs.push(e.message));
  await autoConfirm(p);
  const ok = (cond, label) => { console.log(cond ? 'ok  ' : 'FAIL', label); if (!cond) process.exitCode = 1; };
  const rows = () => p.$$eval('.expense-list .title-line', (r) => r.map((x) => x.textContent).sort().join('|'));

  await p.goto(BASE);
  await p.fill('input[aria-label="Trip name"]', 'गोवा Trip 🌴 12/26');
  await p.press('input[aria-label="Trip name"]', 'Enter');
  await p.fill('input[aria-label="Your name"]', 'Asha');
  await p.fill('input[aria-label="Person 2"]', 'Ravi');
  await p.click('.people-rows li:not(.closing):last-child .pn'); await p.keyboard.type('मीरा');
  await p.click('text=Start the trip');
  await p.waitForSelector(':is(.me-chip, .side-me):has-text("Asha") >> visible=true');
  const add = async (title, amt, payer, without = []) => {
    await p.click((await p.$('.fab')) ? '.fab' : 'text=Add the first expense');
    await p.fill('.modal input[aria-label="Amount"]', amt);
    await p.fill('input[placeholder="Dinner, taxi, hotel…"]', title);
    await p.click(payerChip(payer));
    for (const n of without) await p.uncheck(`.split-list li:has-text("${n}") input[type=checkbox]`);
    await p.click('.modal-foot >> text=Add');
    await p.waitForSelector('.modal', { state: 'detached' });
  };
  await add('Hotel', '9000', 'Asha');
  await add('Café lunch', '1200', 'Ravi');
  await add('Taxi', '450.50', 'Ravi', ['Asha']);
  await add('चाय ☕', '90', 'मीरा');
  ok(!(await p.$('.exp-filter')), 'no search box on a short list');
  await add('=SUM(A1)', '100', 'Asha', ['Ravi', 'मीरा']);
  await add('A very long title about the houseboat dinner that keeps going well past the edge of the page', '3300', 'Asha');
  for (let i = 0; i < EXTRA; i++) await add(`Extra ${i + 1}`, String(100 + i), i % 2 ? 'Ravi' : 'Asha');
  await p.waitForSelector('.exp-filter');

  await p.fill('input[aria-label="Search expenses"]', 'cafe');
  ok((await rows()) === 'Café lunch', 'search ignores case and accents');
  await p.fill('input[aria-label="Search expenses"]', '9,000');
  ok((await rows()) === 'Hotel', 'search by amount');
  await p.fill('input[aria-label="Search expenses"]', 'zzz');
  await p.click('text=Show everything');
  ok((await p.inputValue('input[aria-label="Search expenses"]')) === '', 'nothing found → show everything');

  await p.click('.filter-btn');
  await p.click('.filter-panel .person-chip:has-text("Ravi")');
  await p.click('.filter-panel >> text=Paid');
  if (!EXTRA) {
    ok((await rows()) === 'Café lunch|Taxi', 'filter: paid by Ravi');
    ok(/2 of 6 · ₹1,650\.50 spent/.test(await p.textContent('.filter-result')), 'count and total of what is shown');
  }
  await p.screenshot({ path: S + 'filter.png' });
  await openTab(p, 'Balances');
  await openTab(p, 'Expenses');
  await p.waitForSelector('.filter-result');
  ok(true, 'filter survives changing tabs');
  await p.setViewportSize({ width: 320, height: 700 });
  if (await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)) console.log('OVERFLOW filter at 320px');
  await p.waitForTimeout(300);
  await p.screenshot({ path: S + 'filter-320.png' });
  await p.setViewportSize({ width: 400, height: 860 });
  await add('Petrol', '700', 'Asha');
  ok((await rows()).includes('Petrol'), 'adding an expense clears the filter, so it shows');

  // Files
  await p.click('.deleted-link >> text=Export or share');
  await p.waitForSelector('.share-list');
  await p.waitForTimeout(400);
  await p.screenshot({ path: S + 'share-sheet.png' });
  const get = async (label) => {
    if (!(await p.$('.share-list'))) await p.click('.deleted-link >> text=Export or share');
    const [d] = await Promise.all([p.waitForEvent('download'), p.click(`.share-row:has-text("${label}")`)]);
    const ext = d.suggestedFilename().split('.').pop();
    await d.saveAs(`${S}export.${ext}`);
    await p.waitForSelector('.modal', { state: 'detached' });
    return { name: d.suggestedFilename(), bytes: fs.readFileSync(`${S}export.${ext}`) };
  };
  const pdf = await get('PDF report');
  ok(pdf.name === 'गोवा Trip 🌴 12 26 - Splitbox.pdf' && pdf.bytes.subarray(0, 5).toString() === '%PDF-' && pdf.bytes.length > 50000, `PDF: ${pdf.name}, ${Math.round(pdf.bytes.length / 1024)} KB`);
  const xlsx = await get('Excel file');
  ok(xlsx.name.endsWith('.xlsx') && xlsx.bytes.subarray(0, 2).toString() === 'PK', `Excel: ${Math.round(xlsx.bytes.length / 1024)} KB`);

  // On a phone the file goes to the share sheet instead of a download
  const phone = await br.newContext({ viewport: { width: 400, height: 860 }, hasTouch: true, isMobile: true });
  const q = await phone.newPage();
  q.on('pageerror', (e) => errs.push(e.message));
  await q.addInitScript(() => {
    Object.defineProperty(navigator, 'canShare', { value: () => true });
    Object.defineProperty(navigator, 'share', { value: async (d) => { window.__shared = d.files.map((f) => `${f.type} ${f.size > 1000}`); } });
  });
  await q.goto(p.url());
  await q.click('.pick:has-text("Ravi")');
  await openTab(q, 'Balances');
  await q.click('.share-summary');
  await q.click('.share-row:has-text("PDF report")');
  await q.waitForFunction(() => window.__shared);
  ok((await q.evaluate(() => window.__shared.join())) === 'application/pdf true', 'phone: PDF goes to the share sheet');

  console.log('ERRORS', errs);
  await br.close();
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
