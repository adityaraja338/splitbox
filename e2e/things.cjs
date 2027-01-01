// E2E check (Playwright). See e2e/README.md for how to run it.
// The loose things around the home page on a computer: clear of the words, away from the mouse, each moving its own way, still while typing, behind the bill at the start.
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
    for (const [width, height] of [[1024, 768], [1280, 620], [1366, 650], [1440, 900], [1920, 1080], [2560, 1300]]) {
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
    // Every frame for a while: where each one is, how it's turned, and the taxi's wheels
    const watch = (ms) => p.evaluate((time) => new Promise((res) => {
      const out = {};
      const end = performance.now() + time;
      const m = (e) => new DOMMatrix(e.style.transform);
      const f = () => {
        for (const n of ['plane', 'taxi', 'suitcase']) {
          const t = document.querySelector(`.is-${n}`);
          const pose = m(t.querySelector('.pose'));
          (out[n] ||= []).push({ x: m(t).e, seen: t.getBoundingClientRect().left < innerWidth && t.getBoundingClientRect().right > 0, turned: (Math.atan2(pose.b, pose.a) * 180) / Math.PI, wheel: n === 'taxi' ? t.querySelector('.hub img').style.transform : '' });
        }
        out.trail = Math.max(out.trail || 0, [...document.querySelectorAll('.puffs .plane')].filter((e) => +getComputedStyle(e).opacity > 0.2).length);
        if (performance.now() < end) requestAnimationFrame(f); else res(out);
      };
      f();
    }), ms);
    const seen = await watch(9500);
    const span = (n) => Math.max(...seen[n].map((s) => s.x)) - Math.min(...seen[n].map((s) => s.x));
    ok('the plane flies out on one side and in on the other', span('plane') > 1300 && seen.plane.some((s) => !s.seen), span('plane'));
    ok('with a dotted line behind it', seen.trail >= 5, seen.trail);
    ok('the taxi drives across', span('taxi') > 1300, span('taxi'));
    ok('with turning wheels', new Set(seen.taxi.map((s) => s.wheel)).size > 60);
    ok('the suitcase leans and rolls', span('suitcase') > 60 && Math.max(...seen.suitcase.map((s) => s.turned)) > 6, span('suitcase'));
    ok('and stands up again', Math.abs(seen.suitcase.at(-1).turned) < 1, seen.suitcase.at(-1));
    const box = await p.locator('.at-f').boundingBox();
    const before = await places(p);
    const coin = await p.evaluate(() => [...document.querySelectorAll('.thing')].findIndex((t) => t.matches('.at-f')));
    await p.mouse.move(box.x + box.width / 2 + 30, box.y + box.height / 2, { steps: 5 });
    // The furthest it gets: pointing also tosses it, and in the air it's out of the mouse's reach
    let least = 1e9;
    for (let i = 0; i < 30; i++) { least = Math.min(least, (await places(p))[coin][0]); await p.waitForTimeout(20); }
    ok('one makes way for the mouse', least - before[coin][0] < -12, [before[coin], least]);
    await p.click('.name');
    await p.keyboard.type('Goa');
    await p.waitForTimeout(8000); // what was on its way gets home
    const typing = await over(p, 800);
    ok('still while someone types', typing < 0.5, typing);
    await p.evaluate(() => document.activeElement.blur());
    ok('and they go on after', (await over(p, 1500)) > 0.5);
    await p.waitForTimeout(27000);
    const rest = await over(p, 800);
    ok('come to rest by themselves', rest < 0.1, rest);

    await p.route(/google\.firestore|:8080/, (r) => setTimeout(() => r.continue().catch(() => {}), 1500)); // long enough to see it
    await p.click('.h-start');
    await p.waitForTimeout(800);
    const out = await p.evaluate(() => { const b = document.querySelector('.bill-form').getBoundingClientRect(); return [...document.querySelectorAll('.thing img')]/* the ones in view */.filter((i) => i.offsetWidth).filter((i) => { const r = i.getBoundingClientRect(); return r.left < b.left || r.right > b.right || r.top < b.top || r.bottom > b.bottom; }).length; });
    ok('starting the trip: they are all behind the bill', out === 0, out);
    ok('the trip opens', await p.waitForSelector('.trip-page').then(() => true, () => false));
  };

  const first = async () => {
    const p = await open({ met: false });
    const far = () => p.$$eval('.fly', (l) => Math.max(...l.map((i) => { const m = new DOMMatrix(getComputedStyle(i).transform); return Math.hypot(m.e, m.f); })));
    ok('the very first visit: they come out from behind the bill', (await far()) > 200);
    await p.waitForTimeout(2200);
    ok('to their places', (await far()) === 0, await far());
  };

  // On phones one plane, when a trip starts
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
      const none = !(await p.$('.things')) && !got.length;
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
    ok('phones: no loose things, and no pictures before a trip has a name', a.none, a.got);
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
    await failed.p.waitForSelector('.bill-error', { timeout: 20000 });
    ok('a trip that could not start: no plane', !(await planes(failed.p)));
  };

  await Promise.all([sizes(), motion(), first(), takeoff()]);
  ok('no errors', !errs.length, errs);
  await br.close();
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
