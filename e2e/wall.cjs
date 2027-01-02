// E2E check (Playwright). See e2e/README.md for how to run it.
// "Your trips" on a computer: the wall of picture bills. Totals, the soft breeze, the zoom on pointing, taking trips off, and every size.
const { chromium } = require('playwright');
const BASE = process.env.E2E_BASE || 'http://127.0.0.1:5173';
const FS = `http://127.0.0.1:${process.env.E2E_FS_PORT || 8080}/v1/projects/demo-splitter/databases/(default)/documents/trips`;
const NAMES = ['Goa trip', 'Flat 302', 'The big college reunion in Pondicherry with everyone', 'Office lunches', 'Manali', 'Football Sundays', 'Japan', 'Xyz', 'Road trip', 'Nobody knows', 'Old one', 'Last'];
const TRIPS = NAMES.map((name, i) => ({ code: `ABCDEFGH${22 + i}`, name, at: 1, people: ['Asha', 'Venkatanarasimharajuvaripeta', 'Meera', 'Dev'].slice(0, i % 5) }));
const SUMS = [1570000, 99999999900, 26800008, 0, 9999999, 30000, 506310000];

(async () => {
  const br = await chromium.launch();
  const errs = [];
  const ok = (label, good, got) => { console.log(good ? 'ok  ' : 'FAIL', label, good ? '' : JSON.stringify(got)); if (!good) process.exitCode = 1; };
  const open = async ({ trips = TRIPS, width = 1280, height = 800, watch, ...more } = {}) => {
    const p = await (await br.newContext({ viewport: { width, height }, ...more })).newPage();
    p.setDefaultTimeout(12000);
    p.on('pageerror', (e) => errs.push(e.message));
    await p.addInitScript(([list, sums]) => {
      if (localStorage.recentTrips) return;
      localStorage.met = '1';
      localStorage.recentTrips = JSON.stringify(list);
      sums.forEach((total, i) => { if (list[i]) localStorage[`sum:${list[i].code}`] = JSON.stringify({ total, currency: '₹' }); });
    }, [trips, SUMS]);
    if (watch) await p.addInitScript(() => { const f = () => { const b = document.querySelector('.pic-bill'); if (b?.style.translate) window.__first = parseFloat(b.style.translate.split(' ')[1]) || 0; else requestAnimationFrame(f); }; f(); }); // where the first bill is at its first step
    await p.goto(BASE);
    await p.waitForSelector('.wall-page[data-ready]');
    return p;
  };
  const bill = (n) => `.pic-bill:has-text("${n}")`;
  const text = (p, n) => p.innerText(`${bill(n)} .pic-sum`);
  // The bills float, so Playwright would wait for ever until one stands still: people just click
  const tap = (p, sel) => p.click(sel, { force: true });

  // Real trips: the total is the trip page's own, and stays the one this device saw last
  const totals = async () => {
    const val = (x) => (typeof x === 'string' ? { stringValue: x } : typeof x === 'number' ? { integerValue: String(x) } : x instanceof Date ? { timestampValue: x.toISOString() } : Array.isArray(x) ? { arrayValue: { values: x.map(val) } } : { mapValue: { fields: Object.fromEntries(Object.entries(x).map(([k, y]) => [k, val(y)])) } });
    const put = async (path, o) => {
      const r = await fetch(`${FS}/${path}`, { method: 'PATCH', headers: { Authorization: 'Bearer owner', 'content-type': 'application/json' }, body: JSON.stringify({ fields: val(o).mapValue.fields }) });
      if (!r.ok) throw new Error(await r.text());
    };
    const pick = () => Array.from({ length: 10 }, () => '23456789ABCDEFGH'[Math.floor(Math.random() * 16)]).join('');
    const [goa, empty] = [pick(), pick()];
    const people = [{ id: 'asha', name: 'Asha' }, { id: 'ravi', name: 'Ravi' }];
    const entry = (i, more) => put(`${goa}/entries/e${i}`, { date: '2026-12-10', amount: 9000000, createdAt: new Date(), updatedAt: new Date(), createdBy: 'asha', ...more });
    const spend = (i, more) => entry(i, { type: 'expense', title: 'Villa', paidBy: 'asha', split: { mode: 'equal', parts: { asha: 1, ravi: 1 } }, ...more });
    await Promise.all([put(goa, { name: 'Goa', currency: '₹', people, createdAt: new Date() }), put(empty, { name: 'Manali', currency: '₹', people, createdAt: new Date() })]);
    await Promise.all([spend(1), spend(2), spend(3, { deletedAt: new Date(), deletedBy: 'asha' }), entry(4, { type: 'payment', from: 'ravi', to: 'asha', note: '' })]);
    const p = await open({ trips: [[goa, 'Goa'], [empty, 'Manali']].map(([code, name]) => ({ code, name, at: 1, people: ['Asha', 'Ravi'] })) });
    await p.evaluate(([a, b]) => { for (const c of [a, b]) { localStorage.removeItem(`sum:${c}`); localStorage[`me:${c}`] = 'asha'; } }, [goa, empty]);
    await p.reload();
    ok('never seen on this device: says so', await p.waitForFunction(() => document.querySelectorAll('.pic-sum .late').length === 2).then(() => true, () => false), await text(p, 'Goa'));
    const visit = async (n) => {
      await tap(p, `${bill(n)} .pic-open`);
      await p.waitForSelector('.trip-page');
      await p.waitForFunction(() => localStorage[`sum:${location.pathname.slice(3)}`]);
      await p.waitForTimeout(700);
      await p.goBack();
      await p.waitForSelector('.wall');
      await p.waitForTimeout(600);
    };
    await visit('Goa');
    ok('after a visit: the total, without payments and deleted ones, in K from a lakh', /Total spent\s+₹180K$/.test(await text(p, 'Goa')), await text(p, 'Goa'));
    ok('the whole amount is in the tooltip', await p.getAttribute(`${bill('Goa')} .pic-sum b`, 'title') === '₹1,80,000');
    await visit('Manali');
    ok('no expenses yet', /No expenses yet/.test(await text(p, 'Manali')), await text(p, 'Manali'));
    ok('the last opened one is first, and wide', await p.$eval('.wall > li:first-child', (e) => e.textContent.includes('Manali') && e.offsetWidth > e.nextElementSibling.offsetWidth * 1.8));
    // A trip last opened before totals were noted: from this device's own copy
    await p.evaluate((c) => localStorage.removeItem(`sum:${c}`), goa);
    await p.reload();
    ok('from before totals were noted: worked out from this device’s copy', await p.waitForFunction(() => /₹180K/.test(document.querySelector('.wall').textContent)).then(() => true, () => false));
    await p.waitForTimeout(600);
    // The bill turns into the balance card, and back
    await p.evaluate(() => {
      const start = document.startViewTransition;
      document.startViewTransition = function go(update) {
        const vt = start.call(document, update);
        window.__vt = vt.ready.then(async () => { const t = performance.now(); const names = document.getAnimations().map((x) => x.effect.pseudoElement || ''); await vt.finished; return { ms: performance.now() - t, card: ['old', 'new'].every((x) => names.includes(`::view-transition-${x}(trip-card)`)) }; });
        return vt;
      };
    });
    await tap(p, `${bill('Goa')} .pic-open`);
    await p.waitForSelector('.hero-card');
    const there = await p.evaluate(() => window.__vt);
    await p.goBack();
    await p.waitForSelector('.wall');
    const back = await p.evaluate(() => window.__vt);
    ok('the bill turns into the balance card, and back', there.card && there.ms > 380 && back.card && back.ms > 280, [there, back]);
  };

  const places = (p) => p.$$eval('.pic-bill', (l) => l.map((e) => `${e.style.translate} ${e.style.rotate}`));
  const breeze = async () => {
    const p = await open({ watch: true });
    await p.mouse.move(640, 60);
    // Every frame for a few seconds: where each bill on the screen is
    const ways = await p.evaluate(() => new Promise((done) => {
      const bills = [...document.querySelectorAll('.pic-bill')].slice(0, 7);
      const ways = bills.map(() => []);
      const first = performance.now();
      const f = (t) => { bills.forEach((b, i) => ways[i].push([parseFloat(b.style.translate.split(' ')[1]) || 0, parseFloat(b.style.rotate) || 0, t])); if (t - first < 7000) requestAnimationFrame(f); else done(ways); };
      requestAnimationFrame(f);
    }));
    const all = ways.flat();
    ok('every bill floats, only a little', ways.every((w) => new Set(w.map(String)).size > 40) && all.every(([y, r]) => Math.abs(y) < 7 && Math.abs(r) < 0.8), ways.map((w) => w.at(-1)));
    // By time, not by frame: a busy computer skips some
    const speed = Math.max(...ways.flatMap((w) => w.slice(1).map(([y, , t], i) => Math.abs(y - w[i][0]) / Math.max(16, t - w[i][2]) * 1000)));
    const first = await p.evaluate(() => window.__first);
    ok('starts from rest, and never jumps', Math.abs(first) < 0.5 && speed < 12, [first, speed]);
    const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
    const alike = (a, b) => { const [p1, q] = [a, b].map((w) => w.map(([y]) => y)); const [m, n] = [mean(p1), mean(q)]; const s = (u, v, x, y) => u.reduce((k, c, i) => k + (c - x) * (v[i] - y), 0); return s(p1, q, m, n) / Math.sqrt(s(p1, p1, m, m) * s(q, q, n, n)); };
    const pairs = ways.flatMap((a, i) => ways.slice(0, i).map((b) => alike(a, b)));
    ok('each in its own rhythm', Math.abs(mean(pairs)) < 0.5, mean(pairs));
    // Pointing at one: it comes to rest and zooms in, and nothing else
    const box = await p.locator('.pic-bill').nth(1).boundingBox();
    await p.mouse.move(box.x + 60, box.y + 60);
    await p.waitForTimeout(1600);
    const at = await p.$$eval('.pic-bill', (l) => l.slice(0, 3).map((e) => [parseFloat(e.style.translate.split(' ')[1]) || 0, +getComputedStyle(e).scale || 1]));
    ok('pointing at one: at rest, and a little bigger', Math.abs(at[1][0]) < 0.1 && at[1][1] === 1.045 && at[0][1] === 1, at);
    // Typing a code: no distraction
    await p.click('.join-row input');
    await p.mouse.move(640, 60);
    await p.waitForTimeout(3500);
    const a = await places(p);
    await p.waitForTimeout(500);
    ok('still while someone types a code', JSON.stringify(a) === JSON.stringify(await places(p)));
    await p.evaluate(() => document.activeElement.blur());
    await p.waitForTimeout(1200);
    ok('and it picks up again', JSON.stringify(a) !== JSON.stringify(await places(p)));
  };
  const rest = async () => {
    const p = await open();
    await p.waitForTimeout(23500);
    const a = await places(p);
    await p.waitForTimeout(500);
    ok('nobody there: it dies down', JSON.stringify(a) === JSON.stringify(await places(p)), a.slice(0, 3));
    await p.mouse.move(300, 60);
    await p.waitForTimeout(1200);
    ok('and comes back when someone is', JSON.stringify(a) !== JSON.stringify(await places(p)));
    const calm = await open({ reducedMotion: 'reduce' });
    await calm.mouse.move(300, 60);
    await calm.waitForTimeout(1500);
    ok('reduced motion: nothing floats', (await places(calm)).every((x) => x === ' '));
  };

  const list = async () => {
    const p = await open();
    ok('bills off the screen cost nothing', await p.waitForFunction(() => { const on = [...document.querySelectorAll('.wall > li')].map((l) => l.hasAttribute('data-afloat')); return on[0] && !on.at(-1); }).then(() => true, () => false));
    await p.click('text=Edit this list');
    await p.waitForTimeout(400);
    // The others glide to their new places
    const steps = await p.evaluate(() => new Promise((done) => {
      const last = document.querySelector('.wall > li:nth-child(4)');
      const seen = new Set();
      const end = performance.now() + 900;
      document.querySelector('.wall > li:nth-child(2) .pic-x').click();
      const f = () => { const m = new DOMMatrix(getComputedStyle(last).transform); seen.add(`${Math.round(m.e)},${Math.round(m.f)}`); if (performance.now() < end) requestAnimationFrame(f); else done(seen.size); };
      f();
    }));
    ok('one taken off: the others glide', steps > 4, steps);
    ok('and it is gone', await p.$$eval('.wall > li', (l) => l.length) === TRIPS.length - 1 && !(await p.$(bill('Flat 302'))));
    await p.click('.toast-undo');
    await p.waitForTimeout(500);
    ok('Undo puts it back in its place', (await p.innerText('.wall > li:nth-child(2)')).includes('Flat 302'));
    ok('a click while editing still has the way out', await p.click('text=Done').then(() => true));
    await p.evaluate(() => window.scrollTo(0, 500));
    await p.click('.pic-open >> nth=9', { force: true });
    await p.waitForURL(/\/t\//);
    await p.waitForTimeout(700);
    await p.goBack();
    await p.waitForSelector('.wall');
    await p.waitForTimeout(600);
    ok('back to where the page was', Math.abs(await p.evaluate(() => scrollY) - 500) < 3, await p.evaluate(() => scrollY));
    await p.evaluate(() => window.scrollTo(0, 0));
    const keys = await open();
    for (let i = 0; i < 6; i++) await keys.keyboard.press('Tab');
    ok('the keyboard: link, sign in, code, start, then the trips', await keys.evaluate(() => !!document.activeElement.closest('.wall, .wall-head')), await keys.evaluate(() => document.activeElement.className));
    const one = await open({ trips: TRIPS.slice(0, 1) });
    ok('one trip: all of it on one screen', await one.evaluate(() => document.documentElement.scrollHeight <= innerHeight), await one.evaluate(() => document.documentElement.scrollHeight));
    await one.click('text=Edit this list');
    await one.click('.pic-x');
    ok('the last one taken off: the bill that starts a trip', await one.waitForSelector('.bill-form').then(() => true, () => false));
    await one.click('.toast-undo');
    ok('and back', await one.waitForSelector('.wall').then(() => true, () => false));
  };

  const sizes = async () => {
    await Promise.all([[840, 560], [914, 962], [1024, 768], [1280, 800], [1440, 900], [1920, 1080], [2560, 1300]].map(async ([width, height]) => {
      const p = await open({ width, height, colorScheme: width % 20 ? 'dark' : 'light', reducedMotion: 'reduce' });
      await p.fill('.join-row input', 'AB');
      await p.click('.join-go');
      await p.waitForSelector('.join-error');
      await p.waitForTimeout(300);
      const bad = await p.evaluate(() => {
        const box = (s) => document.querySelector(s).getBoundingClientRect();
        const [h1, join, go, error, first] = ['h1', '.join-row', '.wall-head .h-go', '.join-error', '.wall'].map(box);
        const cut = (e) => e.scrollWidth > e.clientWidth + 1;
        return Object.entries({
          sideways: document.documentElement.scrollWidth > innerWidth, head: h1.right > join.left || join.right > go.left || go.right > innerWidth,
          heights: Math.abs(join.height - go.height) > 1, error: error.top < join.bottom || error.bottom > first.top + 1 || error.right > innerWidth,
          rows: document.querySelectorAll('.wall > li')[1].offsetTop !== 0, amounts: [...document.querySelectorAll('.pic-sum, .pic-sum b')].some(cut),
          tall: [...document.querySelectorAll('.pic-paper')].some((e) => e.querySelector('.pic-sum').getBoundingClientRect().bottom > e.getBoundingClientRect().bottom - 12 || e.querySelector('small').getBoundingClientRect().bottom > e.querySelector('.pic-sum').getBoundingClientRect().top + 1),
        }).filter(([, v]) => v).map(([k]) => k);
      });
      ok(`${width}×${height}: everything has its place`, !bad.length, bad);
      await p.context().close();
    }));
    const phone = await br.newPage({ viewport: { width: 390, height: 844 } });
    await phone.addInitScript((t) => { localStorage.recentTrips = JSON.stringify(t); }, TRIPS);
    await phone.goto(BASE);
    ok('phones have their own page, without the small world', await phone.waitForSelector('.phone-page .wall').then(() => true, () => false) && !(await phone.$('.wall-page')) && !(await phone.$('.world')));
  };

  await Promise.all([totals(), breeze(), rest(), list(), sizes()]);
  console.log('ERRORS', JSON.stringify(errs));
  await br.close();
})().catch((e) => { console.log('FAIL', e.message); process.exit(1); });
