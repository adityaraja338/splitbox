// E2E check (Playwright). See e2e/README.md for how to run it.
// MANDATORY rule in CLAUDE.md: whatever appears or disappears must do so gradually, both ways.
// Add a line to CHECKS for each new panel. Records the element's height on every frame.
const { openTab } = require('./helpers.cjs');
const { chromium } = require('playwright');
const BASE = process.env.E2E_BASE || 'http://127.0.0.1:5173';

const tab = (t) => `.tabs button:has-text("${t}")`;
const budget = (v) => async (p) => { await p.fill('.budget-form input', v); await p.click('.budget-form button'); };
// [label, element, tap to open, tap to close, taps to get there first]; a tap can also be a function.
// 'fades': in a row, where its height never changes, so its opacity (in %) is measured instead
const CHECKS = [
  ['filter panel', '.filter-panel', '.filter-btn', '.filter-btn', [tab('Expenses')]],
  ['filter: involved/paid', '.filter-panel .collapse .segmented', '.filter-panel .person-chip:has-text("Ravi")', '.filter-panel .person-chip:has-text("Ravi")', ['.filter-btn']],
  ['filter: result line', '.filter-result', '.filter-panel button:has-text("Payments")', '.filter-panel button:has-text("All")', []],
  ['quick add person', '.strip-form', '.strip-add', async (p) => p.evaluate(() => document.activeElement.blur()), []],
  ['quick add circle', '.strip-add', async (p) => p.keyboard.press('Enter'), '.strip-add', ['.strip-add'], 'fades'],
  ['why simplify', '.why-text', '.why-btn', '.why-btn', [tab('Balances')]],
  ['person details', '.person-detail', '.person-row:has-text("Ravi") .person-head', '.person-row:has-text("Ravi") .person-head', []],
  ['pot sum', '.pot-sum', async (p) => p.fill('input[aria-label="Amount each"]', '500'), async (p) => p.fill('input[aria-label="Amount each"]', ''), ['.pot-start']],
  ['pot card', '.pot-body', async (p) => { await p.fill('input[aria-label="Amount each"]', '500'); await p.click('.modal-foot .primary'); }, '.toast >> text=Undo', []],
  ['budget hint', '.budget-form .error', async (p) => p.fill('.budget-form input', 'abc'), async (p) => p.fill('.budget-form input', ''), [tab('People')]],
  ['budget line', '.budget-line', budget('5000'), budget(''), []],
  ['split help', '.split-help', '.segmented button:has-text("Exact")', '.segmented button:has-text("Equal")', [tab('Expenses'), '.fab']],
  ['sum result', '.sum-total', async (p) => p.fill('.modal input[aria-label="Amount"]', '45+20'), async (p) => p.fill('.modal input[aria-label="Amount"]', '45'), []],
  ['repeat choices', '.repeat-chips', '.repeat-btn', '.repeat-btn', []],
  ['repeat note', '.repeat-note', async (p) => { await p.click('.repeat-btn'); await p.waitForTimeout(300); await p.click('.repeat-chips >> text=Every month'); }, async (p) => { await p.click('.repeat-btn'); await p.waitForTimeout(300); await p.click('.repeat-chips >> text=Never'); }, []],
  ['bill items', '.bill', '.segmented button:has-text("Items")', '.segmented button:has-text("Equal")', []],
  ['bill line', '.bill-items > li:nth-child(2) .bill-item', '.bill-add', '.bill-items > li:nth-child(2) .icon-btn', ['.segmented button:has-text("Items")']],
  ['bill sum', '.bill-sum', async (p) => p.fill('.bill-line .small-input input', '100'), async (p) => p.fill('.bill-line .small-input input', ''), []],
  ['payer amounts', '.payer-amounts', '.several-btn', '.several-btn', []],
  ['category choices', '.cat-chips', '.cat-btn', '.cat-btn', []],
  ['edit history', '.history-list', '.history-btn', '.history-btn', ['.modal-foot >> text=Cancel', '.expense-row:has-text("Item 1")']],
];

(async () => {
  const br = await chromium.launch();
  const errs = [];
  let store;
  let url;
  const run = async (reducedMotion) => {
    const ctx = await br.newContext({ viewport: { width: 400, height: 860 }, reducedMotion });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errs.push(e.message));
    if (!url) {
      await p.goto(BASE);
      await p.fill('input[aria-label="Trip name"]', 'Motion');
      await p.press('input[aria-label="Trip name"]', 'Enter');
      await p.fill('input[aria-label="Your name"]', 'Asha');
      await p.fill('input[aria-label="Person 2"]', 'Ravi');
      await p.click('text=Start the trip');
      await p.waitForSelector(':is(.me-chip, .side-me):has-text("Asha") >> visible=true');
      for (let i = 1; i <= 6; i++) {
        await p.click((await p.$('.fab')) ? '.fab' : 'text=Add the first expense');
        await p.fill('.modal input[aria-label="Amount"]', `${i}00`);
        await p.fill('input[placeholder="Dinner, taxi, hotel…"]', `Item ${i}`);
        await p.click('.modal-foot >> text=Add');
        await p.waitForSelector('.modal', { state: 'detached' });
      }
      await p.click('.expense-row:has-text("Item 1")'); // so it has a history
      await p.fill('.modal input[aria-label="Amount"]', '150');
      await p.click('.modal-foot >> text=Save');
      await p.waitForSelector('.modal', { state: 'detached' });
      url = p.url();
      store = await p.evaluate(() => ({ ...localStorage }));
      await p.waitForTimeout(800);
    } else {
      await p.addInitScript((kv) => Object.entries(kv).forEach(([k, v]) => localStorage.setItem(k, v)), store);
      await p.goto(url);
      await p.waitForSelector('.exp-filter');
    }

    // Heights of the element's Collapse on every frame for 1000ms after the tap (some taps take two steps)
    const watch = async (sel, tap, fades) => {
      await p.evaluate(([s, opacity]) => {
        window.__h = [];
        const end = performance.now() + 1000;
        const f = () => {
          const el = document.querySelector(s)?.closest('.collapse');
          window.__h.push(Math.round(!el ? 0 : opacity ? getComputedStyle(el).opacity * 100 : el.getBoundingClientRect().height));
          if (performance.now() < end) requestAnimationFrame(f); else window.__done = true;
        };
        window.__done = false;
        requestAnimationFrame(f);
      }, [sel, Boolean(fades)]);
      if (typeof tap === 'function') await tap(p); else await p.click(tap);
      await p.waitForFunction(() => window.__done);
      return p.evaluate(() => window.__h);
    };
    for (const [label, sel, open, close, before, fades] of CHECKS) {
      for (const b of before) {
        const name = b.match(/^\.tabs .*"(\w+)"/)?.[1];
        if (name) await openTab(p, name); else await p.click(b);
        await p.waitForTimeout(450);
      }
      const o = await watch(sel, open, fades);
      const full = o.at(-1);
      const c = await watch(sel, close, fades);
      const between = (h) => new Set(h.filter((x) => x > 2 && x < full - 2)).size;
      const good = full > 10 && c.at(-1) === 0 && !(await p.$(sel))
        && (reducedMotion === 'reduce' || (between(o) >= 2 && between(c) >= 2));
      console.log(good ? 'ok  ' : 'FAIL', `${reducedMotion === 'reduce' ? 'reduced motion: ' : ''}${label}: 0→${full} in ${between(o)} steps, back in ${between(c)}, ends at ${c.at(-1)}`);
      if (!good) process.exitCode = 1;
    }

    // Tabs: the highlight slides, stretches and squashes, stays inside its bar, and lands in shape
    const slide = async (label, bar, tap) => {
      await p.evaluate((s) => {
        const el = [...document.querySelectorAll(`${s} > .slide-thumb`)].at(-1);
        const at = () => { const r = el.getBoundingClientRect(); const b = el.parentElement.getBoundingClientRect(); return [r.left - b.left, r.top - b.top, r.width, r.height, b.width, b.height]; };
        window.__x = [at()];
        window.__done = false;
        const end = performance.now() + 650;
        const f = () => { window.__x.push(at()); if (performance.now() < end) requestAnimationFrame(f); else window.__done = true; };
        requestAnimationFrame(f);
      }, bar);
      await p.click(tap);
      await p.waitForFunction(() => window.__done);
      const x = await p.evaluate(() => window.__x);
      const [a, z] = [x[0], x.at(-1)];
      const k = Math.abs(z[0] - a[0]) > 5 ? 0 : 1; // moves sideways or down
      const lo = Math.min(a[k], z[k]) + 1, hi = Math.max(a[k], z[k]) - 1;
      const between = new Set(x.map((v) => Math.round(v[k])).filter((v) => v > lo && v < hi)).size;
      const sizes = x.map((v) => v[k + 2] / a[k + 2]);
      const inside = x.every((v) => v[k] > -1 && v[k] + v[k + 2] < v[k + 4] + 1);
      const shape = Math.abs(sizes.at(-1) - 1) < 0.01;
      const [min, max] = [Math.min(...sizes), Math.max(...sizes)];
      const good = Math.abs(z[k] - a[k]) > 20 && inside && shape && (reducedMotion === 'reduce' || (between >= 3 && max > 1.08 && min < 0.95));
      console.log(good ? 'ok  ' : 'FAIL', `${reducedMotion === 'reduce' ? 'reduced motion: ' : ''}${label}: ${Math.round(a[k])}→${Math.round(z[k])} in ${between} steps, size ${min.toFixed(2)}–${max.toFixed(2)}, inside ${inside}, ends in shape ${shape}`);
      if (!good) process.exitCode = 1;
    };
    await slide('split tabs slide', '.modal .segmented', '.modal .segmented button:has-text("Shares")');
    await p.click('.modal-foot >> text=Cancel');
    await p.waitForSelector('.modal', { state: 'detached' });
    if (!(await p.$('.filter-panel'))) { await p.click('.filter-btn'); await p.waitForTimeout(400); }
    await slide('filter tabs slide', '.filter-panel .segmented', '.filter-panel button:has-text("Payments")');
    await p.evaluate(() => window.scrollTo(0, 0)); // the bottom bar is open at the top
    await p.waitForTimeout(450);
    await slide('main tabs slide', '.tabs', tab('People'));
    await p.setViewportSize({ width: 1280, height: 800 });
    await p.waitForTimeout(400);
    await slide('sidebar tabs slide', '.tabs', tab('Expenses'));
    // Phone held sideways: the floating Add button fades with the tab change, both ways
    await p.setViewportSize({ width: 900, height: 360 });
    await p.waitForSelector('.fab-float');
    await p.waitForTimeout(400);
    for (const [name, shows] of [['Balances', false], ['Expenses', true]]) {
      await p.evaluate(() => {
        window.__a = new Set();
        window.__done = false;
        const end = performance.now() + 600;
        const f = () => {
          for (const a of document.getAnimations()) {
            const pseudo = a.effect?.pseudoElement || '';
            if (pseudo.includes('(fab)') || a.effect?.target?.matches?.('.fab-float')) window.__a.add(pseudo || a.animationName);
          }
          if (performance.now() < end) requestAnimationFrame(f); else window.__done = true;
        };
        requestAnimationFrame(f);
      });
      await p.click(tab(name));
      await p.waitForFunction(() => window.__done);
      const seen = await p.evaluate(() => [...window.__a]);
      const good = Boolean(await p.$('.fab-float')) === shows && (reducedMotion === 'reduce' || seen.length > 0);
      console.log(good ? 'ok  ' : 'FAIL', `${reducedMotion === 'reduce' ? 'reduced motion: ' : ''}floating Add button ${shows ? 'appears' : 'leaves'}: ${seen.join(', ') || 'no animation'}`);
      if (!good) process.exitCode = 1;
    }
    // Home page: names on the bill, messages, and trips taken off the list
    await p.setViewportSize({ width: 400, height: 860 });
    await p.goto(`${BASE}/new`);
    await p.waitForSelector('[data-ready]');
    const home = async (label, sel, tap, opens) => {
      const h = await watch(sel, tap);
      const top = Math.max(...h);
      const steps = new Set(h.filter((x) => x > 2 && x < top - 2)).size;
      const good = top > 10 && h.at(-1) === (opens ? top : 0) && (reducedMotion === 'reduce' || steps >= 2);
      console.log(good ? 'ok  ' : 'FAIL', `${reducedMotion === 'reduce' ? 'reduced motion: ' : ''}${label}: ${steps} steps, ends at ${h.at(-1)}`);
      if (!good) process.exitCode = 1;
    };
    await p.fill('.name', 'Doubles');
    await p.fill('.pn', 'Asha');
    await home('next name line', '.people-rows > li:nth-child(3)', async () => p.fill('[aria-label="Person 2"]', 'asha'), true);
    await home('same name twice', '.bill-error', '.h-start', true);
    await p.fill('[aria-label="Person 2"]', 'Ravi');
    await p.route(/:8080\//, () => {}); // no answer
    await p.click('.h-start');
    await p.waitForTimeout(2600);
    // A toast comes in and goes out gradually, moving and fading
    const toast = async (label, sel, tap) => {
      const seen = p.evaluate((s) => new Promise((done) => {
        const all = new Set();
        const end = performance.now() + 1500;
        const f = () => {
          const el = document.querySelector(s);
          if (el) all.add(Number(getComputedStyle(el).opacity).toFixed(2));
          if (performance.now() < end) requestAnimationFrame(f); else done(all.size);
        };
        f();
      }), sel);
      await tap?.();
      const n = await seen;
      const good = reducedMotion === 'reduce' || n > 3;
      console.log(good ? 'ok  ' : 'FAIL', `${reducedMotion === 'reduce' ? 'reduced motion: ' : ''}${label}: ${n} steps`);
      if (!good) process.exitCode = 1;
    };
    await toast('slow connection, when starting a trip', '.toast:not(.closing)');
    await p.waitForSelector('.toast.bad');
    await p.waitForTimeout(500);
    await toast('and its message leaves', '.toast.closing', () => p.fill('.name', 'Doubles!'));
    await p.unrouteAll({ behavior: 'ignoreErrors' });
    await p.goto(`${BASE}/new`);
    await p.waitForSelector('[data-ready]');
    await p.fill('.name', 'Doubles');
    await p.fill('.pn', 'Asha');
    await p.fill('[aria-label="Person 2"]', 'asha');
    await p.waitForTimeout(400);
    await p.evaluate(() => { document.querySelector('.people-rows > li:nth-child(2)').id = 'gone'; });
    await home('name line removed', '#gone', '#gone .pn-x', false);
    await p.goto(BASE);
    await p.waitForSelector('.wall');
    await home('code too short', '.join-error', async () => { await p.fill('.join-row input', 'AB'); await p.click('.join-row button'); }, true);
    await p.click('text=Edit this list');
    await p.evaluate(() => { document.querySelector('.wall > li').id = 'going'; });
    await toast('trip taken off the list', '#going', () => p.click('#going .pic-x'));
    // The same on a computer
    await p.addInitScript(() => { localStorage.recentTrips = JSON.stringify(['Goa', 'Flat', 'Manali'].map((name, i) => ({ code: `ABCDEFGH2${i + 2}`, name, people: ['Asha'], at: 1 }))); });
    await p.setViewportSize({ width: 1280, height: 800 });
    await p.goto(BASE);
    await p.waitForSelector('.wall');
    await home('wall: code too short', '.join-error', async () => { await p.fill('.join-row input', 'AB'); await p.click('.join-go'); }, true);
    await p.click('text=Edit this list');
    await p.evaluate(() => { document.querySelector('.wall > li:nth-child(2)').id = 'leaves'; });
    await toast('wall: trip taken off', '#leaves', () => p.click('#leaves .pic-x'));
    await ctx.close();
  };
  await run('no-preference');
  await run('reduce');
  console.log('ERRORS', errs);
  await br.close();
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
