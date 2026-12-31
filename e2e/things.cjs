// E2E check (Playwright). See e2e/README.md for how to run it.
// The loose things around the home page on a computer: clear of the words, away from the mouse, still while typing, behind the bill at the start.
const { chromium } = require('playwright');
const BASE = process.env.E2E_BASE || 'http://127.0.0.1:5173';
const TRIPS = ['Goa trip', 'Flat 302', 'Manali'].map((name, i) => ({ code: `ABCDEFGH2${i + 2}`, name, people: ['Asha', 'Ravi'] }));

(async () => {
  const br = await chromium.launch();
  const errs = [];
  const ok = (label, good, got) => { console.log(good ? 'ok  ' : 'FAIL', label, good ? '' : JSON.stringify(got)); if (!good) process.exitCode = 1; };
  const open = async ({ trips, width = 1440, height = 900, met = true, ...more } = {}) => {
    const p = await (await br.newContext({ viewport: { width, height }, ...more })).newPage();
    p.setDefaultTimeout(10000);
    p.on('pageerror', (e) => errs.push(e.message));
    await p.addInitScript(([t, m]) => { if (t) localStorage.recentTrips = JSON.stringify(t); if (m) localStorage.met = '1'; }, [trips, met]);
    await p.goto(BASE);
    await p.waitForSelector('.home[data-ready]');
    if (width >= 840) await p.waitForSelector('.things[data-ready]');
    return p;
  };
  const places = (p) => p.$$eval('.thing', (l) => l.map((t) => { const m = new DOMMatrix(getComputedStyle(t).transform); return [m.e, m.f]; }));
  const moved = (a, b) => Math.max(...a.map(([x, y], i) => Math.hypot(b[i][0] - x, b[i][1] - y)));
  const over = async (p, ms) => { const a = await places(p); await p.waitForTimeout(ms); return moved(a, await places(p)); };

  const sizes = async () => {
    for (const [width, height] of [[1024, 768], [1280, 620], [1366, 768], [1440, 900], [1920, 1080], [2560, 1300]]) {
      await Promise.all([undefined, TRIPS].map(async (trips) => {
        const p = await open({ trips, width, height, reducedMotion: 'reduce' });
        const hits = await p.evaluate(() => {
          const words = [...document.querySelectorAll('.h-left h1, .h-left .h-sub, .h-bar h1, .h-bar .h-sub, .h-tools > *, .h-brand, .halves, .h-foot > *')].filter((e) => e.offsetWidth).map((e) => { const r = document.createRange(); r.selectNodeContents(e); return [e.className || e.tagName, e.matches('h1, .h-sub') ? r.getBoundingClientRect() : e.getBoundingClientRect()]; });
          return [...document.querySelectorAll('.thing')].filter((t) => t.offsetWidth).flatMap((t) => { const b = t.getBoundingClientRect(); return words.filter(([, w]) => b.left < w.right && b.right > w.left && b.top < w.bottom && b.bottom > w.top).map(([n]) => `${t.className} on ${n}`); });
        });
        ok(`${width}×${height} ${trips ? 'your trips' : 'first visit'}: clear of the words`, !hits.length, hits);
        ok(`${width}×${height}: no sideways scrolling`, await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        ok(`${width}×${height}: reduced motion keeps them still`, (await over(p, 300)) === 0);
        await p.context().close();
      }));
    }
  };

  const motion = async () => {
    const p = await open();
    ok('they drift', (await over(p, 900)) > 0.5);
    const box = await p.locator('.at-c').boundingBox();
    const before = await places(p);
    await p.mouse.move(box.x + box.width / 2 - 40, box.y + box.height / 2, { steps: 5 });
    await p.waitForTimeout(700);
    const after = await places(p);
    ok('one makes way for the mouse', after[2][0] - before[2][0] > 25, [before[2], after[2]]);
    await p.click('.name');
    await p.waitForTimeout(3500);
    await p.keyboard.type('Goa');
    const typing = await over(p, 800);
    ok('still while someone types', typing < 0.5, typing);
    await p.evaluate(() => document.activeElement.blur());
    await p.waitForTimeout(400);
    ok('and drift again after', (await over(p, 900)) > 0.5);
    await p.waitForTimeout(9000);
    const rest = await over(p, 800);
    ok('come to rest by themselves', rest < 0.1, rest);

    await p.route(/google\.firestore|:8080/, (r) => setTimeout(() => r.continue().catch(() => {}), 1500)); // long enough to see it
    await p.click('.h-start');
    await p.waitForTimeout(800);
    const out = await p.evaluate(() => { const b = document.querySelector('.bill-form').getBoundingClientRect(); return [...document.querySelectorAll('.thing img')].filter((i) => { const r = i.getBoundingClientRect(); return r.left < b.left || r.right > b.right || r.top < b.top || r.bottom > b.bottom; }).length; });
    ok('starting the trip: they are all behind the bill', out === 0, out);
    ok('the trip opens', await p.waitForSelector('.trip-page').then(() => true, () => false));
  };

  const first = async () => {
    const p = await open({ met: false });
    const far = () => p.$$eval('.thing img', (l) => Math.max(...l.map((i) => { const m = new DOMMatrix(getComputedStyle(i).transform); return Math.hypot(m.e, m.f); })));
    ok('the very first visit: they come out from behind the bill', (await far()) > 200);
    await p.waitForTimeout(2200);
    ok('to their places', (await far()) === 0, await far());
    const phone = await open({ width: 412, height: 800, isMobile: true, hasTouch: true });
    ok('not on phones', !(await phone.$('.things')));
  };

  await Promise.all([sizes(), motion(), first()]);
  ok('no errors', !errs.length, errs);
  await br.close();
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
