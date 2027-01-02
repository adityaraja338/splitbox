// E2E check (Playwright). See e2e/README.md for how to run it.
// MANDATORY rule in CLAUDE.md: every animation holds 60 fps. Two checks on a phone-sized screen:
// 1. What animates: only properties the graphics chip handles alone (translate, scale, opacity…).
//    Colours are fine on small controls. Anything that moves the layout or redraws a blur fails.
// 2. What it costs: the page's own work per frame, on a processor slowed down 4×, must fit in 16.7ms.
// Also checks that the bottom bar folds and opens. Run it alone: other load skews the timings.
const { chromium } = require('playwright');
const { openTab } = require('./helpers.cjs');
const BASE = process.env.E2E_BASE || 'http://127.0.0.1:5173';
const FRAME = 1000 / 60;
const SMOOTH = /^(transform|translate|scale|rotate|opacity|visibility)$/;
const SMALL = /^(color|fill|stroke|backgroundColor|border\w*Color|outline\w*|boxShadow|fillOpacity)$/; // repaints only the control itself
const MAX_AREA = 0.12; // …which may cover this much of the screen

(async () => {
  const br = await chromium.launch();
  const ctx = await br.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  const say = (good, text) => { console.log(good ? 'ok  ' : 'FAIL', text); if (!good) process.exitCode = 1; };

  await p.goto(BASE);
  await p.fill('input[aria-label="Trip name"]', 'Smooth');
  await p.press('input[aria-label="Trip name"]', 'Enter');
  await p.fill('input[aria-label="Your name"]', 'Asha');
  await p.fill('input[aria-label="Person 2"]', 'Ravi');
  await p.click('text=Start the trip');
  await p.waitForSelector(':is(.me-chip, .side-me):has-text("Asha") >> visible=true');
  await p.waitForSelector('.modal', { state: 'detached' });
  const tripCode = p.url().split('/t/')[1];
  const add = async (title, amount) => {
    await p.click('.fab, button:has-text("Add the first expense")');
    await p.fill('.modal input[aria-label="Amount"]', String(amount));
    await p.fill('input[placeholder="Dinner, taxi, hotel…"]', title);
    await p.click('.modal-foot >> text=Add');
    await p.waitForSelector('.modal', { state: 'detached' });
  };
  // The balance and Add come in with the first expense and leave with the last one
  await p.evaluate(() => {
    window.__seen = [];
    document.addEventListener('animationstart', (e) => { if (e.target.matches('.bal, .bottom-bar .fab')) window.__seen.push(`${e.target.className.split(' ')[0]} ${e.animationName}`); });
  });
  const moved = (name) => p.evaluate((n) => ['bal', 'fab'].every((c) => window.__seen.includes(`${c} ${n}`)), name);
  await add('First', 100);
  await p.waitForSelector('.fab');
  say(await moved('pop-in'), 'the first expense brings the balance and Add in gradually');
  await p.click('.expense-row');
  await p.click('.modal >> text=Delete');
  if (await p.locator('.confirm-ok').isVisible()) await p.click('.confirm-ok');
  await p.waitForSelector('.fab', { state: 'detached' });
  say(await moved('fade-out') && !(await p.$('.bal')), 'deleting the last one takes them away gradually');
  for (let i = 1; i <= 14; i++) await add(`Item ${i}`, i * 100);
  await p.waitForTimeout(500);

  const cdp = await ctx.newCDPSession(p);
  await cdp.send('Performance.enable');
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  const work = async () => {
    const m = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((x) => [x.name, x.value]));
    return (m.LayoutDuration + m.RecalcStyleDuration) * 1000;
  };

  const slow = []; // frames that came late, with the processor slowed down
  let total = 0;
  // `own`: it moves by itself (requestAnimationFrame), so every frame counts, not only those with an animation of the browser's
  const during = async (label, act, own = false) => {
    await p.evaluate(([smooth, small, maxArea, every]) => {
      const ok = new RegExp(smooth), minor = new RegExp(small);
      window.__bad = new Set();
      window.__n = 0;
      window.__frames = 0;
      window.__done = false;
      const end = performance.now() + 550;
      window.__gaps = [];
      let last = 0;
      const look = (now) => {
        const list = document.getAnimations().filter((a) => a.playState === 'running');
        if (list.length || every) {
          window.__frames++;
          if (last) window.__gaps.push(now - last);
          last = now;
        } else last = 0;
        for (const a of list) {
          const el = a.effect.target;
          const pseudo = a.effect.pseudoElement || '';
          if (pseudo.startsWith('::view-transition')) continue; // pictures of the page, moved by the graphics chip
          window.__n++;
          const r = el.getBoundingClientRect();
          const area = (r.width * r.height) / (innerWidth * innerHeight);
          const props = new Set(a.effect.getKeyframes().flatMap(Object.keys));
          for (const k of ['offset', 'computedOffset', 'easing', 'composite']) props.delete(k);
          for (const k of props) {
            // <Collapse> is the one exception: what's below has to make room. Its cost is measured
            const fine = ok.test(k) || (minor.test(k) && area <= maxArea) || (k === 'gridTemplateRows' && el.matches('.collapse'));
            if (!fine) window.__bad.add(`${el.className?.baseVal ?? el.className}${pseudo} animates ${k}`);
          }
        }
        if (performance.now() < end) requestAnimationFrame(look); else window.__done = true;
      };
      requestAnimationFrame(look);
    }, [SMOOTH.source, SMALL.source, MAX_AREA, own]);
    const before = await work();
    await act();
    await p.waitForFunction(() => window.__done, null, { polling: 100 });
    const spent = await work() - before;
    const { bad, n, frames, gaps } = await p.evaluate(() => ({ bad: [...window.__bad], n: window.__n, frames: window.__frames, gaps: window.__gaps }));
    slow.push(...gaps.filter((g) => g > FRAME * 1.5).map((g) => `${label} ${Math.round(g)}ms`));
    total += gaps.length;
    const each = spent / Math.max(frames, 1);
    say(!bad.length && each < FRAME, `${label}: ${each.toFixed(1)}ms of layout work a frame${bad.length ? `, ${bad.join('; ')}` : ''}`);
    return n;
  };
  const scroll = (y) => p.evaluate((d) => window.scrollBy({ top: d, behavior: 'instant' }), y);
  const tab = (t) => p.click(`.tabs button:has-text("${t}")`);
  const folded = () => p.evaluate(() => {
    const seen = (s) => { const e = document.querySelector(s); const c = getComputedStyle(e); return c.visibility === 'visible' && +c.opacity > 0.99; };
    return seen('.tab-mini') && !seen('.tabs') ? true : seen('.tabs') && !seen('.tab-mini') ? false : 'half';
  });

  // Adding someone from the people list
  await during('add person opens', () => p.click('.strip-add'));
  await during('a name typed there', () => p.keyboard.type('Omar'));
  await during('person added', async () => { await p.click('.strip-form .add-go'); await p.waitForSelector('.strip-person:has-text("Omar")'); });
  await during('add person closes', () => p.keyboard.press('Enter'));

  // Bottom bar
  say(await folded() === false, 'the bar starts open');
  say(await during('bar folds', () => scroll(300)) > 0, 'folding is animated');
  say(await folded() === true, 'scrolling down folds it');
  const row = await p.evaluate(() => ['.tab-mini', '.bal-slim', '.fab'].map((s) => document.querySelector(s).getBoundingClientRect()).map((r) => [r.left, r.right, r.top, r.bottom].map(Math.round)));
  say(row[0][1] < row[1][0] && row[1][1] < row[2][0] && row.every((r) => r[2] === row[0][2] && r[3] === row[0][3]), `one tidy row: ${JSON.stringify(row)}`);
  await during('bar opens', () => scroll(-40));
  say(await folded() === false, 'scrolling up a little opens it');
  await scroll(200);
  await p.waitForTimeout(500);
  const y = await p.evaluate(() => scrollY);
  await during('bar opens by tapping the tab icon', () => p.click('.tab-mini'));
  say(await folded() === false && await p.evaluate(() => scrollY) === y, 'the tab icon opens it and the list stays put');
  await scroll(200);
  await p.waitForTimeout(500);
  await p.click('.bal');
  await p.waitForSelector('.my-summary');
  await p.waitForTimeout(500);
  say(await folded() === false, 'tapping the balance goes to Balances, bar open');

  // Everything else that moves
  await during('tab: People', () => tab('People'));
  await during('tab: Expenses', () => tab('Expenses'));
  await during('filter panel opens', () => p.click('.filter-btn'));
  await during('filter panel closes', () => p.click('.filter-btn'));
  await during('sheet opens', () => p.click('.fab'));
  await during('split tab', () => p.click('.modal .segmented button:has-text("Exact")'));
  await during('repeat choices open', () => p.click('.repeat-btn'));
  await during('repeat picked', () => p.click('.repeat-chips >> text=Every month'));
  await during('sum keys close', () => p.click('#exp-title'));
  await during('sum keys open', () => p.click('.modal input[aria-label="Amount"]'));
  await during('sum result', () => p.fill('.modal input[aria-label="Amount"]', '45+20'));
  await during('split by item opens', () => p.click('.modal .segmented button:has-text("Items")'));
  await during('bill line added', () => p.click('.bill-add'));
  await during('who had it', () => p.click('.bill-face >> nth=0'));
  await during('bill line removed', () => p.click('.bill-items > li:nth-child(2) .icon-btn'));
  await during('category choices open', () => p.click('.cat-btn'));
  await during('sheet closes', () => p.click('.modal-foot >> text=Cancel'));
  // Drag a row: every step of it, with a real finger
  await p.waitForTimeout(400);
  const touch = (type, y, x = 120) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  const third = p.locator('.days [data-u="row"] >> nth=2');
  await scroll((await third.boundingBox()).y - 380);
  await p.waitForTimeout(500);
  let fy = (await third.boundingBox()).y + 20;
  const finger = async (to, steps = 16) => { const from = fy; for (let i = 1; i <= steps; i++) { fy = from + ((to - from) * i) / steps; await touch('touchMove', fy); await p.waitForTimeout(16); } };
  await during('row lifted', async () => { await touch('touchStart', fy); await p.waitForTimeout(420); });
  say(await p.isVisible('.drag-ghost'), 'a held row lifts');
  say(await during('row dragged', async () => { await finger(260, 10); await finger(600, 14); }) > 0, 'the others make room gradually');
  await during('row dragged to the edge', () => finger(800, 6));
  await p.waitForSelector('.week-strip'); // the page scrolled to its end, where the earlier days are
  await p.waitForTimeout(400);
  const until = async (by, open) => { for (let i = 0; i < 60 && Boolean(await p.$('.week-strip')) !== open; i++) await finger(fy + by, 1); };
  say(await during('gap closes', () => until(-30, false)) > 0, 'closing is animated');
  say(!(await p.$('.week-strip')), 'dragged out, the gap closed');
  say(await during('gap opens', () => until(8, true)) > 0, 'opening is animated');
  say(await p.isVisible('.week-strip'), 'dragged in, it opened');
  await during('days picked', async () => { for (let i = 0; i < 24; i++) { await touch('touchMove', fy, 90 + i * 9); await p.waitForTimeout(16); } });
  say(await during('weeks go by', async () => { await touch('touchMove', fy, 20); await p.waitForTimeout(500); }) > 0, 'another week slides in');
  await during('row dropped', () => touch('touchEnd'));
  await p.waitForTimeout(400);
  await openTab(p, 'Balances');
  await p.waitForTimeout(500);
  await during('why simplify opens', () => p.click('.why-btn'));
  await during('simplify switch', () => p.click('.switch.mini input'));
  await during('person details open', () => p.click('.person-row:has-text("Ravi") .person-head'));
  await during('mark paid: toast', async () => { await p.click('.confirm-ok, .my-summary button:has-text("Mark paid"), .my-summary button:has-text("paid"), .settle button:has-text("Mark paid")'); });
  await p.waitForTimeout(400);
  if (await p.$('.modal')) await p.keyboard.press('Escape'); // the confirm sheet
  await p.waitForSelector('.modal', { state: 'detached' });
  await p.evaluate(() => window.scrollTo(0, 0));
  await p.click('.invite-btn');
  await p.waitForTimeout(400);
  await during('QR code opens', () => p.click('.share-row:has-text("QR code")'));
  await during('QR code: view only', () => p.click('.qr-panel >> text=View only'));
  await during('QR code closes', () => p.click('.qr-back'));
  await p.goto(`${BASE}/new`);
  await p.waitForTimeout(500);
  await during('import sheet opens', () => p.click('.import-link'));
  const csv = `Date,Description,Category,Cost,Currency,${Array.from({ length: 12 }, (_, i) => `P${i}`).join(',')}\n2026-12-01,Tea,General,120,INR,110${',-10'.repeat(11)}\n`;
  await during('import preview opens', () => p.setInputFiles('.import-sheet input[type=file]', { name: 'a.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) }));
  await during('import sheet closes', () => p.click('.modal-foot >> text=Cancel'));
  // Home: the bill grows as names are added
  await p.fill('.name', 'Smooth');
  await p.click('.pn');
  await during('a name typed', () => p.keyboard.type('Asha'));
  await during('a line added', async () => { await p.keyboard.press('Enter'); await p.keyboard.type('Ravi'); });
  await during('more names', async () => { for (const n of ['Meera', 'Dev', 'Zoya']) { await p.keyboard.press('Enter'); await p.keyboard.type(n, { delay: 20 }); } });
  await during('a name removed', () => p.click('.has .pn-x >> nth=1'));
  await p.waitForTimeout(400);
  await scroll(600);
  await p.waitForTimeout(300);
  await during('scrolled back up', async () => { for (let i = 0; i < 20; i++) { await scroll(-20); await p.waitForTimeout(16); } });
  // A trip starts: the plane takes off while the trip opens
  await during('the plane takes off', async () => { await p.click('.h-start'); await p.waitForSelector('.takeoff'); });
  await during('the plane flies on', () => p.waitForTimeout(300));
  await p.waitForSelector('.takeoff', { state: 'detached' });
  // The same from the code field
  const made = p.url().split('/t/')[1];
  await p.goto(BASE);
  await p.waitForSelector('[data-ready]');
  await p.fill('.join-row input', made);
  await p.waitForSelector('.join-run .h-plane', { state: 'attached' });
  await p.waitForTimeout(500);
  await p.route(/:8080/, (r) => setTimeout(() => r.continue().catch(() => {}), 300)); // long enough to see the runway
  await during('the code field becomes a runway', async () => { await p.click('.join-go'); await p.waitForTimeout(200); });
  await during('the plane takes off from it', () => p.waitForSelector('.takeoff'));
  await during('and flies on', () => p.waitForTimeout(300));
  await p.unrouteAll({ behavior: 'ignoreErrors' });
  await p.waitForSelector('.takeoff', { state: 'detached' });
  // Home: your trips
  await p.evaluate(() => { localStorage.recentTrips = JSON.stringify(Array.from({ length: 12 }, (_, i) => ({ code: `ABCDEFGH${22 + i}`, name: ['Goa', 'Flat', 'Road trip', 'Manali', 'Japan', 'Dinner'][i % 6], people: ['Asha', 'Ravi'] }))); localStorage.removeItem('met'); });
  await p.goto(BASE);
  await p.waitForSelector('[data-ready]');
  await p.waitForTimeout(500);
  await during('the headline shrinks, the trips float', async () => { for (let i = 0; i < 28; i++) { await scroll(12); await p.waitForTimeout(16); } });
  await during('code field back', () => scroll(-20));
  await scroll(5000);
  await p.waitForTimeout(400);
  await during('edit the list', () => p.click('text=Edit this list'));
  await p.waitForTimeout(2500); // the breeze dies down first: until then Playwright waits, past the measured time
  await during('a trip taken off the list', () => p.click('.wall > li:nth-child(10) .pic-x'));
  await during('to the bill', () => p.click('text=Start a new trip'));
  // How it works: the bill comes along and fills in
  await p.waitForTimeout(400);
  await during('to How it works', () => p.click('.how-link'));
  await p.waitForTimeout(400);
  for (const n of [2, 3]) await during(`step ${n} on the bill`, () => p.evaluate((i) => scrollBy(0, document.querySelectorAll('.how-steps h3')[i].getBoundingClientRect().top - innerHeight * 0.6), n - 1));
  await p.evaluate(() => scrollTo(0, 0));
  await p.waitForTimeout(400);
  await during('back from How it works', () => p.click('.h-back'));
  // Home on a computer: the wall of bills
  await p.evaluate((c) => { localStorage.recentTrips = JSON.stringify([{ code: 'ABCDEFGH22', name: 'Another', people: ['Asha'] }, { code: c, name: 'This one', people: ['Asha', 'Ravi'] }]); }, tripCode);
  await p.setViewportSize({ width: 1280, height: 800 });
  await p.goto(BASE);
  await p.waitForSelector('.wall-page[data-ready]');
  await p.waitForTimeout(900);
  await during('the breeze over the bills', () => p.waitForTimeout(400), true);
  await during('pointing at a bill', async () => { await p.mouse.move(200, 330); await p.waitForTimeout(300); }, true);
  await p.click('text=Edit this list');
  await p.waitForTimeout(400);
  await during('a bill taken off the wall', () => p.click('.wall > li:nth-child(1) .pic-x'), true);
  await p.click('text=Done');
  await p.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
  // The small world: every part of its story, and it makes way when the trip starts
  const wave = async () => { for (let i = 0; i < 30; i++) { await p.mouse.move(100 + i * 36, 640 - (i % 15) * 34); await p.waitForTimeout(16); } };
  await during('the small world, your trips', wave, true);
  await p.goto(`${BASE}/new`);
  await p.waitForSelector('.world[data-ready]');
  await p.waitForTimeout(600);
  await during('the small world, the bill', wave, true);
  // Work is counted for as long as the act takes, frames for 550ms: so in short pieces
  for (const n of ['taxi', 'plane', 'beach', 'pizza', 'night', 'home']) { await during(`the trip: ${n}`, () => p.waitForTimeout(400), true); await p.mouse.move(300, 200); await p.waitForTimeout(n === 'home' ? 100 : 3600); }
  await p.fill('.name', 'Gathered');
  await p.waitForSelector('.h-plane', { state: 'attached' });
  await during('the world makes way', () => p.click('.h-start'));
  await during('the plane takes off on a computer', () => p.waitForSelector('.takeoff'));
  await during('and flies on there', () => p.waitForTimeout(300));
  await p.waitForSelector('.trip-page');
  await p.route(/google\.firestore/, () => {}); // a server that never answers
  await p.goto(`${BASE}/t/ZZZZZZZZZZ`, { waitUntil: 'commit' });
  await p.waitForSelector('.skel-hero', { timeout: 4000 }).then(() => during('loading screen', async () => {}), () => say(false, 'loading screen not seen'));

  console.log(`frames on time: ${total - slow.length} of ${total}. Late: ${slow.join(', ') || 'none'}`);
  console.log('ERRORS', errs);
  await br.close();
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
