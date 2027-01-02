// E2E check (Playwright). See e2e/README.md for how to run it.
// Undo after deleting and after marking paid, online and offline, synced to a second phone;
// and the text that Share summary copies.
const { autoConfirm, payerChip } = require('./helpers.cjs');
const { chromium } = require('playwright');
const path = require('path');
const S = path.join(__dirname, 'screenshots') + '/';
require('fs').mkdirSync(S, { recursive: true });
const BASE = process.env.E2E_BASE || 'http://127.0.0.1:5173';

(async () => {
  const br = await chromium.launch();
  const errs = [];
  const mk = async () => {
    const ctx = await br.newContext({ viewport: { width: 400, height: 860 }, permissions: ['clipboard-read', 'clipboard-write'] });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errs.push(e.message));
    await autoConfirm(p);
    await p.addInitScript(() => { Object.defineProperty(navigator, 'share', { value: undefined }); }); // use the copy path
    return { ctx, p };
  };
  const ok = (cond, label) => { console.log(cond ? 'ok  ' : 'FAIL', label); if (!cond) process.exitCode = 1; };
  const tab = (p, t) => p.click(`.tabs >> text=${t}`);

  const { ctx, p: a } = await mk();
  await a.goto(BASE);
  await a.fill('input[aria-label="Trip name"]', 'Undo trip');
  await a.press('input[aria-label="Trip name"]', 'Enter');
  await a.fill('input[aria-label="Your name"]', 'Asha');
  await a.fill('input[aria-label="Person 2"]', 'Ravi');
  await a.click('text=Start the trip');
  await a.waitForSelector(':is(.me-chip, .side-me):has-text("Asha") >> visible=true');
  await a.click('text=Add the first expense');
  await a.fill('.modal input[aria-label="Amount"]', '900');
  await a.fill('input[placeholder="Dinner, taxi, hotel…"]', 'Hotel');
  await a.click(payerChip('Asha'));
  await a.click('.modal-foot >> text=Add');
  await a.waitForSelector('.expense-row:has-text("Hotel")');
  const { p: b } = await mk();
  await b.goto(a.url());
  await b.click('.pick:has-text("Ravi")');
  await b.waitForSelector('.expense-row:has-text("Hotel")');

  // Delete, then undo
  await a.click('.expense-row:has-text("Hotel")');
  await a.click('.modal-foot >> text=Delete');
  await b.waitForSelector('.expense-row:has-text("Hotel")', { state: 'detached' });
  await a.screenshot({ path: S + 'undo-1-toast.png' });
  await a.click('.toast-undo');
  await b.waitForSelector('.expense-row:has-text("Hotel")');
  ok(!(await a.$('text=/Recently deleted/')), 'undo of a delete brings it back on both phones');

  // Share summary
  await tab(a, 'Balances');
  await a.click('.share-summary');
  await a.click('.share-row:has-text("Message")');
  await a.waitForSelector('.toast:has-text("Summary copied")');
  const text = await a.evaluate(() => navigator.clipboard.readText()).then((t) => t.replaceAll('\r\n', '\n')); // Windows' clipboard changes line breaks
  console.log(text);
  ok(/^Undo trip\nTotal spent: ₹900 \(2 people\)/.test(text) && text.includes('• Ravi pays Asha ₹450') && text.endsWith(a.url()), 'summary text');

  // Mark paid, then undo
  await tab(b, 'Balances');
  await a.click('.my-summary >> text=Got it');
  await b.waitForSelector("text=You're all settled up");
  await a.screenshot({ path: S + 'undo-2-paid.png' });
  await a.click('.toast-undo');
  await b.waitForSelector('.my-summary >> text=I paid');
  ok(true, 'undo of Mark paid returns the debt on both phones');

  // The same offline: instant message, instant undo, nothing left stuck; and it syncs later
  await ctx.setOffline(true);
  await a.click('.my-summary >> text=Got it');
  await a.waitForSelector('.toast:has-text("Payment recorded")', { timeout: 3000 });
  await a.click('.toast-undo');
  await a.waitForSelector('.my-summary >> text=Got it', { timeout: 3000 });
  ok(await a.isEnabled('.my-summary .btn:has-text("Got it")'), 'offline: recorded and undone at once, button not stuck');
  await a.click('.my-summary >> text=Got it');
  await a.waitForSelector("text=You're all settled up", { timeout: 3000 });
  await ctx.setOffline(false);
  await b.waitForSelector("text=You're all settled up", { timeout: 45000 });
  await a.waitForTimeout(1000);
  ok(!(await a.$('.toast.bad')), 'offline payment synced to the other phone');

  await a.setViewportSize({ width: 320, height: 700 });
  if (await a.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)) console.log('OVERFLOW balances at 320px');
  await a.waitForTimeout(300);
  await a.screenshot({ path: S + 'undo-3-320.png' });
  console.log('ERRORS', errs);
  await br.close();
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
