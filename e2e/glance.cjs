// E2E check (Playwright). See e2e/README.md for how to run it.
// The home page on a computer: the trip that's pointed at is shown beside the list, with the same numbers as its own page.
const { chromium } = require('playwright');
const BASE = process.env.E2E_BASE || 'http://127.0.0.1:5173';
const FS = `http://127.0.0.1:${process.env.E2E_FS_PORT || 8080}/v1/projects/demo-splitter/databases/(default)/documents/trips`;

(async () => {
  const br = await chromium.launch();
  const errs = [];
  const ok = (label, good, got) => { console.log(good ? 'ok  ' : 'FAIL', label, good ? '' : JSON.stringify(got)); if (!good) process.exitCode = 1; };
  const pick = (n) => Array.from({ length: n }, () => '23456789ABCDEFGH'[Math.floor(Math.random() * 16)]).join('');
  const val = (x) => (typeof x === 'string' ? { stringValue: x } : typeof x === 'number' ? { integerValue: String(x) } : x instanceof Date ? { timestampValue: x.toISOString() } : Array.isArray(x) ? { arrayValue: { values: x.map(val) } } : { mapValue: { fields: Object.fromEntries(Object.entries(x).map(([k, y]) => [k, val(y)])) } });
  const put = async (path, o) => {
    const r = await fetch(`${FS}/${path}`, { method: 'PATCH', headers: { Authorization: 'Bearer owner', 'content-type': 'application/json' }, body: JSON.stringify({ fields: val(o).mapValue.fields }) });
    if (!r.ok) throw new Error(await r.text());
  };
  const made = Date.now();
  const spend = (code, i, title, paidBy, amount, who) => put(`${code}/entries/e${i}`, {
    type: 'expense', title, amount, paidBy, date: `2026-12-${10 + i}`, split: { mode: 'equal', parts: Object.fromEntries(who.map((w) => [w, 1])) }, createdAt: new Date(made + i * 1000), updatedAt: new Date(made + i * 1000), createdBy: 'asha',
  });
  const [goa, flat, empty, lost] = [pick(10), pick(10), pick(10), pick(10)];
  const people = [{ id: 'asha', name: 'Asha' }, { id: 'ravi', name: 'Ravi' }, { id: 'dev', name: 'Dev' }];
  await Promise.all([[goa, 'Goa', people], [flat, 'Flat', people.slice(0, 2)], [empty, 'Manali', people.slice(0, 1)]].map(([c, name, who]) => put(c, { name, currency: '₹', people: who, createdAt: new Date() })));
  await Promise.all([
    ...['Villa', 'Lunch', 'Petrol', 'Scooters', 'Dinner', 'Boat', 'Chai'].map((t, i) => spend(goa, i, t, i % 2 ? 'ravi' : 'asha', 30000 * (i + 1), ['asha', 'ravi', 'dev'])),
    spend(flat, 1, 'Rent', 'ravi', 2400000000, ['asha', 'ravi']),
  ]);
  const trips = [[goa, 'Goa', people], [flat, 'Flat', people.slice(0, 2)], [empty, 'Manali', people.slice(0, 1)], [lost, 'Gone', people]].map(([code, name, who]) => ({ code, name, at: 1, people: who.map((x) => x.name) }));

  const open = async ({ me = true, width = 1280, height = 800, ...more } = {}) => {
    const p = await (await br.newContext({ viewport: { width, height }, ...more })).newPage();
    p.setDefaultTimeout(12000);
    p.on('pageerror', (e) => errs.push(e.message));
    await p.addInitScript(([list, set]) => { if (!localStorage.recentTrips) { localStorage.recentTrips = JSON.stringify(list); if (set) for (const t of list) localStorage[`me:${t.code}`] = 'asha'; } }, [trips, me]);
    await p.goto(BASE);
    await p.waitForSelector('.pile');
    return p;
  };
  const title = (p) => p.textContent('.glance h2');
  const shows = (p, name, sel = '.glance-mine') => p.waitForFunction(([n, s]) => document.querySelector('.glance h2')?.textContent === n && document.querySelector(`.glance ${s}`), [name, sel]).then(() => true, () => false);
  const stub = (n) => `.stub-open:has-text("${n}")`;

  const main = async () => {
    const p = await open();
    ok('the last opened trip is shown', await shows(p, 'Goa'), await title(p));
    ok('only whole rows of the latest', await p.evaluate(() => { const l = document.querySelector('.glance-latest').getBoundingClientRect(); const r = [...document.querySelectorAll('.glance-latest li')].map((x) => x.getBoundingClientRect()).filter((x) => x.left < l.right); return r.length > 1 && r.every((x) => x.bottom <= l.bottom + 1); }));
    ok('newest first', await p.textContent('.glance-latest li') === 'ChaiYou paid₹2,100', await p.textContent('.glance-latest li'));
    const mine = await p.textContent('.glance-mine b');

    // Pointing at another one: it swaps gradually, out and in, and the bill keeps its size
    const frames = await p.evaluate(async (sel) => {
      const el = [...document.querySelectorAll('.stub')].find((s) => s.textContent.includes(sel));
      const out = [];
      el.dispatchEvent(new PointerEvent('pointerover', { bubbles: true, pointerType: 'mouse' }));
      const end = performance.now() + 700;
      await new Promise((res) => { const f = () => { const g = document.querySelector('.glance-in'); out.push([g.querySelector('h2').textContent, +getComputedStyle(g).opacity, document.querySelector('.glance').offsetHeight]); if (performance.now() < end) requestAnimationFrame(f); else res(); }; f(); });
      return out;
    }, 'Flat');
    const part = (n) => frames.filter(([t, o]) => t === n && o > 0.02 && o < 0.98).length;
    ok('swaps gradually, both ways', part('Goa') > 1 && part('Flat') > 1, [part('Goa'), part('Flat')]);
    ok('the bill keeps its size', new Set(frames.map((f) => f[2])).size === 1);
    ok('and shows the other trip', await shows(p, 'Flat') && /You owe₹1,20,00,000/.test(await p.textContent('.glance-mine')), await p.textContent('.glance-mine'));
    ok('its row is marked', await p.$eval('.stub.picked', (e) => e.textContent.includes('Flat')));

    // Crossing the list on the way to somewhere else
    await p.hover(stub('Goa'));
    await shows(p, 'Goa');
    await p.evaluate(() => { // in the page itself, so a busy computer can't make it slower
      const [a, b] = ['Flat', 'Manali'].map((n) => [...document.querySelectorAll('.stub')].find((s) => s.textContent.includes(n)));
      const send = (el, type, to) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerType: 'mouse', relatedTarget: to }));
      send(a, 'pointerover'); send(a, 'pointerout', b); send(b, 'pointerover', a); send(b, 'pointerout', document.body);
    });
    await p.waitForTimeout(400);
    ok('moving across the list changes nothing', await title(p) === 'Goa', await title(p));

    await p.hover(stub('Manali'));
    ok('nothing spent yet: an empty bill', await shows(p, 'Manali', '.glance-none i'));
    // This device knows by now that there's nothing: the server has to say so again
    await p.reload();
    await p.hover(stub('Manali'));
    ok('and again at the next visit', await shows(p, 'Manali', '.glance-none i'));
    await p.hover(stub('Gone'));
    ok('nothing known: says to open it', await p.waitForFunction(() => /Open it to see/.test(document.querySelector('.glance-none')?.textContent)).then(() => true, () => false));

    // Someone else adds an expense while it's in view
    await p.focus(stub('Goa'));
    ok('works with the keyboard', await shows(p, 'Goa'));
    await p.waitForTimeout(1200);
    await spend(goa, 9, 'Taxi', 'dev', 90000, ['asha', 'ravi', 'dev']);
    ok('stays up to date', await p.waitForFunction(() => /Taxi/.test(document.querySelector('.glance-latest')?.textContent)).then(() => true, () => false));
    const now = await p.textContent('.glance-mine b');
    ok('the balance moved too', now !== mine, [mine, now]);

    await p.click('.glance-latest', { force: true }); // the whole bill is one button
    await p.waitForSelector('.hero-card');
    await p.waitForTimeout(700);
    ok('a click on the bill opens the trip', p.url().endsWith(goa));
    ok('same balance as the trip page', (await p.textContent('.side-me')).includes(now), [now, await p.textContent('.side-me')]);
    await p.goBack();
    ok('back: the same trip is shown', await shows(p, 'Goa'));
    await p.waitForTimeout(500);
    await p.click(stub('Flat'));
    await p.waitForSelector('.hero-card');
    ok('a click on the list still opens a trip', p.url().endsWith(flat));
  };

  const rest = async () => {
    const who = await open({ me: false });
    ok('not known who you are: what was spent, no balance', await shows(who, 'Goa') && /^Spent together/.test(await who.textContent('.glance-mine')) && !(await who.$('.glance-with')));
    const phone = await open({ width: 390, height: 844, isMobile: true, hasTouch: true });
    await phone.waitForTimeout(800);
    ok('not on phones', !(await phone.$('.glance')));
    for (const [width, height] of [[840, 560], [914, 962], [1024, 768], [1280, 800], [1920, 1080]]) {
      const p = await open({ width, height });
      await shows(p, 'Goa');
      await p.hover(stub('Flat')); // a large amount
      await shows(p, 'Flat');
      const bad = await p.evaluate(() => {
        const box = (s) => document.querySelector(s).getBoundingClientRect();
        const [g, list, pin, h1, pair] = ['.glance', '.h-sheet', '.h-pin', 'h1', '.h-bar .halves'].map(box);
        return Object.entries({
          overlap: list.right > g.left, below: g.bottom > innerHeight || pin.bottom > innerHeight, title: h1.right > pair.left,
          sideways: document.documentElement.scrollWidth > innerWidth, cut: [...document.querySelectorAll('.glance-mine, .glance-in')].some((e) => e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1),
        }).filter(([, v]) => v).map(([k]) => k);
      });
      ok(`${width}×${height}: everything has its place`, !bad.length, bad);
      if (height < 768) continue;
      const whole = await p.evaluate(() => [...document.querySelectorAll('.stub-open small')].filter((e) => e.getBoundingClientRect().bottom <= document.querySelector('.h-pin').getBoundingClientRect().top).length);
      ok(`${width}×${height}: at least three trips in view`, whole >= 3, whole);
    }
  };

  await Promise.all([main(), rest()]);
  console.log('ERRORS', JSON.stringify(errs));
  await br.close();
})().catch((e) => { console.log('FAIL', e.message); process.exit(1); });
