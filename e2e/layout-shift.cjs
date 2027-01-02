// E2E check (Playwright). See e2e/README.md for how to run it.
// Nothing may jump: records every layout shift the browser reports (the CLS metric, but also
// counting shifts right after a tap) while loading and moving around, on phone and desktop, with
// real scrollbars, a slow font and network latency.
const { payerChip } = require('./helpers.cjs');
const { chromium } = require('playwright');
const BASE = process.env.E2E_BASE || 'http://127.0.0.1:5173';
const LIMIT = 0.01; // Google calls a page "good" below 0.1

(async () => {
  const br = await chromium.launch({ ignoreDefaultArgs: ['--hide-scrollbars'] });
  const errs = [];
  // Seed one trip with enough entries to scroll
  const s = await br.newPage();
  await s.goto(BASE);
  await s.fill('input[aria-label="Trip name"]', 'Shift test');
  await s.press('input[aria-label="Trip name"]', 'Enter');
  await s.fill('input[aria-label="Your name"]', 'Asha');
  await s.fill('input[aria-label="Person 2"]', 'Ravi');
  await s.click('.people-rows li:not(.closing):last-child .pn'); await s.keyboard.type('Meera');
  await s.click('text=Start the trip');
  await s.waitForSelector(':is(.me-chip, .side-me):has-text("Asha") >> visible=true');
  for (const [t, a, who] of [['Hotel', '9000', 'Asha'], ['Cab', '2400', 'Ravi'], ['Lunch', '900', 'Asha'], ['Momos', '300', 'Meera'], ['Permits', '1200', 'Asha'], ['Fuel', '1500', 'Ravi'], ['Chai', '90', 'Asha'], ['Dinner', '1800', 'Meera']]) {
    await s.click((await s.$('.fab')) ? '.fab' : 'text=Add the first expense');
    await s.fill('.modal input[aria-label="Amount"]', a);
    await s.fill('input[placeholder="Dinner, taxi, hotel…"]', t);
    await s.click(payerChip(who));
    await s.click('.modal-foot >> text=Add');
    await s.waitForSelector(`.list-item:has-text("${t}")`);
  }
  await s.waitForTimeout(1000);
  const url = s.url();
  const code = url.split('/t/')[1];
  const store = await s.evaluate(() => ({ ...localStorage }));

  const check = async (name, viewport, isMobile) => {
    const ctx = await br.newContext({ viewport, isMobile, hasTouch: isMobile });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errs.push(e.message));
    await p.addInitScript((kv) => {
      for (const [k, v] of Object.entries(kv)) if (!localStorage.getItem(k)) localStorage.setItem(k, v);
      window.__shifts = [];
      const desc = (n) => (n?.className && typeof n.className === 'string' ? `.${n.className.trim().split(/\s+/).join('.')}` : n?.nodeName || '?');
      new PerformanceObserver((l) => {
        for (const e of l.getEntries()) {
          window.__shifts.push({ v: e.value, src: e.sources.slice(0, 3).map((x) => `${desc(x.node)} ${Math.round(x.previousRect.x)},${Math.round(x.previousRect.y)}→${Math.round(x.currentRect.x)},${Math.round(x.currentRect.y)}`) });
        }
      }).observe({ type: 'layout-shift', buffered: true });
    }, store);
    await p.route(/\.woff2/, async (r) => { await new Promise((ok) => setTimeout(ok, 500)); await r.continue(); });
    const cdp = await ctx.newCDPSession(p);
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 120, downloadThroughput: -1, uploadThroughput: -1 });

    const step = async (label, fn) => {
      await fn();
      await p.waitForTimeout(900);
      const got = await p.evaluate(() => window.__shifts.splice(0));
      const sum = got.reduce((a, x) => a + x.v, 0);
      const bad = sum > LIMIT;
      if (bad) process.exitCode = 1;
      console.log(`${bad ? 'FAIL' : 'ok  '} ${name} ${label.padEnd(26)} ${sum.toFixed(4)}${sum > 0.0005 ? '  ' + got.sort((a, b) => b.v - a.v)[0].src.join(' | ') : ''}`);
    };
    const tab = (t) => p.click(`.tabs >> text=${t}`);
    await step('start page', async () => { await p.goto(BASE); await p.waitForSelector('text=Your trips'); });
    await step('home → trip', async () => { await p.click(':is(.stub-open, .pic-open)', { force: true }); await p.waitForSelector('.expense-row'); });
    await step('trip opened from a link', async () => { await p.goto(url); await p.waitForSelector('.expense-row'); });
    await step('Balances', async () => { await tab('Balances'); await p.waitForSelector('.my-summary'); });
    await step('People', async () => { await tab('People'); await p.waitForSelector('.cost-row'); });
    await step('back to Expenses', async () => { await tab('Expenses'); await p.waitForSelector('.expense-row'); });
    await step('open an expense', async () => { await p.click('.list-item:has-text("Dinner")'); await p.waitForSelector('.modal'); });
    await step('split tab: Exact', async () => { await p.click('.segmented >> text=Exact'); });
    await step('split tab: Shares', async () => { await p.click('.segmented >> text=Shares'); });
    await step('close it', async () => { await p.click('.modal-foot >> text=Cancel'); });
    await step('trip → home', async () => { await p.click('[aria-label="All trips"]:visible, .side-back:visible'); await p.waitForSelector('text=Your trips'); });
    await ctx.close();
  };
  await Promise.all([check('phone  ', { width: 400, height: 860 }, true), check('desktop', { width: 1280, height: 800 }, false)]);
  console.log('ERRORS', errs);
  await br.close();
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
