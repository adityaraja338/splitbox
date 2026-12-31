// E2E check (Playwright). See e2e/README.md for how to run it.
const path = require('path');
const SHOTS = path.join(__dirname, 'screenshots') + '/';
require('fs').mkdirSync(SHOTS, { recursive: true });
const { chromium } = require('playwright');
const S = SHOTS;
(async () => {
  const br = await chromium.launch(); const errs = [];
  const p = await (await br.newContext({ viewport: { width: 400, height: 860 } })).newPage();
  p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type()==='error' && errs.push(m.text()));
  await p.goto((process.env.E2E_BASE || 'http://127.0.0.1:5173'));
  await p.fill('input[aria-label="Trip name"]', 'Manali');
  await p.press('input[aria-label="Trip name"]', 'Enter');
  await p.fill('input[aria-label="Your name"]', 'Asha');
  await p.press('input[aria-label="Your name"]', 'Enter');      // jumps to next row
  await p.keyboard.type('Ravi'); await p.keyboard.press('Enter'); // adds new row
  await p.keyboard.type('Meera');
  await p.click('.people-rows li:not(.closing):last-child .pn'); await p.keyboard.type('Temp');
  await p.click('button[aria-label="Remove Temp"]');
  console.log('rows:', await p.$$eval('.people-rows input', els => els.map(e => e.value)));
  await p.screenshot({ path: S + 'h1-home.png', fullPage: true });
  await p.click('text=Start the trip');
  await p.waitForSelector('text=Who are you?');
  await p.click('.pick:has-text("Asha")');
  await p.click('.strip-add');
  await p.fill('input[aria-label="Name"]', 'Kabir'); await p.press('input[aria-label="Name"]', 'Enter');
  await p.waitForSelector('.strip-person:has-text("Kabir")');
  await p.fill('input[aria-label="Name"]', 'ravi'); await p.press('input[aria-label="Name"]', 'Enter');
  await p.waitForSelector('.people-strip .error'); console.log('dup:', await p.textContent('.people-strip .error'));
  await p.screenshot({ path: S + 'h2-strip.png' });
  console.log('strip:', await p.$$eval('.strip-name', els => els.map(e => e.textContent)));
  // Several in a row, by the button, with the cursor staying in the field; left empty, it closes
  const ok = (what, good, more) => { console.log(good ? 'ok  ' : 'FAIL', what, good ? '' : JSON.stringify(more)); if (!good) process.exitCode = 1; };
  const free = () => p.waitForFunction(() => !document.querySelector('.strip-form input').value);
  const go = '.strip-form [aria-label="Add"]';
  ok('a name that is there already stays in the field', await p.inputValue('.strip-form input') === 'ravi');
  await p.fill('.strip-form input', '');
  await p.waitForTimeout(300);
  ok('no name: no button, no message', !(await p.isVisible(go)) && !(await p.$('.people-strip .error')));
  for (const n of ['Dev', 'Zoya', 'Omar']) { await p.keyboard.type(n, { delay: 20 }); await p.click(go); await free(); }
  await p.waitForSelector('.strip-person:has-text("Omar")');
  await p.waitForTimeout(700);
  ok('three in a row, cursor still in the field', await p.evaluate(() => document.activeElement.matches('.strip-form input') && !document.activeElement.value));
  ok('in the order they were added', (await p.$$eval('.strip-name', (x) => x.map((e) => e.textContent))).join().endsWith('Kabir,Dev,Zoya,Omar'), await p.$$eval('.strip-name', (x) => x.map((e) => e.textContent)));
  ok('the newest is in view, and nothing else asks to be tapped', await p.evaluate(() => { const r = [...document.querySelectorAll('.strip-person')].at(-1).getBoundingClientRect(); return r.right <= innerWidth && r.left > 0 && !document.querySelector('.strip-add') && document.querySelectorAll('.people-strip button').length === 1; }));
  await p.keyboard.type('Tar');
  await p.click('.eyebrow >> nth=0');
  await p.waitForTimeout(600);
  ok('left with half a name: it stays', await p.inputValue('.strip-form input') === 'Tar');
  await p.fill('.strip-form input', '');
  await p.click('.eyebrow >> nth=0');
  ok('left empty: it closes and the Add circle is back', await p.waitForSelector('.strip-form', { state: 'detached' }).then(() => p.isVisible('.strip-add')));
  await p.click('.strip-add');
  await p.keyboard.press('Enter');
  ok('Enter without a name closes it too', await p.waitForSelector('.strip-form', { state: 'detached' }).then(() => p.isVisible('.strip-add')));
  await p.click('.strip-add');
  await p.keyboard.type('Isha');
  await p.evaluate(() => {
    window.__seen = [];
    const f = () => {
      const i = document.querySelector('.strip-form input');
      if (i) window.__seen.push([document.querySelector('.add-go').getAttribute('aria-busy') === 'true', i.value, [...document.querySelectorAll('.strip-name')].some((e) => e.textContent === 'Isha')]);
      requestAnimationFrame(f);
    };
    f();
  });
  await p.click(go);
  await free();
  await p.waitForTimeout(100);
  const seen = await p.evaluate(() => window.__seen);
  ok('a loader, with the name still there, until they are in the list', seen.some((x) => x[0]) && seen.every(([busy, value, there]) => (busy ? value === 'Isha' && !there : Boolean(value) !== there)), seen.filter((x, i) => i === 0 || String(x) !== String(seen[i - 1])));
  await p.route(/firestore|:8080/, (r) => r.abort());
  await p.keyboard.type('Nina');
  await p.click(go);
  ok('no connection: the loader turns, and the name is kept', await p.waitForSelector('.add-go[aria-busy="true"]').then(() => p.inputValue('.strip-form input')) === 'Nina');
  await p.waitForSelector('.add-go[aria-busy="false"]', { timeout: 60000 }).then(async () => ok('then it says what went wrong', Boolean(await p.textContent('.people-strip .error'))), () => ok('it gives up in the end', false));
  console.log('message:', await p.textContent('.people-strip .error').catch(() => ''));
  await p.unroute(/firestore|:8080/);
  errs.splice(0, errs.length, ...errs.filter((e) => !/ERR_FAILED/.test(e))); // those were on purpose
  await p.fill('.strip-form input', '');
  await p.keyboard.type('Tara');
  await p.click(go);
  await p.evaluate(() => document.activeElement.blur());
  ok('left right after adding: added, then closed', await p.waitForSelector('.strip-person:has-text("Tara")').then(() => p.waitForSelector('.strip-form', { state: 'detached' })).then(() => true));
  // zero-people trip
  await p.goto((process.env.E2E_BASE || 'http://127.0.0.1:5173'));
  await p.click('text=Start a new trip');
  await p.fill('input[aria-label="Trip name"]', 'Empty');
  await p.press('input[aria-label="Trip name"]', 'Enter');
  await p.click('text=Start the trip');
  await p.waitForSelector('.people-strip input');
  console.log('empty trip shows add form');
  console.log('ERRORS', errs); await br.close();
})().catch(e => { console.error('FAIL', e); process.exit(1); });
