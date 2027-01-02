// E2E check (Playwright). See e2e/README.md for how to run it.
// Opening a trip by its code: a loader while it's looked up, and a clear message, in view, when it can't be.
const { chromium } = require('playwright');
const BASE = process.env.E2E_BASE || 'http://127.0.0.1:5173';

(async () => {
  const br = await chromium.launch();
  const errs = [];
  const ok = (label, good, got) => { console.log(good ? 'ok  ' : 'FAIL', label, good ? '' : JSON.stringify(got)); if (!good) process.exitCode = 1; };
  const open = async ({ width = 412, height = 800, trips } = {}) => {
    const phone = width < 840;
    const ctx = await br.newContext({ viewport: { width, height }, isMobile: phone, hasTouch: phone });
    const p = await ctx.newPage();
    p.setDefaultTimeout(16000);
    p.on('pageerror', (e) => errs.push(e.message));
    if (trips) await p.addInitScript((t) => { localStorage.recentTrips = t; }, JSON.stringify(trips));
    await p.goto(BASE);
    await p.waitForSelector('.home[data-ready]');
    await p.waitForTimeout(500);
    return p;
  };
  // The server answers after `ms`, or never
  const slow = async (p, ms) => {
    const held = [];
    await p.route(/:8080\//, async (r) => { if (ms === Infinity) { held.push(r); return; } await new Promise((d) => { setTimeout(d, ms); }); await r.continue().catch(() => {}); });
    return async () => { await p.unroute(/:8080\//); for (const r of held) await r.abort().catch(() => {}); };
  };
  const look = async (p, code) => { await p.fill('.join-row input', code); await p.click('.join-go'); };
  const error = async (p) => { await p.waitForSelector('.join-error'); await p.waitForTimeout(350); return p.innerText('.join-error'); };
  const state = (p) => p.evaluate(() => {
    const q = (s) => document.querySelector(s), b = q('.join-go');
    return { busy: b.getAttribute('aria-busy') === 'true' && getComputedStyle(b.querySelector('i')).opacity > 0.9 && getComputedStyle(b.querySelector('span')).opacity < 0.1, width: b.offsetWidth, top: Math.round(q('.join-row').getBoundingClientRect().top), focus: document.activeElement === q('.join-row input') };
  });

  const a = await open();
  await a.fill('input[aria-label="Trip name"]', 'Goa');
  await a.fill('input[aria-label="Your name"]', 'Asha');
  await a.click('text=Start the trip');
  await a.waitForURL(/\/t\//);
  const code = a.url().split('/t/')[1];
  await a.waitForTimeout(1500);

  const right = async () => {
    const p = await open();
    const before = await state(p);
    const calm = await slow(p, 2200); // two answers: well past the 3s after which it says so
    await look(p, code.toLowerCase());
    await p.waitForTimeout(300);
    const now = await state(p);
    ok('a loader on the button, which keeps its size', now.busy && now.width === before.width, [before, now]);
    ok('the keyboard stays open', now.focus, now);
    await p.waitForSelector('.join-slow');
    ok('a slow connection: says it is still looking', /Still looking/.test(await p.innerText('.join-slow')));
    await p.waitForURL(/\/t\//);
    await calm();
    ok('then the trip opens', await p.waitForSelector('.modal .pick, .hero-card').then(() => true, () => false));
  };

  const wrong = async () => {
    for (const [width, height, trips] of [[412, 800], [360, 640], [412, 800, [{ code: 'ABCDEFGH22', name: 'Flat', people: ['Asha'] }]], [1280, 800]]) {
      const p = await open({ width, height, trips });
      const label = `${width}×${height}${trips ? ' with trips' : ''}`;
      await p.click('.join-row input');
      const before = await state(p);
      await look(p, 'ABC');
      ok(`${label}: too short`, /too short/.test(await error(p)));
      await look(p, 'ZZZZZZZZZZ');
      await p.waitForFunction(() => /No trip has/.test(document.querySelector('.join-error:not(.closing *)')?.textContent));
      await p.waitForTimeout(350);
      const after = await state(p);
      ok(`${label}: no such trip, and it can be tried again`, !after.busy && after.focus, after);
      const where = await p.evaluate(() => { const e = document.querySelector('.join-error').getBoundingClientRect(), r = document.querySelector('.join-row').getBoundingClientRect(); return { above: e.bottom <= r.top + 1, seen: e.top >= 0 && r.bottom <= innerHeight }; });
      ok(`${label}: said above the field, both in view`, where.above && where.seen, where);
      ok(`${label}: the field stays put (or it would slide behind the keyboard)`, after.top === before.top, after.top - before.top);
      await p.fill('.join-row input', 'ZZZ');
      ok(`${label}: gone once they type`, await p.waitForSelector('.join-error', { state: 'detached' }).then(() => true, () => false));
    }
    const p = await open();
    await look(p, 'HELLO10OIL');
    ok('letters our codes never have: says which', /0, O, 1 or I/.test(await error(p)));
  };

  const offline = async () => {
    const p = await open();
    await p.context().setOffline(true);
    await look(p, code);
    ok('no connection: says so', /Can't reach the server/.test(await error(p)));
    await p.context().setOffline(false);
    await p.click('.join-go');
    ok('back online: the same button works', await p.waitForURL(/\/t\//).then(() => true, () => false));
  };

  const hangs = async () => {
    const p = await open();
    const calm = await slow(p, Infinity);
    await look(p, code);
    const t0 = Date.now();
    ok('no answer at all: gives up and says so', /Can't reach the server/.test(await error(p)) && Date.now() - t0 < 14000, Date.now() - t0);
    await calm();
    await p.click('.join-go');
    ok('and works once it is back', await p.waitForURL(/\/t\//).then(() => true, () => false));
  };

  // The field is a runway while it looks, like the Start button; with reduced motion only the loader
  const plane = async () => {
    const watch = (p) => p.evaluate(() => {
      window.__flew = 0;
      window.__run = new Set();
      new MutationObserver((l) => l.forEach((m) => m.addedNodes.forEach((n) => { if (n.className === 'takeoff') window.__flew++; }))).observe(document.body, { childList: true });
      const f = () => { const r = document.querySelector('.join-run'); if (r) window.__run.add(Number(getComputedStyle(r).opacity).toFixed(2)); requestAnimationFrame(f); };
      f();
    });
    const run = (p) => p.evaluate(() => { const r = document.querySelector('.join-run'); return r && getComputedStyle(r).display !== 'none' ? { shown: Number(getComputedStyle(r).opacity), plane: Number(getComputedStyle(r.querySelector('.h-plane')).opacity) } : null; });
    const trips = [{ code: 'ABCDEFGH22', name: 'Flat', people: ['Asha'] }];
    for (const more of [{}, { width: 320, height: 640, trips }, { width: 1280 }, { width: 1440, height: 900, trips }]) {
      const label = `${more.width || 412}${more.trips ? ' with trips' : ''}`;
      const p = await open(more);
      await p.fill('.join-row input', code);
      await p.waitForSelector('.join-run .h-plane', { state: 'attached' });
      await p.waitForTimeout(300);
      await watch(p);
      const before = await run(p);
      await slow(p, 700);
      await p.click('.join-go');
      await p.waitForTimeout(450);
      const now = await run(p);
      ok(`${label}: the field is the runway, with the plane on it`, before.shown === 0 && now.shown === 1 && now.plane === 1, [before, now]);
      ok(`${label}: it fades in`, await p.evaluate(() => window.__run.size) > 3);
      await p.waitForURL(/\/t\//);
      ok(`${label}: one plane lifts off`, await p.evaluate(() => window.__flew) === 1);
      await p.click('.pick:has-text("Asha")');
      ok(`${label}: "Who are you?" can be answered meanwhile`, await p.waitForSelector(':is(.me-chip, .side-me):has-text("Asha") >> visible=true').then(() => true, () => false));
      ok(`${label}: and it's gone after`, await p.waitForSelector('.takeoff', { state: 'detached', timeout: 5000 }).then(() => true, () => false));
    }
    // How long from the tap until the trip opens, and how long the plane was in the air by then
    const times = async (ms) => {
      const p = await open();
      await p.fill('.join-row input', code);
      await p.waitForSelector('.join-run .h-plane', { state: 'attached' });
      await p.waitForTimeout(500);
      if (ms) await slow(p, ms);
      await p.evaluate(() => {
        document.querySelector('.join-go').addEventListener('click', () => { window.__tap = performance.now(); });
        new MutationObserver(() => { if (!window.__up && document.querySelector('.takeoff')) window.__up = performance.now(); }).observe(document.body, { childList: true });
        const push = history.pushState;
        history.pushState = function pushState(...a) { window.__open ??= performance.now(); return push.apply(this, a); };
      });
      await p.click('.join-go');
      await p.waitForURL(/\/t\//);
      await p.waitForSelector('.takeoff', { state: 'attached' });
      return p.evaluate(() => ({ open: Math.round(window.__open - window.__tap), air: Math.round(window.__open - window.__up) }));
    };
    const [quick, late] = await Promise.all([times(0), times(1100)]);
    ok('a quick trip: opens once the plane is well in the air', quick.open >= 1250 && quick.open < 1700 && quick.air > 400, quick);
    ok('a slow one: opens the moment it is there, nothing added for the plane', late.open > 1900 && late.air < 150, late);
    const none = await open();
    await none.fill('.join-row input', 'ZZZZZZZZZZ');
    await none.waitForSelector('.join-run .h-plane', { state: 'attached' });
    await watch(none);
    await none.click('.join-go');
    await error(none);
    const after = await run(none);
    ok('no such trip: the plane stays on the ground, and the code is there to correct', after.shown === 0 && after.plane === 0 && await none.inputValue('.join-row input') === 'ZZZZZZZZZZ' && !(await none.evaluate(() => window.__flew)), after);
    const calm = await open({ width: 1280 });
    await calm.emulateMedia({ reducedMotion: 'reduce' });
    await watch(calm);
    await look(calm, code);
    await calm.waitForURL(/\/t\//);
    await calm.waitForTimeout(600);
    ok('reduced motion: no plane', !(await calm.evaluate(() => window.__flew)));
  };

  // All windows share one connection: one that's stuck in the first mustn't keep the second waiting
  const another = async () => {
    const p = await open();
    await slow(p, Infinity);
    await p.goto(`${BASE}/t/ABCDEFGH22`);
    await p.waitForTimeout(3000);
    const q = await p.context().newPage();
    await q.goto(BASE);
    await q.waitForSelector('.home[data-ready]');
    await look(q, code);
    const t0 = Date.now();
    ok('another window is stuck: this one still opens the trip', await q.waitForSelector('.modal .pick, .hero-card').then(() => true, () => false), Date.now() - t0);
    console.log(`     after ${Date.now() - t0}ms`);
  };

  await Promise.all([right(), wrong(), offline(), hangs(), another(), plane()]);
  console.log('ERRORS', errs);
  if (errs.length) process.exitCode = 1;
  await br.close();
})().catch((e) => { console.log('FAIL', e.message); process.exit(1); });
