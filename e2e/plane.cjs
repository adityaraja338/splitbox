// E2E check (Playwright). See e2e/README.md for how to run it.
// The plane that takes off when a trip starts, on phones and computers.
const { chromium } = require('playwright');
const BASE = process.env.E2E_BASE || 'http://127.0.0.1:5173';

(async () => {
  const br = await chromium.launch();
  const errs = [];
  const ok = (label, good, got) => { console.log(good ? 'ok  ' : 'FAIL', label, good ? '' : JSON.stringify(got)); if (!good) process.exitCode = 1; };
  const open = async ({ width, height, ...more }) => {
    const p = await (await br.newContext({ viewport: { width, height }, ...more })).newPage();
    p.setDefaultTimeout(10000);
    p.on('pageerror', (e) => errs.push(e.message));
    await p.addInitScript(() => { localStorage.met = '1'; });
    await p.goto(BASE);
    await p.waitForSelector('.home[data-ready]');
    return p;
  };
  // One plane, when a trip starts
  const takeoff = async () => {
    const go = async (more = {}, before) => {
      const p = await open({ width: 412, height: 800, isMobile: true, hasTouch: true, ...more });
      const got = [];
      p.on('request', (r) => { if (/thing-\w+[.-].*webp/.test(r.url()) && r.resourceType() === 'image') got.push(r.url().match(/thing-(\w+)/)[1]); });
      await p.evaluate(() => {
        window.__way = []; window.__planes = 0;
        new MutationObserver((l) => l.forEach((m) => m.addedNodes.forEach((n) => { if (n.className === 'takeoff') { window.__planes++; window.__t = performance.now(); } }))).observe(document.body, { childList: true });
        const f = () => { const i = document.querySelector('.takeoff img'); if (i) { const m = new DOMMatrix(getComputedStyle(i).transform); window.__way.push([Math.round(m.e), Math.round(m.f)]); } requestAnimationFrame(f); };
        f();
      });
      const none = !got.length;
      await p.fill('.name', 'Goa');
      await p.fill('.pn >> nth=0', 'Asha');
      await p.waitForTimeout(600);
      await before?.(p);
      const start = await p.locator('.h-start').boundingBox();
      await p.click('.h-start');
      return { p, got, none, start };
    };
    const planes = (p) => p.evaluate(() => window.__planes);
    const a = await go();
    ok('phones: no pictures before a trip has a name', a.none, a.got);
    // Straight through the plane itself, in the air
    const through = await a.p.evaluate(() => new Promise((r) => { const f = () => { const i = document.querySelector('.takeoff img')?.getBoundingClientRect(); if (!i || i.left < 100 || document.querySelector('html[data-nav]')) return requestAnimationFrame(f); return r(!document.elementFromPoint(i.left + i.width / 2, i.top + i.height / 2)?.closest('.takeoff')); }; f(); }));
    ok('phones: taps go through it', through);
    await a.p.click('.me-chip');
    ok('phones: and so does a tap', await a.p.waitForSelector('.pick').then(() => true, () => false));
    await a.p.waitForSelector('.takeoff', { state: 'detached' });
    const way = await a.p.evaluate(() => window.__way);
    ok('phones: one plane, and no other picture', await planes(a.p) === 1 && a.got.join() === 'plane', a.got);
    ok('it goes out at the top right', new Set(way.map(String)).size > 15 && way.at(-1)[0] > 440 && way.at(-1)[1] < way[0][1] - 300, [way.length, way[0], way.at(-1)]);
    const from = way[0];
    ok('it lifts off from the button', from[0] > a.start.x && from[0] < a.start.x + a.start.width / 2 && Math.abs(from[1] - a.start.y - a.start.height / 2) < 8, [from, a.start]);
    const pc = await go({ width: 1280, isMobile: false, hasTouch: false });
    await pc.p.waitForSelector('.trip-page');
    await pc.p.waitForSelector('.takeoff', { state: 'detached' });
    const far = await pc.p.evaluate(() => window.__way);
    ok('computers: one plane, off the button and out at the top right', await planes(pc.p) === 1 && far[0][0] > pc.start.x && far[0][0] < pc.start.x + pc.start.width / 2 && Math.abs(far[0][1] - pc.start.y - pc.start.height / 2) < 8 && far.at(-1)[0] > 1300 && far.at(-1)[1] < 120, [pc.start, far[0], far.at(-1)]);
    const calm = await go({ reducedMotion: 'reduce' });
    await calm.p.waitForSelector('.me-chip');
    ok('reduced motion: no plane', !(await planes(calm.p)));
    const noPicture = await open({ width: 412, height: 800, isMobile: true, hasTouch: true });
    await noPicture.route(/thing-plane/, (r) => r.abort());
    await noPicture.fill('.name', 'Goa');
    await noPicture.fill('.pn >> nth=0', 'Asha');
    await noPicture.click('.h-start');
    ok('no picture: the trip opens all the same', await noPicture.waitForSelector('.me-chip').then(() => true, () => false));
    const failed = await go({}, (p) => p.context().setOffline(true));
    await failed.p.waitForSelector('.toast.bad');
    ok('a trip that could not start: no plane', !(await planes(failed.p)));
  };

  await takeoff();
  ok('no errors', !errs.length, errs);
  await br.close();
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
