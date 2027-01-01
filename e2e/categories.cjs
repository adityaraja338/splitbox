// E2E check (Playwright). See e2e/README.md for how to run it.
// Spending by category: guessed from titles, changed by hand and back, synced, tap to filter.
const { chromium } = require('playwright');
const path = require('path');
const S = path.join(__dirname, 'screenshots') + '/';
require('fs').mkdirSync(S, { recursive: true });
const BASE = process.env.E2E_BASE || 'http://127.0.0.1:5173';

(async () => {
  const br = await chromium.launch();
  const errs = [];
  const mk = async (opts) => {
    const p = await (await br.newContext({ viewport: { width: 400, height: 860 }, ...opts })).newPage();
    p.on('pageerror', (e) => errs.push(e.message));
    return p;
  };
  const eq = (got, want, label) => {
    const good = JSON.stringify(got) === JSON.stringify(want);
    console.log(good ? 'ok  ' : 'FAIL', label, good ? '' : `got ${JSON.stringify(got)}`);
    if (!good) process.exitCode = 1;
  };
  const cats = (p) => p.$$eval('.cat-row', (r) => r.map((x) => x.innerText.replace(/\s+/g, ' ').trim()));
  const titles = (p) => p.$$eval('.expense-list .title-line', (r) => r.map((x) => x.textContent).sort().join('|'));
  const tab = async (p, t) => { await p.click(`.tabs >> text=${t}`); await p.waitForTimeout(450); };
  const pick = async (p, label) => {
    await p.click('.cat-btn');
    await p.click(`.cat-chips .cat-chip:has-text("${label}")`);
    await p.waitForSelector('.cat-chips', { state: 'detached' });
  };

  const a = await mk();
  await a.goto(BASE);
  await a.fill('input[aria-label="Trip name"]', 'Categories');
  await a.press('input[aria-label="Trip name"]', 'Enter');
  await a.fill('input[aria-label="Your name"]', 'Asha');
  await a.fill('input[aria-label="Person 2"]', 'Ravi');
  await a.click('text=Start the trip');
  await a.waitForSelector(':is(.me-chip, .side-me):has-text("Asha") >> visible=true');
  await tab(a, 'People');
  eq(await a.$('.cat-row'), null, 'no category card without expenses');
  await tab(a, 'Expenses');
  const add = async (title, amt, category) => {
    await a.click((await a.$('.fab')) ? '.fab' : 'text=Add the first expense');
    await a.fill('.modal input[aria-label="Amount"]', amt);
    await a.fill('input[placeholder="Dinner, taxi, hotel…"]', title);
    if (category) await pick(a, category);
    await a.click('.modal-foot >> text=Add');
    await a.waitForSelector('.modal', { state: 'detached' });
  };
  await add('Hotel', '6000');
  await add('2 cabs', '1000');
  await add('Café', '1500');
  await add('Dinner', '1000');
  await add('Zorbing', '500', 'Activities');
  await tab(a, 'People');
  const all = ['Stay ₹6,000 1 expense 60%', 'Food & drinks ₹2,500 2 expenses 25%', 'Transport ₹1,000 1 expense 10%', 'Activities ₹500 1 expense 5%'];
  eq(await cats(a), all, 'totals by category, biggest first');
  await a.screenshot({ path: S + 'categories.png', fullPage: true });

  await a.click('.cat-row:has-text("Food")');
  await a.waitForSelector('.filter-result');
  eq(await titles(a), 'Café|Dinner', 'tapping a category shows its expenses');
  eq(await a.innerText('.filter-result span'), 'Food & drinks · 2 of 5 · ₹2,500 spent', 'says what is shown');
  await a.waitForTimeout(400);
  eq(await a.evaluate(() => document.querySelector('.filter-result').getBoundingClientRect().bottom < window.innerHeight - 80), true, 'the result is on screen');
  await a.click('.filter-result >> text=Clear');

  // Another device sees the picked category, and can set it back to automatic
  const b = await mk({ viewport: { width: 320, height: 700 }, colorScheme: 'dark' });
  await b.goto(a.url());
  await b.click('.pick:has-text("Ravi")');
  await tab(b, 'People');
  await b.waitForSelector('.cat-row');
  eq(await cats(b), all, 'synced to another phone');
  if (await b.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)) console.log('OVERFLOW categories at 320px');
  await b.screenshot({ path: S + 'categories-dark-320.png', fullPage: true });
  await tab(b, 'Expenses');
  await b.click('.list-item:has-text("Zorbing")');
  eq((await b.innerText('.cat-btn')).trim(), 'Activities', 'editing shows the picked category');
  await b.click('.cat-btn');
  await b.waitForTimeout(350);
  await b.screenshot({ path: S + 'category-picker-320.png' });
  if (await b.evaluate(() => document.querySelector('.modal').scrollWidth > document.querySelector('.modal').clientWidth)) console.log('OVERFLOW picker at 320px');
  await b.click('.cat-chips .cat-chip:has-text("Other")');
  await b.click('.modal-foot >> text=Save');
  await b.waitForSelector('.modal', { state: 'detached' });
  await tab(a, 'People');
  await a.waitForSelector('.cat-row:has-text("Other")', { timeout: 8000 }).catch(() => {});
  eq((await cats(a)).at(-1), 'Other ₹500 1 expense 5%', 'back to automatic, synced');
  await a.setViewportSize({ width: 1280, height: 800 });
  await a.waitForTimeout(300);
  await a.screenshot({ path: S + 'categories-wide.png' });

  console.log('ERRORS', errs);
  await br.close();
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
