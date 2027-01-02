// E2E check (Playwright). See e2e/README.md for how to run it.
// Starting a trip when that fails: a clear message, the plane stays on the ground, and trying again never makes two trips.
const { chromium } = require('playwright');
const BASE = process.env.E2E_BASE || 'http://127.0.0.1:5173';
const SERVER = /:8080\//;
const COMMIT = /documents:commit/;

(async () => {
  const br = await chromium.launch();
  const errs = [];
  const ok = (label, good, got) => { console.log(good ? 'ok  ' : 'FAIL', label, good ? '' : JSON.stringify(got)); if (!good) process.exitCode = 1; };
  const filled = async ({ width = 412, height = 800, colorScheme = 'light' } = {}) => {
    const p = await (await br.newContext({ viewport: { width, height }, isMobile: true, hasTouch: true, colorScheme })).newPage();
    p.setDefaultTimeout(16000);
    p.on('pageerror', (e) => errs.push(e.message));
    await p.goto(BASE);
    await p.waitForSelector('.home[data-ready]');
    await p.fill('.name', 'Goa');
    await p.fill('.pn >> nth=0', 'Asha');
    await p.fill('.pn >> nth=1', 'Ravi');
    await p.waitForSelector('.h-plane', { state: 'attached' });
    await p.waitForTimeout(800); // signed in by now
    await p.evaluate(() => {
      new MutationObserver(() => { if (document.querySelector('.takeoff')) window.__flew = true; }).observe(document.body, { childList: true });
      new MutationObserver(() => { if (document.querySelector('.h-start')?.disabled) window.__busy = true; }).observe(document.querySelector('.h-start'), { attributes: true });
    });
    return p;
  };
  const start = (p) => p.click('.h-start');
  const error = async (p) => { await p.waitForSelector('.toast.bad:not(.closing)'); await p.waitForTimeout(900); return p.innerText('.toast.bad:not(.closing)'); };
  const opens = (p) => p.waitForURL(/\/t\//).then(() => true, () => false);
  const wait = (ms) => new Promise((done) => { setTimeout(done, ms); });
  // After a failure: everything typed is still there, the button works, the plane is gone without having flown
  const again = async (label, p) => {
    const s = await p.evaluate(() => {
      const q = (x) => document.querySelector(x);
      const b = q('.h-start').getBoundingClientRect();
      const e = q('.toast.bad:not(.closing)').getBoundingClientRect();
      return {
        name: q('.name').value, who: [...document.querySelectorAll('.pn')].map((i) => i.value).filter(Boolean).join(), ready: !q('.h-start').disabled,
        plane: Number(getComputedStyle(q('.h-plane')).opacity), flew: Boolean(window.__flew), slow: Boolean(q('.toast:not(.bad)')), seen: e.top >= 0 && (e.bottom <= b.top || e.top >= b.bottom) && e.bottom <= innerHeight && e.left >= 0 && e.right <= innerWidth && b.bottom <= innerHeight + 1,
      };
    });
    ok(`${label}: nothing typed is lost, the plane stayed on the ground, message and button in view`, s.name === 'Goa' && s.who === 'Asha,Ravi' && s.ready && s.plane === 0 && !s.flew && !s.slow && s.seen, s);
  };

  const offline = async () => {
    const p = await filled();
    await p.context().setOffline(true);
    const t0 = Date.now();
    await start(p);
    const said = await error(p);
    ok('offline: says so at once', /You’re offline[^]*Try again/.test(said) && Date.now() - t0 < 2000, [said, Date.now() - t0]);
    ok('offline: the plane never shows', !(await p.evaluate(() => window.__busy)));
    await again('offline', p);
    await p.context().setOffline(false);
    ok('back online: the message goes away', await p.waitForSelector('.toast', { state: 'detached' }).then(() => true, () => false));
    await start(p);
    ok('back online: the same button works', await opens(p));
  };

  const slow = async () => {
    const p = await filled({ width: 320, height: 640 });
    await p.route(SERVER, async (r) => { await wait(2200); await r.continue().catch(() => {}); });
    await start(p);
    ok('slow: says it is still trying', await p.waitForSelector('.toast:not(.bad)').then(() => true, () => false));
    await p.waitForTimeout(700);
    const gap = await p.evaluate(() => {
      const b = document.querySelector('.h-start');
      if (!b) return 1;
      const word = document.createRange();
      word.selectNodeContents(b.lastChild);
      const plane = b.querySelector('.h-plane').getBoundingClientRect();
      return word.getBoundingClientRect().left - (plane.left + plane.width / 2 + 23);
    });
    ok('slow: the plane stops before the word', gap > 0, gap);
    ok('slow: the message is clear of the button', await p.evaluate(() => { const b = document.querySelector('.h-start')?.getBoundingClientRect(); const e = document.querySelector('.toast')?.getBoundingClientRect(); return !b || !e || e.bottom <= b.top || e.top >= b.bottom; }));
    ok('slow: the button stays in view', await p.evaluate(() => { const b = document.querySelector('.h-start'); return !b || b.getBoundingClientRect().bottom <= innerHeight + 1; }));
    ok('slow: and then the trip opens, with the plane', await opens(p) && await p.evaluate(() => Boolean(window.__flew)));
  };

  const hangs = async (size) => {
    const p = await filled(size);
    const label = `no answer at all (${size.width}×${size.height})`;
    const held = [];
    await p.route(SERVER, (r) => { held.push(r); });
    const t0 = Date.now();
    await start(p);
    const said = await error(p);
    ok(`${label}: gives up and says so`, /Can’t connect/.test(said) && Date.now() - t0 < 14000, [said, Date.now() - t0]);
    await again(label, p);
    await p.unroute(SERVER);
    for (const r of held) await r.abort().catch(() => {});
    await p.click('.toast >> text=Try again');
    ok(`${label}: and Try again works once it is back`, await opens(p));
  };

  // The server did make the trip, but the phone never heard
  const lost = async () => {
    const p = await filled();
    let made = null;
    await p.route(COMMIT, async (r) => { made = r.request().postData().match(/trips\/([A-Z0-9]+)/)?.[1]; await r.fetch(); });
    await start(p);
    await error(p);
    await p.unroute(COMMIT);
    await start(p);
    ok('made after all: trying again opens that same trip', await opens(p) && Boolean(made) && p.url().endsWith(made), [made, p.url()]);
    ok('made after all: it still knows who you are', await p.waitForSelector('.me-chip:has-text("Asha")').then(() => true, () => false));
    await p.goto(BASE);
    await p.waitForSelector('.pic-bill');
    ok('made after all: one trip in the list', (await p.$$('.pic-bill')).length === 1);
  };

  const refused = async () => {
    const p = await filled();
    await p.route(COMMIT, (r) => r.continue({ postData: r.request().postData()?.replace('"Goa"', '""') })); // the rules don't allow a trip without a name
    await start(p);
    const said = await error(p);
    ok('refused: says it did not work', /That didn’t work/.test(said), said);
    await again('refused', p);
    await start(p);
    await error(p);
    ok('it goes by itself after a while, like other toasts', await p.waitForSelector('.toast', { state: 'detached', timeout: 9000 }).then(() => true, () => false));
    await start(p);
    await error(p);
    await p.fill('.pn >> nth=1', 'Ravi K');
    ok('changing something takes the message away', await p.waitForSelector('.toast', { state: 'detached', timeout: 1500 }).then(() => true, () => false));
  };

  // Gone to another page while it was being made: don't pull them out of it
  const left = async () => {
    const p = await filled();
    await p.route(COMMIT, async (r) => { await wait(2000); await r.continue().catch(() => {}); });
    await start(p);
    await p.waitForTimeout(300);
    await p.click('text=How it works');
    await p.waitForTimeout(4000);
    ok('left meanwhile: stays on the page they went to', p.url().endsWith('/how-it-works'), p.url());
    ok('left meanwhile: the trip is in their list', await p.evaluate(() => /Goa/.test(localStorage.recentTrips || '')));
  };

  await Promise.all([offline(), slow(), hangs({ width: 412, height: 800 }), hangs({ width: 320, height: 640, colorScheme: 'dark' }), lost(), refused(), left()]);
  console.log('ERRORS', errs);
  if (errs.length) process.exitCode = 1;
  await br.close();
})().catch((e) => { console.log('FAIL', e.message); process.exit(1); });
