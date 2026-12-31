// E2E check (Playwright). See e2e/README.md for how to run it.
// How it works on its own page: the links to it, the bill that fills in on scroll, the way back, and what was typed is kept.
const { chromium } = require('playwright');
const BASE = process.env.E2E_BASE || 'http://127.0.0.1:5173';
const TRIPS = JSON.stringify(['Goa', 'Flat', 'Manali'].map((name, i) => ({ code: `ABCDEFGH2${i + 2}`, name, people: ['Asha'], at: 1 })));

(async () => {
  const br = await chromium.launch();
  const errs = [];
  const ok = (label, good, got) => { console.log(good ? 'ok  ' : 'FAIL', label, good ? '' : JSON.stringify(got)); if (!good) process.exitCode = 1; };
  const open = async ({ path = '/', trips, width = 390, height = 844, ...more } = {}) => {
    const p = await (await br.newContext({ viewport: { width, height }, isMobile: width < 840, hasTouch: width < 840, ...more })).newPage();
    p.setDefaultTimeout(12000);
    p.on('pageerror', (e) => errs.push(e.message));
    if (trips) await p.addInitScript((t) => { localStorage.recentTrips = t; }, TRIPS);
    await p.goto(BASE + path);
    await p.waitForSelector('[data-ready]');
    return p;
  };
  const step = (p) => p.getAttribute('.how-bill', 'data-step');
  const until = (p, n) => p.waitForFunction((s) => document.querySelector('.how-bill')?.dataset.step === s, String(n)).then(() => true, () => false);
  const calm = (p) => p.waitForFunction(() => !document.documentElement.dataset.nav);
  const toStep = (p, n) => p.evaluate((i) => scrollBy(0, document.querySelectorAll('.how-steps h3')[i].getBoundingClientRect().top - innerHeight * 0.6), n - 1);

  const visit = async (label, size) => {
    const p = await open(size);
    ok(`${label}: one link to it`, await p.locator('.how-link:visible').count() === 1);
    await p.fill('.name', 'Goa trip');
    await p.click('text=Add people');
    await p.fill('.people-rows li:nth-child(1) input', 'Asha');
    await p.fill('.people-rows li:nth-child(2) input', 'Ravi');
    await p.selectOption('.bill-currency select', '€');
    await p.evaluate(() => {
      window.__bill = [];
      const f = () => { if (document.getAnimations().some((a) => a.effect.pseudoElement === '::view-transition-group(the-bill)')) window.__bill.push(1); requestAnimationFrame(f); };
      f();
    });
    await p.evaluate(() => scrollTo(0, 0)); // scrolled, the pair sits where the link is
    await p.waitForTimeout(300);
    await p.click('.how-link:visible');
    await p.waitForSelector('.how-page');
    ok(`${label}: its own address and title`, p.url() === `${BASE}/how-it-works` && /^How it works/.test(await p.title()), [p.url(), await p.title()]);
    ok(`${label}: starts at the top, with the empty bill`, await p.evaluate(() => scrollY) === 0 && await step(p) === '0');
    ok(`${label}: step 1 puts the names on it`, await until(p, 1));
    ok(`${label}: the bill came along`, await p.evaluate(() => window.__bill.length > 1));
    const tall = await p.evaluate(() => document.documentElement.scrollHeight);
    const seen = () => p.evaluate(() => { const r = document.querySelector('.how-bill').getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; });
    const overlaps = () => p.evaluate(() => { const b = document.querySelector('.how-bill').getBoundingClientRect(); const on = [...document.querySelectorAll('.how-steps li.on')].at(-1).querySelector('h3').getBoundingClientRect(); return on.top < b.bottom && on.right > b.left && on.left < b.right; });
    for (const n of [2, 3]) {
      await toStep(p, n);
      ok(`${label}: step ${n} fills in more, with the bill in view`, await until(p, n) && await seen() && !(await overlaps()), [await step(p), await seen(), await overlaps()]);
    }
    await p.waitForTimeout(400);
    ok(`${label}: who pays whom`, /Ravi pays Asha₹200Meera pays Asha₹800/.test(await p.textContent('.how-owes')) && await p.evaluate(() => getComputedStyle(document.querySelector('.how-owes > div')).opacity) === '1');
    await toStep(p, 2);
    ok(`${label}: scrolling back takes it off again`, await until(p, 2));
    ok(`${label}: the page keeps its height`, await p.evaluate(() => document.documentElement.scrollHeight) === tall);
    await p.evaluate(() => scrollTo(0, 0));
    await p.click('.h-back');
    await p.waitForSelector('.bill-form');
    ok(`${label}: back, with what was typed`, p.url() === `${BASE}/` && await p.inputValue('.name') === 'Goa trip' && await p.inputValue('.people-rows li:nth-child(2) input') === 'Ravi' && await p.inputValue('.bill-currency select') === '€');
    ok(`${label}: the title is back too`, /^Split expenses/.test(await p.title()), await p.title());
  };

  const others = async () => {
    // With trips on this device
    const p = await open({ trips: true });
    await p.click('.how-link:visible');
    await p.waitForSelector('.how-page');
    await calm(p);
    await p.click('.how-more .h-go');
    await p.waitForSelector('.bill-form');
    ok('Start a trip goes to a new bill', p.url() === `${BASE}/new`);
    await p.goBack(); await p.waitForSelector('.how-page');
    await p.goBack(); await p.waitForSelector('.pile');
    ok('the browser’s back button works all the way', p.url() === `${BASE}/`);
    // Straight from a search engine
    const g = await open({ path: '/how-it-works' });
    await g.click('.h-back');
    ok('opened from a link: back goes home', await g.waitForSelector('.bill-form').then(() => g.url() === `${BASE}/`));
    // Little height: the bill can't stay in view, so it's complete from the start
    const l = await open({ path: '/how-it-works', width: 844, height: 390 });
    ok('phone held sideways: the whole example at once', await until(l, 3));
    const still = await open({ path: '/how-it-works', reducedMotion: 'reduce' });
    await until(still, 1);
    await toStep(still, 3);
    ok('reduced motion: works without moving', await until(still, 3));
  };

  // The link: same place on both pages, big enough, on top of nothing; and no page is wider than the screen
  const sizes = async (list) => {
    for (const [width, height] of list) {
      const spots = [];
      // Sideways, "Your trips" is always folded: no room for the link or Sign in
      for (const trips of height < 520 ? [false] : [false, true]) {
        const p = await open({ width, height, trips });
        await p.waitForTimeout(500);
        spots.push(await p.evaluate(() => {
          const r = [...document.querySelectorAll('.how-link')].map((x) => x.getBoundingClientRect()).find((x) => x.width);
          const hit = (q) => [...document.querySelectorAll(q)].map((x) => x.getBoundingClientRect()).filter((x) => x.width).some((x) => x.left < r.right && x.right > r.left && x.top < r.bottom && x.bottom > r.top);
          const pic = [...document.querySelectorAll('.half')].map((x) => x.getBoundingClientRect()).filter((x) => x.width);
          return { left: Math.round(r.left), right: Math.round(innerWidth - r.right), h: Math.round(r.height), shown: r.top >= 0 && r.bottom <= innerHeight, wide: document.documentElement.scrollWidth > innerWidth,
            over: hit('h1, .h-sub, .h-account, .bill-form, .pile, .h-brand') || pic.some((x) => x.left + 4 < r.right && x.right > r.left && x.top + 8 < r.bottom && x.bottom > r.top) };
        }));
        await p.context().close();
      }
      const [a, b = a] = spots;
      ok(`${width}×${height}: the link`, spots.every((s) => s.shown && !s.wide && !s.over && s.h >= 40) && a.left === b.left, spots);
      const h = await open({ width, height, path: '/how-it-works' });
      await toStep(h, 3); await h.waitForTimeout(300);
      ok(`${width}×${height}: the page fits`, await h.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.how-page *')].every((e) => { const r = e.getBoundingClientRect(); return !r.width || e.closest('.h-cover, .halves, .sr-only') || (r.left >= -1 && r.right <= innerWidth + 1); })));
      await h.context().close();
    }
  };

  await Promise.all([
    visit('phone', {}), visit('computer', { width: 1280, height: 800 }), others(),
    sizes([[320, 568], [360, 640], [390, 844], [430, 932]]), sizes([[768, 1024], [844, 390], [840, 560], [1024, 700], [1440, 900]]),
  ]);
  ok('no errors', !errs.length, errs);
  await br.close();
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
