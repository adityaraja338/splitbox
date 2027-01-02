// E2E check (Playwright). See e2e/README.md for how to run it.
// The small world on the home page on a computer: it tells a trip, stays clear of the words, stops while typing and rests. And the plane, on phones and computers.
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
    if (width >= 840 && (!trips || height >= 780 || width >= 1150)) await p.waitForSelector('.world[data-ready]');
    // Reduced motion gives everything a tiny transition (styles.css), and then a position read at once is still the old one
    if (more.reducedMotion) await p.addStyleTag({ content: '.world * { transition: none !important; }' });
    return p;
  };
  // Any second of the story, drawn at once (World.jsx)
  const tell = (p, s) => p.$eval('.world', (e, t) => e.tell(t), s);
  // Where everything that moves is
  const where = (p) => p.$$eval('.w-turning, .w-actor:not(.w-slice), .w-sun, .w-moon', (l) => l.map((e) => e.style.transform).join());

  const sizes = async () => {
    for (const [width, height] of [[900, 700], [914, 962], [1024, 768], [1280, 640], [1280, 800], [1366, 650], [1440, 900], [1920, 1080], [2560, 1300], [980, 1240], [980, 1930]]) {
      await Promise.all([undefined, TRIPS].map(async (trips) => {
        const p = await open({ trips, width, height, reducedMotion: 'reduce' });
        if (trips && height < 780 && width < 1150) { // no room beside the halves, nor below
          ok(`${width}×${height} your trips: no world`, !(await p.$('.world')));
          await p.context().close();
          return;
        }
        if (trips && height >= 780) {
          const ends = await p.evaluate(() => [document.querySelector('.w-top').getBoundingClientRect().top, ...['.glance', '.h-sheet .join-row'].map((q) => document.querySelector(q).getBoundingClientRect().bottom)]);
          ok(`${width}×${height} your trips: the world is below the list and the bill`, ends[1] < ends[0] && ends[2] < ends[0], ends);
        }
        const hits = await p.evaluate(() => {
          const words = [...document.querySelectorAll('.h-left h1, .h-left .h-sub, .h-bar h1, .h-bar .h-sub, .h-tools > *, .h-brand, .h-foot > *, .h-sheet button, .h-sheet input')].filter((e) => e.offsetWidth).map((e) => { const r = document.createRange(); r.selectNodeContents(e); return [e.textContent, e.matches('h1, .h-sub') ? r.getBoundingClientRect() : e.getBoundingClientRect()]; });
          const world = document.querySelector('.world');
          const box = world.getBoundingClientRect();
          const faded = getComputedStyle(document.querySelector('.w-land')).maskImage !== 'none';
          const code = faded && document.querySelector('.bill-page .join-row')?.getBoundingClientRect(); // the land has faded out there (.w-land)
          const out = new Set();
          for (let t = 0; t < 34; t += 0.1) {
            world.tell(t);
            for (const i of world.querySelectorAll('img')) {
              const b = i.getBoundingClientRect();
              if (getComputedStyle(i).visibility === 'hidden' || b.width < 2) continue;
              const [l, r, u, d] = [Math.max(b.left, box.left), Math.min(b.right, code && i.closest('.w-land') ? code.left + 12 : box.right), Math.max(b.top, box.top), Math.min(b.bottom, box.bottom)];
              for (const [n, w] of words) if (l < w.right && r > w.left && u < w.bottom && d > w.top) out.add(`${i.src.match(/thing-(\w+)/)[1]} on "${n}" from ${t.toFixed(1)}`.replace(/ from .*/, ''));
            }
          }
          world.tell(0);
          return [...out];
        });
        ok(`${width}×${height} ${trips ? 'your trips' : 'first visit'}: clear of the words all along`, !hits.length, hits);
        ok(`${width}×${height}: no sideways scrolling`, await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        const a = await where(p);
        await p.waitForTimeout(900);
        ok(`${width}×${height}: reduced motion keeps it still`, a === await where(p));
        await p.context().close();
      }));
    }
  };

  const story = async () => {
    const p = await open({ reducedMotion: 'reduce' });
    const at = async (s) => {
      await tell(p, s);
      return p.evaluate(() => {
        const box = (e) => { const b = e.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2, top: b.top, bottom: b.bottom, w: b.width }; };
        const one = (q) => box(document.querySelector(q));
        return { cases: [...document.querySelectorAll('.w-case img')].map(box), cab: one('.w-cab img'), jet: one('.w-jet img'), ...Object.fromEntries(['house', 'parasol', 'stand', 'hotel'].map((n) => [n, one(`.w-place img[src*="thing-${n}"]`)])), lit: +document.querySelector('.w-lit').style.opacity, coin: getComputedStyle(document.querySelector('.w-coin')).visibility === 'visible' };
      });
    };
    const near = (a, b, d) => Math.abs(a.x - b.x) < d;
    const home = await at(0);
    ok('it starts at home', home.cases.every((c) => near(c, home.house, 170)));
    const ride = await at(4);
    ok('both on the roof of the taxi', ride.cases.every((c) => near(c, ride.cab, 40) && c.y < ride.cab.top + 10));
    ok('a coin when the ride is paid', (await at(5.5)).coin && !ride.coin);
    const fly = await at(9.5);
    ok('both on the plane, in the air', fly.cases.every((c) => near(c, fly.jet, 70)) && fly.jet.bottom < ride.cab.top);
    const beach = await at(16.4);
    ok('at the beach', beach.cases.every((c) => near(c, beach.parasol, 110)));
    const food = await at(20);
    ok('at the pizza stand', food.cases.every((c) => near(c, food.stand, 200)) && await p.$eval('.w-slice', (e) => getComputedStyle(e).visibility === 'visible'));
    const bed = await at(25.6);
    ok('asleep in the hotel, with the lights on', bed.cases.every((c) => c.w < 1) && bed.lit > 0.9 && !home.lit);
    const end = await at(33.9);
    ok('and home again, as it started', end.cases.every((c, i) => Math.abs(c.x - home.cases[i].x) < 2 && Math.abs(c.y - home.cases[i].y) < 2) && Math.abs(end.house.x - home.house.x) < 1, [end.cases, home.cases]);
  };

  const motion = async () => {
    const p = await open();
    await p.waitForTimeout(3500);
    const a = await where(p);
    await p.waitForTimeout(500);
    ok('it plays by itself', a !== await where(p));
    await p.click('.name');
    await p.keyboard.type('Goa');
    await p.waitForTimeout(7500); // on to the next calm moment, 5.5s at most
    const b = await where(p);
    await p.waitForTimeout(800);
    ok('still while someone types', b === await where(p));
    await p.evaluate(() => document.activeElement.blur());
    await p.waitForTimeout(1500);
    ok('and it goes on after', b !== await where(p));
    await p.route(/google\.firestore|:8080/, (r) => setTimeout(() => r.continue().catch(() => {}), 1500)); // long enough to see it
    await p.click('.h-start');
    await p.waitForTimeout(800);
    ok('starting the trip: it makes way', await p.evaluate(() => [...document.querySelectorAll('.w-rise img')].every((i) => i.getBoundingClientRect().top >= innerHeight)));
    ok('the trip opens', await p.waitForSelector('.trip-page').then(() => true, () => false));
  };

  const rest = async () => {
    const p = await open();
    const home = await where(p);
    await p.waitForTimeout(5000);
    const away = await where(p);
    // One trip, and nobody has touched anything. A busy computer takes longer over it
    const back = await p.waitForFunction((h) => [...document.querySelectorAll('.w-turning, .w-actor:not(.w-slice), .w-sun, .w-moon')].map((e) => e.style.transform).join() === h, home, { timeout: 50000, polling: 200 }).then(() => true, () => false);
    const a = await where(p);
    await p.waitForTimeout(700);
    ok('nobody there: it rests at home after one trip', back && away !== home && a === await where(p), [home, a]);
    await p.mouse.move(300, 300);
    await p.waitForTimeout(1600);
    ok('and sets off again when someone is', a !== await where(p));
  };

  // With the page's clock in our hands: minutes go by in seconds
  const often = async () => {
    await Promise.all([[undefined, 5], [TRIPS, 12]].map(async ([trips, pause]) => {
      const p = await (await br.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
      p.setDefaultTimeout(10000);
      await p.addInitScript((t) => { if (t) localStorage.recentTrips = JSON.stringify(t); localStorage.met = '1'; }, trips);
      await p.clock.install();
      await p.goto(BASE);
      await p.waitForSelector('.world[data-ready]');
      const turned = () => p.$eval('.w-turning', (e) => -parseFloat(e.style.transform.slice(7)));
      // Every second: how far round. Home again = a trip
      let [n, was, home, waits] = [0, 0, 0, []];
      for (let s = 0; s < 200; s++) {
        await p.clock.runFor(1000);
        if (s % 9 === 0) { await p.mouse.move(600 + (s % 5), 90); }
        const now = await turned();
        if (now % 360 === 0) home++; else { if (was % 360 === 0 && n) waits.push(home); home = 0; }
        if (now % 360 === 0 && was % 360 !== 0) n++;
        was = now;
      }
      const name = trips ? 'your trips' : 'first visit';
      ok(`${name}: three trips, then home for good`, n === 3 && was % 360 === 0, [n, was]);
      // Home from 30.6s of the story until 2.3s of the next
      ok(`${name}: ${pause}s at home in between`, waits.length === 2 && waits.every((w) => Math.abs(w - pause - 5.7) < 2), waits);
      await p.context().close();
    }));
    const p = await open({ width: 980, height: 1240, hasTouch: true });
    await p.clock.install();
    await p.reload();
    await p.waitForSelector('.world[data-ready]');
    for (let s = 0; s < 45; s++) await p.clock.runFor(1000);
    const a = await where(p);
    await p.touchscreen.tap(300, 1000);
    await p.clock.runFor(3500);
    ok('a tap counts as being there', a !== await where(p));
  };

  const first = async () => {
    const p = await (await br.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    await p.addInitScript(() => { window.__y = []; const f = () => { const e = document.querySelector('.w-rise'); if (e) window.__y.push(new DOMMatrix(getComputedStyle(e).transform).f); requestAnimationFrame(f); }; f(); });
    await p.goto(BASE);
    await p.waitForSelector('.world[data-ready]');
    await p.waitForTimeout(1200);
    const y = await p.evaluate(() => window.__y);
    ok('the very first visit: it comes up, gradually', y[0] > 300 && y.at(-1) === 0 && new Set(y.map(Math.round)).size > 8, [y[0], y.at(-1)]);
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
      const none = !(await p.$('.world')) && !got.length;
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
    ok('phones: no world, and no pictures before a trip has a name', a.none, a.got);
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

  await Promise.all([sizes().then(takeoff), story(), motion(), rest(), first(), often()]); // the plane is quick, so not beside all those sizes
  ok('no errors', !errs.length, errs);
  await br.close();
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
