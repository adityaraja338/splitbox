// E2E check (Playwright). See e2e/README.md for how to run it.
// A trip nobody added to for months: dragging above its newest day and below its oldest.
const { chromium } = require('playwright');
const BASE = process.env.E2E_BASE || 'http://127.0.0.1:5173';

const iso = (n) => new Date(n * 864e5).toISOString().slice(0, 10);
const today = Date.parse(`${new Date().toLocaleDateString('en-CA')}T00:00:00Z`) / 864e5;
const NEW = today - 240, OLD = today - 242;
const csv = `Date,Description,Category,Cost,Currency,Asha,Ravi\n${[[OLD, 'Hotel'], [NEW, 'Lunch'], [NEW, 'Taxi']]
  .map(([n, t]) => `${iso(n)},${t},General,100.00,INR,50.00,-50.00`).join('\n')}\n`;

(async () => {
  const br = await chromium.launch();
  const errs = [];
  const run = async (name, way) => {
    const ok = (label, good, got = '') => {
      console.log(good ? 'ok  ' : 'FAIL', `${name}: ${label}`, good ? '' : JSON.stringify(got));
      if (!good) process.exitCode = 1;
    };
    const p = await (await br.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, ...(process.env.SHOT && { deviceScaleFactor: 2 }) })).newPage();
    p.setDefaultTimeout(10000);
    p.on('pageerror', (e) => errs.push(e.message));
    await p.goto(BASE);
    await p.click('.import-link');
    await p.setInputFiles('.import-sheet input[type=file]', { name: 'Old.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
    await p.click('.modal-foot .primary');
    await p.waitForURL(/\/t\//);
    await p.click('.pick:has-text("Asha")');
    await p.waitForSelector('.modal', { state: 'detached' });
    await p.waitForTimeout(500);

    const cdp = await p.context().newCDPSession(p);
    let x = 190, y;
    const touch = (type) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
    const to = async (nx, ny) => { const a = { x, y }; for (let i = 1; i <= 10; i++) { x = a.x + ((nx - a.x) * i) / 10; y = a.y + ((ny - a.y) * i) / 10; await touch('touchMove'); await p.waitForTimeout(16); } await p.waitForTimeout(150); };
    // Aims again if the page scrolled meanwhile, to show all of the strip
    const onto = async (sel) => {
      for (let i = 0; i < 6; i++) {
        const b = await p.locator(sel).boundingBox();
        if (i && Math.abs(b.y + b.height / 2 - y) < 6) return;
        await to(b.x + b.width / 2, b.y + b.height / 2);
      }
    };
    const strip = p.locator('.week-strip');
    const day = async () => Number(await strip.getAttribute('data-day'));
    const row = p.locator('.days [data-u="row"]:has-text("Lunch")');
    await row.scrollIntoViewIfNeeded();
    await p.waitForTimeout(150);
    const b = await row.boundingBox();
    y = b.y + b.height / 2;
    await touch('touchStart');
    await p.waitForTimeout(450);
    for (let i = 0; i < 140 && !(await strip.count()); i++) { y = Math.max(40, Math.min(836, y + way * 5)); await touch('touchMove'); await p.waitForTimeout(24); }
    await p.waitForTimeout(300);
    const first = await day();
    ok('the week next to the list opens', way < 0 ? first > NEW && first <= NEW + 7 : first < OLD && first >= OLD - 7, iso(first));
    await onto(`.ws-months span >> nth=${way < 0 ? 5 : 4}`);
    const month = await day();
    ok('a letter jumps to its month', Math.abs(month - first) > 60 && iso(month).endsWith('-01'), [iso(first), iso(month)]);
    await onto('.ws-days span >> nth=3');
    const picked = await day();
    ok('then the day in it', picked === Number(await p.getAttribute('.ws-days span >> nth=3', 'data-n')) && Math.abs(picked - month) <= 6, [iso(month), iso(picked)]);
    // To another place and past the strip, in the way of nothing
    const box = await strip.boundingBox();
    await to(190, way < 0 ? box.y - 40 : box.y + box.height + 40);
    await p.waitForTimeout(400);
    const past = await day();
    const stays = await strip.count();
    await to(300, y);
    await p.waitForTimeout(500);
    ok('past the strip nothing changes any more', stays === 1 && await day() === past, [iso(past), iso(await day())]);
    if (process.env.SHOT) await p.screenshot({ path: `${process.env.SHOT}-${name}.png` });
    if (way < 0) {
      await onto('.ws-months span >> nth=-1');
      await onto('.ws-days span >> nth=6');
      await to(380, y);
      await p.waitForTimeout(2500);
      ok('it ends at today', await day() === today, iso(await day()));
    }
    const end = await day();
    await touch('touchEnd');
    await p.waitForTimeout(600);
    const dates = await p.$$eval('.days > section', (s) => s.map((e) => `${e.querySelector('.date-head').dataset.date} ${e.querySelectorAll('[data-u="row"]').length}`));
    const want = [`${iso(NEW)} 1`, `${iso(OLD)} 1`];
    ok('letting go puts it there', JSON.stringify(dates) === JSON.stringify(way < 0 ? [`${iso(end)} 1`, ...want] : [...want, `${iso(end)} 1`]), dates);
  };
  await Promise.all([run('above', -1), run('below', 1)]);
  console.log(errs.length ? 'FAIL' : 'ok  ', 'no page errors', errs.length ? errs : '');
  if (errs.length) process.exitCode = 1;
  await br.close();
})().catch((e) => { console.error('FAIL', e.message); process.exit(1); });
