// E2E check (Playwright). See e2e/README.md for how to run it.
// MANDATORY rule in CLAUDE.md: whatever appears or disappears must do so gradually, both ways.
// Add a line to CHECKS for each new panel. Records the element's height on every frame.
const { chromium } = require('playwright');
const BASE = process.env.E2E_BASE || 'http://127.0.0.1:5173';

const tab = (t) => `.tabs button:has-text("${t}")`;
// [label, element, tap to open, tap to close, taps to get there first]
const CHECKS = [
  ['filter panel', '.filter-panel', '.filter-btn', '.filter-btn', [tab('Expenses')]],
  ['filter: involved/paid', '.filter-panel .collapse .segmented', '.filter-panel .person-chip:has-text("Ravi")', '.filter-panel .person-chip:has-text("Ravi")', ['.filter-btn']],
  ['filter: result line', '.filter-result', '.filter-panel button:has-text("Payments")', '.filter-panel button:has-text("All")', []],
  ['quick add person', '.strip-form', '.strip-add', '.strip-form button:has-text("Done")', []],
  ['why simplify', '.why-text', '.why-btn', '.why-btn', [tab('Balances')]],
  ['person details', '.person-detail', '.person-row:has-text("Ravi") .person-head', '.person-row:has-text("Ravi") .person-head', []],
  ['split help', '.split-help', '.segmented button:has-text("Exact")', '.segmented button:has-text("Equal")', [tab('Expenses'), '.fab']],
  ['category choices', '.cat-chips', '.cat-btn', '.cat-btn', []],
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
      await p.fill('input[placeholder="Goa 2026"]', 'Motion');
      await p.fill('input[aria-label="Your name"]', 'Asha');
      await p.fill('input[aria-label="Person 2"]', 'Ravi');
      await p.click('text=Create trip');
      await p.click('.pick:has-text("Asha")');
      for (let i = 1; i <= 6; i++) {
        await p.click((await p.$('.fab')) ? '.fab' : 'text=Add the first expense');
        await p.fill('.modal input[aria-label="Amount"]', `${i}00`);
        await p.fill('input[placeholder="Dinner, taxi, hotel…"]', `Item ${i}`);
        await p.click('.modal-foot >> text=Add');
        await p.waitForSelector('.modal', { state: 'detached' });
      }
      url = p.url();
      store = await p.evaluate(() => ({ ...localStorage }));
      await p.waitForTimeout(800);
    } else {
      await p.addInitScript((kv) => Object.entries(kv).forEach(([k, v]) => localStorage.setItem(k, v)), store);
      await p.goto(url);
      await p.waitForSelector('.exp-filter');
    }

    // Heights of the element's Collapse on every frame for 500ms after the tap
    const watch = async (sel, tap) => {
      await p.evaluate((s) => {
        window.__h = [];
        const end = performance.now() + 500;
        const f = () => {
          window.__h.push(Math.round(document.querySelector(s)?.closest('.collapse')?.getBoundingClientRect().height ?? 0));
          if (performance.now() < end) requestAnimationFrame(f); else window.__done = true;
        };
        window.__done = false;
        requestAnimationFrame(f);
      }, sel);
      await p.click(tap);
      await p.waitForFunction(() => window.__done);
      return p.evaluate(() => window.__h);
    };
    for (const [label, sel, open, close, before] of CHECKS) {
      for (const b of before) { await p.click(b); await p.waitForTimeout(450); }
      const o = await watch(sel, open);
      const full = o.at(-1);
      const c = await watch(sel, close);
      const between = (h) => new Set(h.filter((x) => x > 2 && x < full - 2)).size;
      const good = full > 10 && c.at(-1) === 0 && !(await p.$(sel))
        && (reducedMotion === 'reduce' || (between(o) >= 2 && between(c) >= 2));
      console.log(good ? 'ok  ' : 'FAIL', `${reducedMotion === 'reduce' ? 'reduced motion: ' : ''}${label}: 0→${full} in ${between(o)} steps, back in ${between(c)}, ends at ${c.at(-1)}`);
      if (!good) process.exitCode = 1;
    }
    await ctx.close();
  };
  await run('no-preference');
  await run('reduce');
  console.log('ERRORS', errs);
  await br.close();
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
