// E2E check (Playwright). See e2e/README.md for how to run it.
// The home page: the bill that starts a trip (first visit, /new) and your trips on a phone.
const { chromium } = require('playwright');
const BASE = process.env.E2E_BASE || 'http://127.0.0.1:5173';
const TRIPS = ['Goa trip', 'Flat 302', 'Manali in June', 'Office lunches', 'Pondicherry', 'Football Sundays', 'Diwali party', 'Hampi']
  .map((name, i) => ({ code: `ABCDEFGH2${i + 2}`, name, people: ['Asha', 'Ravi', 'Meera', 'Dev'].slice(0, (i % 4) + 1) }));

(async () => {
  const br = await chromium.launch();
  const errs = [];
  const ok = (label, good, got) => { console.log(good ? 'ok  ' : 'FAIL', label, good ? '' : JSON.stringify(got)); if (!good) process.exitCode = 1; };
  const open = async ({ trips, path = '/', width = 390, height = 844, ...more } = {}) => {
    const phone = width < 840;
    const p = await (await br.newContext({ viewport: { width, height }, isMobile: phone, hasTouch: phone, ...more })).newPage();
    p.setDefaultTimeout(10000);
    p.on('pageerror', (e) => errs.push(e.message));
    if (trips) await p.addInitScript((t) => { if (!localStorage.recentTrips) localStorage.recentTrips = t; }, JSON.stringify(trips));
    await p.goto(BASE + path);
    await p.waitForSelector('.home[data-ready]');
    return p;
  };
  const wait = (p, ms = 450) => p.waitForTimeout(ms);
  const names = (p) => p.$$eval('.people-rows li:not(.closing) .pn', (e) => e.map((x) => x.value));
  const add = async (p, list) => { for (const n of list) { await p.keyboard.type(n); await p.keyboard.press('Enter'); await wait(p, 120); } };
  const scroll = (p, y) => p.evaluate((t) => window.scrollTo(0, t), y);
  const at = (p) => p.evaluate(() => Math.round(scrollY));
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const PEOPLE = 'Asha Ravi Meera Kabir Zoya Dev Neha Arjun Sam Tara Vikram Isha Omar Priya'.split(' ');

  const bill = async () => {
    const p = await open();
    ok('everything is on the bill from the start', same(await names(p), ['', '']) && !!(await p.$('.bill-currency select')) && await p.innerText('.h-start') === 'Start the trip');
    const tall = () => p.evaluate(() => document.querySelector('.bill-form').offsetHeight);
    const first = await tall();
    await p.click('.h-start');
    ok('no name: says so, with the cursor in the field', await p.evaluate(() => document.activeElement.matches('.name[aria-invalid="true"]') && /a name first/.test(document.querySelector('.bill-error')?.textContent)));
    await p.keyboard.type('Manali');
    ok('typing a name takes that away', await p.waitForSelector('.bill-error', { state: 'detached' }).then(() => true, () => false) && !(await p.$('.name[aria-invalid="true"]')));
    await wait(p, 250);
    ok('typing the name opens nothing', (await tall()) === first && (await at(p)) === 0, [first, await tall()]);
    await p.keyboard.press('Enter');
    ok('Enter goes on to your name', await p.evaluate(() => document.activeElement.matches('[aria-label="Your name"]')));
    await add(p, PEOPLE.slice(0, 2));
    ok('each name opens the next line', same(await names(p), ['Asha', 'Ravi', '']), await names(p));
    let hidden = 0;
    for (const n of PEOPLE.slice(2)) {
      await p.keyboard.type(n, { delay: 50 }); // as a person does: the next line opens meanwhile
      await p.keyboard.press('Enter');
      await wait(p);
      if (await p.evaluate(() => document.activeElement.getBoundingClientRect().bottom > innerHeight || document.activeElement.value)) hidden++;
    }
    await wait(p, 500);
    ok('many names: the cursor’s empty line is always in view', hidden === 0, hidden);
    await scroll(p, 1e5);
    await wait(p, 250);
    const bar = await p.evaluate(() => ({ title: getComputedStyle(document.querySelector('.h-title')).opacity, text: document.querySelector('.h-title').textContent, start: document.querySelector('.h-start').getBoundingClientRect().bottom <= innerHeight }));
    ok('at the end: the trip name is in the bar, Start in view', bar.title === '1' && bar.text === 'Manali' && bar.start, bar);
    await scroll(p, 0);
    await wait(p, 250);
    ok('pulled down: the headline is back', await p.$eval('.h-left h1', (e) => getComputedStyle(e).opacity) === '1');

    const line = (i) => p.locator('.people-rows li:not(.closing)').nth(i);
    await line(1).locator('.pn-x').click();
    await line(1).locator('.pn-x').click();
    await wait(p);
    ok('✕ twice in a row takes away two', same((await names(p)).slice(0, 3), ['Asha', 'Kabir', 'Zoya']), await names(p));
    await line(1).locator('.pn').fill('');
    await wait(p);
    ok('a name being retyped keeps its line', (await names(p))[1] === '');
    await p.click('.name');
    await wait(p, 550);
    ok('left empty, the line goes', (await names(p))[1] === 'Zoya', await names(p));
    await line(0).locator('.pn-x').click();
    await wait(p);
    ok('✕ on yourself only clears the name', (await names(p))[0] === '' && (await names(p))[1] === 'Zoya', await names(p));
    await line(0).locator('.pn').fill('zoya');
    await p.click('.h-start');
    await wait(p);
    ok('two of the same name: says which', /Two people are called Zoya/.test(await p.innerText('.bill-error')));
    ok('right under the second one, with the cursor there', await p.evaluate(() => { const e = document.querySelector('.bill-error'); const i = e.closest('li').querySelector('.pn'); return i === document.activeElement && i.value.toLowerCase() === 'zoya' && i.matches('[aria-invalid="true"]'); }));

    // The page is never taller than what's on it: room made for the keyboard once left an empty space that came and went
    for (const [w, h] of [[412, 870], [390, 780], [360, 640]]) {
      const k = await open({ width: w, height: h });
      const size = () => k.evaluate(() => ({ page: document.documentElement.scrollHeight, empty: Math.round(document.documentElement.scrollHeight - document.querySelector('.h-foot').getBoundingClientRect().bottom - scrollY) }));
      const start = await size();
      await k.tap('.name');
      await k.keyboard.type('Manali 2027');
      await wait(k);
      ok(`${w}×${h}: typing the name changes nothing`, same(await size(), start) && (await at(k)) === 0, [start, await size(), await at(k)]);
      await k.tap('.pn');
      await wait(k);
      const y = await at(k);
      await k.keyboard.type('Asha');
      await wait(k);
      const named = await size();
      ok(`${w}×${h}: nor does typing yours`, (await at(k)) === y && named.empty === start.empty, [y, await at(k), start, named]);
      await k.keyboard.press('Enter');
      await add(k, ['Ravi', 'Meera']);
      await wait(k);
      const typed = await size();
      ok(`${w}×${h}: no empty space after the names`, typed.empty === start.empty, [start, typed]);
      await k.evaluate(() => document.querySelector('.h-foot .h-link:last-child').click());
      await k.waitForSelector('.bill-form', { state: 'detached' });
      await k.goBack();
      await k.waitForSelector('.bill-form');
      await wait(k, 700);
      ok(`${w}×${h}: the same page after a visit to Privacy`, same(await size(), typed), [typed, await size()]);
      await k.tap('.pn');
      await wait(k);
      ok(`${w}×${h}: and after tapping a name`, same(await size(), typed), [typed, await size()]);
      await k.context().close();
    }

    // The first line is "Your name": only without it does the trip ask who you are
    const w = await open();
    await w.fill('.name', 'Nameless');
    await w.fill('.pn >> nth=1', 'Ravi');
    await w.click('.h-start');
    ok('no name on the first line: asks who you are', await w.waitForSelector('.pick:has-text("Ravi")').then(() => true, () => false));
    const known = await open();
    await known.fill('.name', 'Known');
    await known.fill('.pn >> nth=0', 'Asha');
    await known.fill('.pn >> nth=1', 'Ravi');
    await known.click('.h-start');
    await known.waitForSelector('.me-chip:has-text("You are Asha")');
    await wait(known, 1200);
    ok('with a name there: no question', !(await known.$('.modal')));

    const f = await open({ height: 664 });
    await f.fill('.name', 'First');
    await f.click('.pn >> nth=0');
    await add(f, PEOPLE.slice(0, 6));
    await wait(f, 500);
    await f.click('.h-start');
    await f.waitForSelector(':is(.me-chip, .side-me):has-text("Asha") >> visible=true');
    await f.waitForSelector('.modal', { state: 'detached' });
    await f.click('.appbar .back');
    await f.waitForSelector('.wall');
    await wait(f, 600);
    ok('after the first trip, the list starts at its top', (await at(f)) === 0, await at(f));

    const q = await open();
    await q.fill('.name', 'Second');
    await q.click('.pn >> nth=0');
    await add(q, ['Asha', 'Ravi', 'Meera']);
    await q.locator('.pn').nth(2).fill('');
    await wait(q);
    ok('emptying the last name leaves one empty line', same(await names(q), ['Asha', 'Ravi', '']), await names(q));
  };

  const trips = async () => {
    const p = await open({ trips: TRIPS });
    await wait(p); // right after loading, scrolling counts as the page going back to where it was
    ok('every trip, with who is in it', (await p.$$('.pic-bill')).length === 8 && /Asha, Ravi and 2 more/.test(await p.innerText('.wall')));
    const pin = () => p.evaluate(() => { const f = document.querySelector('.h-pin .join-row').getBoundingClientRect(), b = document.querySelector('.h-pin .h-go').getBoundingClientRect(); return { code: f.top < innerHeight && !document.querySelector('.tuck'), start: b.bottom <= innerHeight }; });
    ok('code field and Start in view', same(await pin(), { code: true, start: true }), await pin());
    await scroll(p, 260);
    await wait(p);
    ok('scrolling down hides the code field, not Start', same(await pin(), { code: false, start: true }), await pin());
    const sizes = await p.evaluate(() => ({ h1: document.querySelector('.h-bar h1').getBoundingClientRect().height, brand: getComputedStyle(document.querySelector('.h-brand span')).opacity }));
    ok('the headline is in the bar', sizes.h1 < 24 && sizes.brand === '0', sizes);
    await scroll(p, 255);
    await wait(p);
    ok('scrolling up the least bit brings it back', (await pin()).code);
    await scroll(p, 1e5);
    await wait(p);
    ok('it is there at the end of the list', (await pin()).code);
    await scroll(p, 130);
    await wait(p, 900);
    ok('let go halfway: finishes the move', [0, 200].includes(await at(p)), await at(p));

    await scroll(p, 1e5);
    await p.click('text=Edit this list');
    await wait(p, 250);
    await p.click('[aria-label="Remove Hampi from this list"]');
    await p.waitForSelector('.toast');
    ok('a trip can be taken off the list', (await p.$$('.pic-bill')).length === 7);
    await p.click('.toast >> text=Undo');
    await wait(p);
    ok('Undo puts it back in its place', /Hampi/.test(await p.innerText('.wall > li:nth-child(8)')));
    await p.click('text=Done');

    await p.click('text=Start a new trip');
    await p.waitForSelector('.bill-form');
    await p.click('[aria-label="Back to your trips"]');
    await p.waitForSelector('.wall');
    ok('Start a new trip, and back', new URL(p.url()).pathname === '/');
    await p.click('text=Start a new trip');
    await p.fill('.name', 'Sikkim');
    await p.fill('[aria-label="Your name"]', 'Asha');
    await wait(p, 300);
    await p.click('text=Start the trip');
    await p.waitForSelector(':is(.me-chip, .side-me):has-text("Asha") >> visible=true');
    await p.waitForSelector('.modal', { state: 'detached' });
    await wait(p, 600);
    await p.goBack();
    await p.waitForSelector('.wall');
    ok('back from the new trip skips the bill; the trip is on top', /Sikkim\s+Asha\s+No expenses yet/.test(await p.innerText('.wall > li:first-child')), await p.innerText('.wall > li:first-child'));

    // The bill turns into the balance card and back. The browser drops that the moment one of its parts is
    // replaced, which once cut it off after 50ms: when the trip's data arrived.
    await p.evaluate(() => {
      const start = document.startViewTransition;
      document.startViewTransition = function go(update) {
        const vt = start.call(document, update);
        window.__vt = vt.ready.then(async () => {
          const began = performance.now();
          const names = document.getAnimations().map((x) => x.effect.pseudoElement || '');
          const loading = !!document.querySelector('.skel-hero');
          await vt.finished;
          return { ms: Math.round(performance.now() - began), card: ['old', 'new'].every((x) => names.includes(`::view-transition-${x}(trip-card)`)), loading };
        });
        return vt;
      };
    });
    const moved = async (tap, there) => { await tap(); await p.waitForSelector(there); return p.evaluate(() => window.__vt); };
    const whole = (r, ms = 400) => r.card && r.ms >= ms;
    const sikkim = '.pic-open:has-text("Sikkim")';
    const home = () => moved(() => p.click('.appbar .back'), '.wall');
    await wait(p, 500); // a forced click doesn't wait for the page change to be over
    let r = await moved(() => p.click(sikkim, { force: true }), '.trip-page'); // nothing in it, so it waits for the server
    ok('opening a trip that still has to load: the whole movement', whole(r), r);
    await p.waitForSelector('.hero-card');
    await p.click('text=Add the first expense');
    await p.fill('.modal input[aria-label="Amount"]', '900');
    await p.fill('input[placeholder="Dinner, taxi, hotel…"]', 'Dinner');
    await p.click('.modal-foot >> text=Add');
    await p.waitForSelector('.modal', { state: 'detached' });
    r = await home();
    ok('going back: the whole movement', whole(r, 300), r);
    await wait(p, 300);
    r = await moved(() => p.click(sikkim, { force: true }), '.trip-page');
    ok('opening a trip this phone has: complete from the first frame', whole(r) && !r.loading, r);
    await home();

    const few = await open({ trips: TRIPS.slice(0, 2) });
    const one = await open({ trips: TRIPS.slice(0, 1) });
    ok('one trip: nothing scrolls', await one.evaluate(() => document.documentElement.scrollHeight <= innerHeight));
    await few.click('text=Edit this list');
    for (const n of ['Goa trip', 'Flat 302']) { await few.evaluate(() => { // every frame: is it gone for good, or does it flash back?
      window.__back = false;
      const li = document.querySelector('.wall > li');
      let low = 1e9;
      const f = () => { if (!li.isConnected) return; const h = +getComputedStyle(li).opacity; if (h > low + 0.05) window.__back = true; low = Math.min(low, h); requestAnimationFrame(f); };
      f();
      const start = document.startViewTransition;
      window.__moves ||= [];
      if (!window.__wrapped) { window.__wrapped = true; document.startViewTransition = function (fn) { const t0 = performance.now(); const vt = start.call(document, fn); vt.ready.then(() => { const names = document.getAnimations().map((a) => a.effect?.pseudoElement || ''); window.__moves.push({ pair: names.some((x) => x.includes('the-pair')), t0 }); }, () => window.__moves.push({ skipped: true })); return vt; }; }
    }); await few.click(`[aria-label="Remove ${n} from this list"]`); await wait(few, 500); ok(`${n} doesn't flash back`, !(await few.evaluate(() => window.__back))); }
    const moves = () => few.evaluate(() => window.__moves);
    ok('the page changes smoothly, the halves come along', (await moves()).length === 1 && (await moves())[0].pair, await moves());
    await wait(few, 500);
    ok('the message is clear of the code field', await few.evaluate(() => document.querySelector('.toast').getBoundingClientRect().top >= document.querySelector('.join-row').getBoundingClientRect().bottom));
    ok('the last one gone: the first-visit bill, with Undo', !!(await few.$('.bill-form')) && await few.isVisible('.toast-undo'));
    await few.click('.toast-undo');
    ok('Undo brings the list back', await few.waitForSelector('.wall').then(() => true));
    await wait(few, 600);
    ok('just as smoothly', (await moves()).length === 2 && (await moves())[1].pair, await moves());
    const fast = await open({ trips: TRIPS.slice(0, 4) });
    await fast.click('text=Edit this list');
    await fast.evaluate(() => { const x = [...document.querySelectorAll('.pic-x')]; x[0].click(); setTimeout(() => x[1].click(), 90); });
    await wait(fast, 700);
    const left = await fast.$$eval('.pic-name', (e) => e.map((n) => n.textContent));
    ok('two taken off quickly: both stay gone', same(left, ['Manali in June', 'Office lunches']), left);
  };

  // The bills on phones: in place at every size, two beside each other, and the halves stand on the first one while it floats
  const sizes = async () => {
    await Promise.all([[320, 568], [360, 640], [412, 915], [700, 1000], [844, 390]].map(async ([width, height]) => {
      const p = await open({ trips: TRIPS.map((t, i) => (i === 1 ? { ...t, name: 'The big college reunion in Pondicherry', people: ['Asha', 'Venkatanarasimharajuvaripeta', 'Meera'] } : t)), width, height });
      await p.evaluate((l) => l.forEach((t, i) => { if (i < 6) localStorage[`sum:${t.code}`] = JSON.stringify({ total: [0, 99999999900, 9999900, 26800000, 30000, 506310000][i], currency: '₹' }); }), TRIPS);
      await p.reload();
      await p.waitForSelector('.pic-sum .late');
      const bad = await p.evaluate(() => {
        const box = (e) => e.getBoundingClientRect();
        const bills = [...document.querySelectorAll('.wall > li')];
        return Object.entries({
          sideways: document.documentElement.scrollWidth > innerWidth,
          across: bills[0].offsetWidth !== document.querySelector('.wall').offsetWidth,
          halves: [...bills[0].querySelectorAll('.scene img')].some((e) => box(e).top < box(bills[0].querySelector('.sky')).top + 1) || box(document.querySelector('.h-cap .half.mint')).right > box(bills[0]).right - 8, // nothing reaches up into them
          beside: bills[1].offsetTop !== bills[2].offsetTop,
          amounts: [...document.querySelectorAll('.pic-sum, .pic-sum b, li:not(:nth-child(2)) .pic-sum span')].some((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline'),
          tall: [...document.querySelectorAll('.pic-paper')].some((e) => box(e.querySelector('.pic-sum')).bottom > box(e).bottom - 11 || box(e.querySelector('small')).bottom > box(e.querySelector('.pic-sum')).top + 1),
          pin: box(document.querySelector('.h-pin .join-row')).bottom > innerHeight,
        }).filter(([, v]) => v).map(([k]) => k);
      });
      ok(`${width}×${height}: every bill has its place`, !bad.length, bad);
      await p.context().close();
    }));
    const p = await open({ trips: TRIPS });
    const ways = await p.evaluate(() => new Promise((done) => {
      const all = [];
      const y = (e) => parseFloat(e.style.translate.split(' ')[1]) || 0;
      const end = performance.now() + 4000;
      const f = () => { all.push([y(document.querySelector('.pic-bill')), y(document.querySelector('.h-cap .halves'))]); if (performance.now() < end) requestAnimationFrame(f); else done(all); };
      f();
    }));
    ok('the first bill floats, and the halves with it', new Set(ways.map((w) => w[0])).size > 30 && ways.every(([a, b]) => Math.abs(a - b) < 0.02), ways.slice(-3));
    await scroll(p, 300);
    await wait(p, 600);
    ok('on the bar they stand still', /^0(px)?( 0(px)?)?$/.test(await p.$eval('.h-cap .halves', (e) => e.style.translate)), await p.$eval('.h-cap .halves', (e) => e.style.translate));
  };

  const others = async () => {
    const l = await open({ trips: TRIPS, width: 844, height: 390 });
    ok('phone held sideways: a trip and both actions in view', await l.evaluate(() => document.querySelector('.pic-bill').getBoundingClientRect().bottom < document.querySelector('.h-pin').getBoundingClientRect().top && document.querySelector('.h-pin').getBoundingClientRect().bottom <= innerHeight));
    const s = await open({ width: 390, height: 664 });
    ok('short phone: the bill with its button fits', await s.evaluate(() => document.querySelector('.h-start').getBoundingClientRect().bottom <= innerHeight));
    for (const [w, h] of [[412, 800], [390, 844], [1280, 800]]) {
      const v = await open({ width: w, height: h });
      ok(`${w}×${h}: a new trip and the field for a code, both in view`, await v.evaluate(() => ['.h-start', '.join-row'].every((q) => { const r = document.querySelector(q).getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; })));
      await v.context().close();
    }
    const small = await open({ width: 360, height: 640 });
    ok('360×640: the whole bill with its button in view', await small.evaluate(() => document.querySelector('.h-start').getBoundingClientRect().bottom <= innerHeight));
    const tiny = await open({ width: 320, height: 568 });
    ok('320px: what the code field is for fits in it', await tiny.$eval('.join-row input', (i) => { const c = document.createElement('canvas').getContext('2d'); c.font = getComputedStyle(i).font; return c.measureText(i.placeholder).width <= i.clientWidth; }));
    // The code field sits at the bottom of the screen, and never under the bill
    const low = await open({ width: 412, height: 870 });
    const field = () => low.evaluate(() => { const r = document.querySelector('.join-row').getBoundingClientRect(), b = document.querySelector('.bill-form').getBoundingClientRect(); return { low: r.bottom > innerHeight - 100 && r.bottom <= innerHeight, clear: b.bottom <= r.top }; });
    const good = { low: true, clear: true };
    ok('the code field is at the bottom', same(await field(), good), await field());
    await low.focus('.bill-currency select');
    ok('the currency’s arrow doesn’t repeat when it’s focused', await low.$eval('.bill-currency select', (e) => getComputedStyle(e).backgroundRepeat) === 'no-repeat', await low.$eval('.bill-currency select', (e) => getComputedStyle(e).backgroundRepeat));
    await low.focus('.pn');
    await add(low, PEOPLE.slice(0, 10));
    await scroll(low, 1e5);
    await wait(low);
    ok('and after a long list', same(await field(), good), await field());
    const still = await open({ reducedMotion: 'reduce' });
    await wait(still, 2600);
    ok('reduced motion: nothing moves on its own', await still.evaluate(() => document.getAnimations().length === 0));
    const text = await s.evaluate(() => fetch('/').then((r) => r.text()));
    ok('the words are in the page itself, for search engines', ['href="/how-it-works"', 'application/ld+json', 'rel="canonical"'].every((x) => text.includes(x)));
    ok('and never seen twice', (await s.$$('.before-app')).length === 0);
    // The opening plays once per device, and they come to rest
    const first = await (await br.newContext({ viewport: { width: 390, height: 844 } })).newPage();
    first.on('pageerror', (e) => errs.push(e.message));
    const running = () => first.evaluate(() => document.getAnimations().filter((a) => a.effect.target?.closest?.('.half')).length);
    await first.goto(BASE); await first.waitForSelector('[data-ready]');
    ok('first visit: the bill tears in two', (await running()) > 0);
    await first.reload(); await first.waitForSelector('[data-ready]');
    ok('second time it does not', (await running()) === 0);
    await wait(first, 9000);
    let moves = 0;
    for (let i = 0; i < 25; i++) { moves += await running(); await wait(first, 100); }
    ok('left alone, they rest', moves === 0, moves);
  };

  await Promise.all([bill(), trips(), sizes(), others()]);
  console.log('ERRORS', errs);
  await br.close();
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
