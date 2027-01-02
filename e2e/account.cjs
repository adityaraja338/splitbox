// E2E check (Playwright). See e2e/README.md for how to run it.
// Optional Google login: trips are saved to an account and come along to another device. Google itself is played by
// this script: it answers the visit to accounts.google.com with a token, which the Auth emulator accepts unsigned.
const { chromium } = require('playwright');
const { autoConfirm } = require('./helpers.cjs');
const BASE = process.env.E2E_BASE || 'http://127.0.0.1:5173';
const FS = `http://127.0.0.1:${process.env.E2E_FS_PORT || 8080}/v1/projects/demo-splitter/databases/(default)/documents`;

(async () => {
  const br = await chromium.launch();
  const errs = [];
  const ok = (label, good, got) => { console.log(good ? 'ok  ' : 'FAIL', label, good ? '' : JSON.stringify(got)); if (!good) process.exitCode = 1; };
  const run = Math.random().toString(36).slice(2);
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');

  const device = async ({ who = `asha-${run}`, answer, ...more } = {}) => {
    const ctx = await br.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, ...more });
    const p = await ctx.newPage();
    p.setDefaultTimeout(15000);
    p.on('pageerror', (e) => errs.push(e.message));
    p.google = { who, answer };
    p.asked = [];
    await autoConfirm(p);
    await ctx.route('https://accounts.google.com/**', (route) => {
      const q = new URL(route.request().url()).searchParams;
      p.asked.push(Object.fromEntries(q));
      const token = [{ alg: 'none', typ: 'JWT' }, { iss: 'https://accounts.google.com', aud: q.get('client_id'), sub: p.google.who, email: `${p.google.who}@example.com`, email_verified: true, name: 'Asha Rao', nonce: q.get('nonce') }].map(b64).join('.');
      const hash = p.google.answer ? p.google.answer(q, token) : `state=${q.get('state')}&id_token=${token}.`;
      return route.fulfill({ contentType: 'text/html', body: `<script>location.replace(${JSON.stringify(`${q.get('redirect_uri')}#${hash}`)})</script>` });
    });
    await p.goto(BASE);
    await p.waitForSelector('.home[data-ready]');
    return p;
  };
  const trip = async (p, name, people) => {
    if (await p.$('.wall')) { await p.click('text=Start a new trip'); await p.waitForSelector('.bill-form'); await p.waitForTimeout(400); }
    await p.fill('.name', name);
    await p.click('.pn');
    for (const n of people) { await p.keyboard.type(n); await p.keyboard.press('Enter'); await p.waitForTimeout(80); }
    await p.click('.h-start');
    await p.waitForSelector(':is(.me-chip, .side-me) >> visible=true');
    await p.waitForSelector('.modal', { state: 'detached' });
    const code = p.url().split('/').pop();
    await p.click('[aria-label="All trips"]:visible, button:has-text("All trips"):visible');
    await p.waitForSelector('.wall');
    await p.waitForTimeout(500);
    return code;
  };
  const sheet = async (p) => { await p.evaluate(() => scrollTo(0, 0)); await p.click('.h-account'); await p.waitForSelector('.account-sheet'); await p.waitForTimeout(300); };
  const signIn = async (p) => { await sheet(p); await p.click('.google-btn'); await p.waitForSelector('.toast'); return p.textContent('.toast span'); };
  const pile = (p) => p.$$eval('.pic-name', (e) => e.map((x) => x.textContent));
  const until = async (p, fn, arg) => p.waitForFunction(fn, arg, { timeout: 12000 }).then(() => true, () => false);
  const has = (p, names) => until(p, (want) => [...document.querySelectorAll('.wall > li:not(.closing) .pic-name')].map((e) => e.textContent).join('|') === want, names.join('|'));

  const sameAccount = async () => {
    const a = await device();
    const goa = await trip(a, 'Goa', ['Asha', 'Ravi']);
    await trip(a, 'Flat', ['Asha', 'Kabir']);
    const uid = () => new Promise((res) => { const r = indexedDB.open('firebaseLocalStorageDb'); r.onsuccess = () => { const g = r.result.transaction('firebaseLocalStorage').objectStore('firebaseLocalStorage').getAll(); g.onsuccess = () => res(g.result[0].value.uid); }; });
    const before = await a.evaluate(uid);
    const said = await signIn(a);
    ok('signed in, says what was saved', /2 trips are saved/.test(said), said);
    ok('token is out of the address bar', a.url() === `${BASE}/`, a.url());
    const q = a.asked[0];
    ok('Google gets the right question', q.response_type === 'id_token' && q.redirect_uri === `${BASE}/signed-in` && q.scope === 'openid email profile' && q.prompt === 'select_account', q);
    ok('the first time, the device keeps its id', await a.evaluate(uid) === before);
    ok('the button shows your initial', await a.textContent('.h-account.in b') === 'A');
    await a.reload();
    ok('no flash of "Sign in" after a reload', await a.waitForSelector('.h-account').then((e) => e.evaluate((x) => x.classList.contains('in'))));

    // Another phone that already has a trip of its own
    const b = await device();
    await trip(b, 'Office', ['Neha', 'Sam']);
    const old = await b.evaluate(uid);
    ok('second device: signed in', /3 trips are saved/.test(await signIn(b)));
    ok('second device: same account', await b.evaluate(uid) === before && old !== before);
    ok('second device: all trips, last opened first', await has(b, ['Office', 'Flat', 'Goa']), await pile(b));
    ok('first device gets the new one', await has(a, ['Office', 'Flat', 'Goa']), await pile(a));
    await b.waitForSelector('.toast', { state: 'detached' }); // it lies over the bill
    await b.click('.pic-open:has-text("Goa")', { force: true });
    await b.waitForSelector('.hero-card');
    await b.waitForTimeout(700);
    ok('second device: knows who you are', !(await b.$('text=Who are you?')) && await b.evaluate((c) => !!localStorage.getItem(`me:${c}`), goa));
    await b.goBack();
    await b.waitForSelector('.wall');
    await b.waitForTimeout(600);

    // Nobody else can see the list
    const open = await fetch(`${FS}/users/${before}/trips`);
    ok('the list is private: not without signing in', open.status === 403, open.status);
    const c = await device({ who: `ravi-${run}` });
    await signIn(c);
    ok('another account starts empty', !(await c.$('.wall')));
    const theirs = await c.evaluate(() => new Promise((res) => { const r = indexedDB.open('firebaseLocalStorageDb'); r.onsuccess = () => { const g = r.result.transaction('firebaseLocalStorage').objectStore('firebaseLocalStorage').getAll(); g.onsuccess = () => res(g.result[0].value.stsTokenManager.accessToken); }; }));
    const peek = await fetch(`${FS}/users/${before}/trips`, { headers: { Authorization: `Bearer ${theirs}` } });
    ok('the list is private: not for another account', peek.status === 403, peek.status);
    const write = await fetch(`${FS}/users/${before}/trips/ABCDEFGH23`, { method: 'PATCH', headers: { Authorization: `Bearer ${theirs}`, 'content-type': 'application/json' }, body: JSON.stringify({ fields: { name: { stringValue: 'x' } } }) });
    ok('nor can another account add to it', write.status === 403, write.status);
    await c.context().close();

    // Taking one off, and Undo, on both
    await b.click('text=Edit this list');
    await b.click('[aria-label="Remove Office from this list"]');
    ok('taken off: gone on the other device too', await has(a, ['Goa', 'Flat']), await pile(a));
    await b.click('.toast >> text=Undo');
    ok('Undo: back on both', await has(a, ['Goa', 'Office', 'Flat']) && await has(b, ['Goa', 'Office', 'Flat']), [await pile(a), await pile(b)]);

    // Offline: the list still works, and catches up later
    await b.context().setOffline(true);
    await b.click('[aria-label="Remove Flat from this list"]');
    await b.waitForTimeout(500);
    await sheet(b);
    await b.click('text=Sign out');
    await b.waitForTimeout(350);
    await b.click('text=Leave them here');
    ok('unsent changes: not signed out yet', await until(b, () => /Can't sign out yet/.test(document.querySelector('.toast')?.textContent)));
    await b.context().setOffline(false);
    await b.click('.account-sheet [aria-label="Close"]');
    ok('back online: the change arrives', await has(a, ['Goa', 'Office']), await pile(a));

    // Signing out: both ways
    await sheet(b);
    await b.click('text=Sign out');
    await b.waitForTimeout(350);
    await b.click('text=Leave them here');
    await b.waitForSelector('.account-sheet', { state: 'detached' });
    ok('signed out, trips left here', (await pile(b)).length === 2 && await b.textContent('.h-account') === 'Sign in');
    await trip(b, 'After', ['Neha']);
    await a.waitForTimeout(1200);
    ok('nothing goes to the account any more', (await pile(a)).length === 2);
    ok('signed in again: joined up', /3 trips/.test(await signIn(b)) && await has(a, ['After', 'Goa', 'Office']), await pile(a));
    await b.waitForTimeout(400);
    await sheet(b);
    await b.click('text=Sign out');
    await b.waitForTimeout(350);
    await b.click('text=Take them off');
    await b.waitForSelector('.bill-form');
    await b.waitForSelector('.h-account:has-text("Sign in")');
    ok('signed out and cleared: nothing left here', await b.evaluate(() => !Object.keys(localStorage).some((k) => /^(me|seen):|recentTrips|account/.test(k))));
    await a.waitForTimeout(800);
    ok('the account still has them', (await pile(a)).length === 3);

    // Deleting the account asks Google again
    await signIn(b);
    await has(b, ['After', 'Goa', 'Office']);
    a.google.who = `ravi-${run}`;
    await a.waitForTimeout(300);
    const drop = async () => { await sheet(a); await a.click('text=Delete account'); };
    await drop();
    ok('deleting with another Google account: refused', await until(a, () => /another Google account/.test(document.querySelector('.toast')?.textContent)));
    ok('it suggested the right one', a.asked.at(-1).login_hint === `asha-${run}@example.com`, a.asked.at(-1));
    a.google.who = `asha-${run}`;
    await a.waitForSelector('.toast', { state: 'detached' });
    await drop();
    ok('account deleted', await until(a, () => /account is deleted/.test(document.querySelector('.toast')?.textContent)));
    ok('trips stay on this device', (await pile(a)).length === 3 && await a.textContent('.h-account') === 'Sign in');
    ok('the other device notices, and keeps its trips', await until(b, () => document.querySelector('.h-account')?.textContent === 'Sign in') && (await pile(b)).length === 3, await pile(b));
    const left = await (await fetch(`${FS}/users/${before}/trips`, { headers: { Authorization: 'Bearer owner' } })).json();
    ok('nothing of the list is left', !left.documents, left);
  };

  const goingWrong = async () => {
    const p = await device({ answer: () => 'error=access_denied' });
    ok('cancelled: says so', await signIn(p) === 'Not signed in' && await p.textContent('.h-account') === 'Sign in');
    p.google.answer = (q, t) => `state=other&id_token=${t}.`;
    await p.waitForSelector('.toast', { state: 'detached' });
    ok('an answer we didn’t ask for: refused', /try again/.test(await signIn(p)));
    p.google.answer = (q, t) => { const [h, b] = t.split('.'); return `state=${q.get('state')}&id_token=${h}.${b64({ ...JSON.parse(Buffer.from(b, 'base64url')), nonce: 'old' })}.`; };
    await p.waitForSelector('.toast', { state: 'detached' });
    ok('a token from another visit: refused', /try again/.test(await signIn(p)) && await p.textContent('.h-account') === 'Sign in');
    await p.goto(`${BASE}/signed-in#state=x&id_token=a.b.c`);
    ok('a made-up link: refused', await until(p, () => /try again/.test(document.querySelector('.toast')?.textContent)) && p.url() === `${BASE}/`);

    const w = await device({ userAgent: 'Mozilla/5.0 (Linux; Android 16; Pixel 10; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/143.0 Mobile Safari/537.36' });
    await sheet(w);
    ok('inside another app: explains instead', !!(await w.$('.account-note')) && !(await w.$('.google-btn')));
    await w.evaluate(() => { const go = history.back.bind(history); history.back = () => setTimeout(go, 300); }); // a slow phone
    await w.click('.account-sheet >> text=who can see it');
    await w.waitForSelector('.privacy-page');
    await w.waitForTimeout(500); // the sheet's own step back mustn't leave the page
    ok('privacy page', await w.textContent('h1') === 'What’s saved, and who sees it' && await w.title() === 'Privacy · Splitbox');
    await w.click('[aria-label="Back"]');
    await w.waitForSelector('.bill-form');
  };

  const screens = async () => {
    const wide = async (p, label) => { const over = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); if (over > 0) { console.log('OVERFLOW', label, over); process.exitCode = 1; } };
    for (const [width, height, colorScheme] of [[320, 640, 'dark'], [390, 844, 'light'], [1280, 800, 'light']]) {
      const p = await device({ who: `screens-${width}-${run}`, viewport: { width, height }, isMobile: width < 800, hasTouch: width < 800, colorScheme });
      const shot = async (n) => { await wide(p, `${n} ${width}`); if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/${n}-${width}.png` }); };
      const clear = () => p.evaluate(() => { const [x, y] = ['.h-account', '.h-brand span'].map((s) => document.querySelector(s).getBoundingClientRect()); return x.left >= y.right || y.left >= x.right; });
      await p.waitForTimeout(1500);
      ok(`${width}: the button is clear of the name`, await clear());
      await shot('first');
      await sheet(p);
      await shot('sheet');
      await p.click('.account-sheet [aria-label="Close"]');
      await p.waitForTimeout(400);
      for (const n of ['Goa', 'Flat', 'Office', 'Manali']) await trip(p, n, ['Asha', 'Ravi']);
      await signIn(p);
      await p.waitForTimeout(500);
      await shot('pile');
      if (width < 800) {
        await p.evaluate(() => window.scrollTo(0, 400));
        await p.waitForTimeout(500);
        ok(`${width}: scrolled, the button makes way for the pair`, await p.evaluate(() => getComputedStyle(document.querySelector('.h-account')).visibility === 'hidden'));
        await shot('scrolled');
        await p.evaluate(() => window.scrollTo(0, 0));
        await p.waitForTimeout(500);
      }
      await sheet(p);
      const heights = await p.evaluate(() => new Promise((res) => { // the choices open gradually (the motion rule in CLAUDE.md)
        const all = [];
        const until = performance.now() + 450;
        const frame = () => { all.push(Math.round(document.querySelector('.account-leave')?.closest('.collapse').offsetHeight || 0)); if (performance.now() < until) requestAnimationFrame(frame); else res([...new Set(all)]); };
        [...document.querySelectorAll('.account-sheet button')].find((b) => /Sign out/.test(b.textContent)).click();
        frame();
      }));
      ok(`${width}: the choices open gradually`, heights.length > 4, heights);
      await shot('leave');
      await p.goto(`${BASE}/privacy`);
      await p.waitForSelector('.privacy-page');
      await shot('privacy');
    }
  };

  await Promise.all([sameAccount(), goingWrong(), screens()]);
  console.log('ERRORS', JSON.stringify(errs));
  await br.close();
})().catch((e) => { console.log('FAIL', e.message); process.exit(1); });
