const { autoConfirm, payerChip } = require('./helpers.cjs');
// E2E check (Playwright). See e2e/README.md for how to run it.
const path = require('path');
const SHOTS = path.join(__dirname, 'screenshots') + '/';
require('fs').mkdirSync(SHOTS, { recursive: true });
const { chromium } = require('playwright');
const S = SHOTS;
const BASE = process.env.E2E_BASE || (process.env.E2E_BASE || 'http://127.0.0.1:5173');
const WIDTHS = [320, 390, 768, 1280];
const only = process.argv[2]; // optional: screenshot only this width

(async () => {
  const br = await chromium.launch();
  const errs = [];
  const ctx = await br.newContext({ viewport: { width: 390, height: 844 } });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errs.push(e.message));
  p.on('dialog', (d) => d.accept()); await autoConfirm(p);

  // Seed a stress trip
  await p.goto(BASE);
  await p.fill('input[aria-label="Trip name"]', 'Himachal Backpacking Adventure with the College Gang 2026');
  await p.press('input[aria-label="Trip name"]', 'Enter');
  const names = ['Aditya Rajagopalan', 'Bob', 'Christopher Montgomery', 'Dee', 'Eshwar', 'Farhan Akhtar Khan', 'Gita', 'Hrithik'];
  await p.fill('input[aria-label="Your name"]', names[0]);
  for (let i = 1; i < names.length; i++) {
    if (i >= 2) await p.click('.people-rows li:not(.closing):last-child .pn');
    await p.fill(`.people-rows li:nth-child(${i + 1}) input`, names[i]);
  }
  await p.click('text=Start the trip');
  await p.waitForSelector(`:is(.me-chip, .side-me):has-text("${names[0]}") >> visible=true`);
  const add = async (title, amt, payer) => {
    await p.click((await p.$('.fab')) ? '.fab' : 'text=Add the first expense');
    await p.fill('input[placeholder="Dinner, taxi, hotel…"]', title);
    await p.fill('.money-input >> nth=0 >> input', amt);
    await p.click(payerChip(payer));
    await p.click('.modal-foot >> text=Add');
    await p.waitForSelector(`.list-item:has-text("${title.slice(0, 20)}")`);
  };
  await add('Hotel booking at the riverside cottage in Kasol for three nights', '125000.50', 'Christopher Montgomery');
  await add('Taxi', '3200', 'Bob');
  await add('Dinner', '8999.99', 'Aditya Rajagopalan (you)');
  const url = p.url();

  const report = [];
  for (const w of WIDTHS) {
    if (only && String(w) !== only) continue;
    await p.setViewportSize({ width: w, height: w < 700 ? 844 : 900 });
    const shot = async (name, full = true) => {
      const overflow = await p.evaluate(() => {
        const vw = document.documentElement.clientWidth;
        const bad = [];
        for (const el of document.querySelectorAll('body *')) {
          if (el.closest('.world')) continue; // a round world that turns, cut off at the page's edges on purpose
          const r = el.getBoundingClientRect();
          if (r.width && (r.right > vw + 1 || r.left < -1) && getComputedStyle(el).position !== 'fixed') {
            // ignore children of horizontally scrollable containers
            let q = el.parentElement, scroller = false;
            while (q) { const o = getComputedStyle(q).overflowX; if (o === 'auto' || o === 'scroll') { scroller = true; break; } q = q.parentElement; }
            if (!scroller) bad.push(`${el.tagName.toLowerCase()}.${el.className} r=${Math.round(r.right)}`);
          }
        }
        if (document.documentElement.scrollWidth > vw) bad.unshift('the page itself');
        return { scrollW: document.documentElement.scrollWidth, vw, bad: bad.slice(0, 5) };
      });
      report.push(`${w} ${name}: scrollW=${overflow.scrollW} vw=${overflow.vw} ${overflow.bad.length ? 'OVERFLOW ' + overflow.bad.join(', ') : 'ok'}`);
      await p.screenshot({ path: `${S}${w}-${name}.png`, fullPage: full });
    };
    await p.goto(BASE);
    await p.waitForSelector('text=Start a new trip');
    await shot('home');
    await p.click('text=Start a new trip');
    await p.waitForSelector('text=Start the trip');
    await shot('new-trip');
    await p.goto(url);
    await p.waitForSelector('.expense-list');
    await shot('expenses');
    await p.click('.fab');
    await p.click('.segmented >> text=Exact');
    await shot('modal-exact', false);
    await p.click('.segmented >> text=Shares');
    await shot('modal-shares', false);
    await p.click('.modal-foot >> text=Cancel');
    await p.click('.tabs >> text=Balances');
    await shot('balances');
    await p.click('.my-summary >> text=Not you?');
    await shot('who', false);
    await p.click(`.pick:has-text("${names[0]}")`);
    await p.click('.my-summary .icon-btn >> nth=0');
    await shot('modal-payment', false);
    await p.click('.modal-foot >> text=Cancel');
    await p.click('.tabs >> text=People');
    await shot('people');
  }
  // Bottom bar: icon and label need clear space inside the highlight, also sideways
  for (const [width, height] of only ? [] : [[320, 640], [390, 844], [740, 360], [320, 500]]) {
    await p.setViewportSize({ width, height });
    await p.goto(url);
    await p.waitForSelector('.expense-list');
    await p.waitForTimeout(300);
    const room = await p.evaluate(() => {
      const pill = document.querySelector('.tabs .slide-thumb').getBoundingClientRect();
      const parts = [...document.querySelectorAll('.tabs button.active svg, .tabs button.active > span')].map((e) => e.getBoundingClientRect());
      const min = (k) => Math.min(...parts.map((r) => r[k])), max = (k) => Math.max(...parts.map((r) => r[k]));
      return { top: min('top') - pill.top, bottom: pill.bottom - max('bottom'), side: Math.min(min('left') - pill.left, pill.right - max('right')) };
    });
    const good = room.top >= 7.5 && room.bottom >= 7.5 && room.side >= 4 && Math.abs(room.top - room.bottom) <= 1;
    report.push(`${good ? 'ok  ' : 'FAIL'} tab bar room at ${width}x${height}: ${JSON.stringify(room)}`);
    if (!good) process.exitCode = 1;
  }
  // Sidebar: stays put to the very end of the page, and scrolls by itself when it's too tall
  for (const [width, height] of only ? [] : [[852, 320], [900, 360], [932, 430], [1280, 700]]) {
    await p.setViewportSize({ width, height });
    await p.goto(url);
    await p.waitForSelector('.expense-list');
    await p.waitForTimeout(400);
    const at = () => p.evaluate(() => {
      const top = document.querySelector('.side-top').getBoundingClientRect().top, bar = document.querySelector('.sidebar');
      bar.scrollTop = 1e6;
      const last = document.querySelector('.side-invite').getBoundingClientRect().bottom <= innerHeight;
      bar.scrollTop = 0;
      return { top: Math.round(top), reachable: last, y: Math.round(scrollY) };
    });
    const start = await at();
    if (width === 900) await p.screenshot({ path: `${S}sideways-top.png` });
    await p.evaluate(() => window.scrollTo(0, 1e6));
    await p.waitForTimeout(200);
    const end = await at();
    if (width === 900) await p.screenshot({ path: `${S}sideways-end.png` });
    // Sideways there's also a floating Add button, clear of the end of the list, on Expenses only
    const float = await p.evaluate(() => {
      const f = document.querySelector('.fab-float')?.getBoundingClientRect();
      const last = [...document.querySelectorAll('.expense-list .list-item')].at(-1).getBoundingClientRect();
      return f ? { inside: f.right <= innerWidth && f.bottom <= innerHeight, clear: last.bottom <= f.top } : null;
    });
    let floatOk = height > 520 ? !float : Boolean(float?.inside && float.clear);
    if (float) {
      await p.click('.fab-float');
      await p.waitForSelector('.modal');
      await p.click('.modal-foot >> text=Cancel');
      await p.waitForSelector('.modal', { state: 'detached' });
      await p.click('.tabs >> text=Balances');
      floatOk &&= await p.waitForSelector('.fab-float', { state: 'detached', timeout: 2000 }).then(() => true, () => false);
    }
    const good = floatOk && start.reachable && end.reachable && start.top === end.top && (height > 500 || end.y > 50);
    report.push(`${good ? 'ok  ' : 'FAIL'} sidebar at ${width}x${height}: ${JSON.stringify([start, end, float])}`);
    if (!good) process.exitCode = 1;
  }

  // Sideways with a camera notch: nothing readable or tappable under it, on any tab
  // (rows that scroll sideways are clipped by their card or form, so their hidden items don't count)
  const cdp = await ctx.newCDPSession(p);
  const NOTCH = 59;
  await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { left: NOTCH, right: NOTCH, bottom: 21 } });
  for (const [width, height] of only ? [] : [[667, 375], [780, 360], [852, 393], [932, 430]]) {
    await p.setViewportSize({ width, height });
    await p.goto(url);
    await p.waitForSelector('.expense-list');
    const bad = [];
    const look = async (where) => {
      await p.waitForTimeout(450);
      bad.push(...await p.evaluate(([notch, at]) => [...document.querySelectorAll('button, a, input, h1, h2, .card, .tabs, .avatar')]
        .filter((e) => { const r = e.getBoundingClientRect(); return r.width && !e.closest('.strip, .chip-row') && (r.left < notch - 1 || r.right > innerWidth - notch + 1); })
        .map((e) => `${at}: ${e.tagName}.${e.className}`).slice(0, 3), [NOTCH, where]));
    };
    await look('expenses');
    if (width === 852) await p.screenshot({ path: `${S}notch-sidebar.png` });
    if (width === 780) await p.screenshot({ path: `${S}notch-bar.png` });
    await p.click('.fab');
    await look('add expense');
    if (width === 780) await p.screenshot({ path: `${S}notch-form.png` });
    await p.click('.modal-foot >> text=Cancel');
    await p.waitForSelector('.modal', { state: 'detached' });
    for (const t of ['Balances', 'People']) { await p.click(`.tabs >> text=${t}`); await look(t); }
    await p.goto(BASE);
    await look('home');
    report.push(`${bad.length ? 'FAIL' : 'ok  '} clear of the notch at ${width}x${height} ${bad.join(', ')}`);
    if (bad.length) process.exitCode = 1;
  }
  console.log(report.join('\n'));
  console.log('ERRORS', errs);
  await br.close();
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
