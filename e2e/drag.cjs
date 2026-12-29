// E2E check (Playwright). See e2e/README.md for how to run it.
// Hold and drag in the expense list: another place, another day, a day in a long gap (the wheel).
// Fingers are real touch events (CDP), so holding, scrolling and tapping are told apart as on a phone.
const { chromium } = require('playwright');
const BASE = process.env.E2E_BASE || 'http://127.0.0.1:5173';

const day = (back) => new Date(Date.now() - back * 864e5).toLocaleDateString('en-CA');
// Newest first: two on one day, a gap of 3 days, one, a gap of over a year, three more
const DATES = { Dinner: day(1), Taxi: day(1), Hotel: day(5), Flight: day(400), Visa: day(400), Bags: day(401) };
const csv = `Date,Description,Category,Cost,Currency,Asha,Ravi\n${Object.entries(DATES).reverse()
  .map(([t, d]) => `${d},${t},General,100.00,INR,50.00,-50.00`).join('\n')}\n`;

(async () => {
  const br = await chromium.launch();
  const errs = [];
  const ok = (label, good, got = '') => {
    console.log(good ? 'ok  ' : 'FAIL', label, good ? '' : JSON.stringify(got));
    if (!good) process.exitCode = 1;
  };
  const open = async (opts) => {
    const p = await (await br.newContext({ viewport: { width: 390, height: 844 }, ...opts })).newPage();
    p.setDefaultTimeout(10000);
    p.on('pageerror', (e) => errs.push(e.message));
    return p;
  };
  const phone = { isMobile: true, hasTouch: true };
  const p = await open({ ...phone, ...(process.env.SHOT && { deviceScaleFactor: 2 }) });
  const shot = async (name) => process.env.SHOT && p.screenshot({ path: `${process.env.SHOT}-${name}.png` });
  await p.goto(BASE);
  await p.click('.import-link');
  await p.setInputFiles('.import-sheet input[type=file]', { name: 'Goa.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
  await p.click('.modal-foot .primary');
  await p.waitForURL(/\/t\//);
  await p.click('.pick:has-text("Asha")');
  await p.waitForSelector('.modal', { state: 'detached' });
  await p.waitForTimeout(400);

  /** The list as { title: date } text, top to bottom */
  const read = (q = p) => q.$$eval('.days > section', (days) => days.flatMap((s) => [...s.querySelectorAll('[data-u="row"]')].map((r) => `${r.querySelector('.title-line').innerText} ${s.querySelector('.date-head').dataset.date}`)));
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const list = (...rows) => rows.map(([t, d]) => `${t} ${d}`);
  const D = DATES;

  const cdp = await p.context().newCDPSession(p);
  const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' || type === 'touchCancel' ? [] : [{ x, y }] });
  const row = (t) => p.locator(`.days [data-u="row"]:has-text("${t}")`);
  const mid = async (loc) => { const b = await loc.boundingBox(); return b && b.y + b.height / 2; };
  let y;
  const lift = async (t) => { await row(t).scrollIntoViewIfNeeded(); await p.waitForTimeout(120); y = await mid(row(t)); await touch('touchStart', 120, y); await p.waitForTimeout(420); };
  const to = async (ny, steps = 12) => { for (let i = 1; i <= steps; i++) { await touch('touchMove', 120, y + ((ny - y) * i) / steps); await p.waitForTimeout(16); } y = ny; };
  // What's passed on the way moves out of the way, so look again a few times, as an eye would
  const under = async (sel) => { for (let i = 0; i < 5; i++) { const b = await p.locator(sel).boundingBox(); await to(b.y + b.height + 8 + h / 2, 8); await p.waitForTimeout(220); } };
  const drop = async () => { await touch('touchEnd'); await p.waitForTimeout(450); };

  const start = list(['Dinner', D.Dinner], ['Taxi', D.Taxi], ['Hotel', D.Hotel], ['Flight', D.Flight], ['Visa', D.Visa], ['Bags', D.Bags]);
  ok('starts in order', same(await read(), start), await read());
  ok('says that it can be done', await p.isVisible('.sort-hint'));
  await shot('0');

  const h = (await row('Taxi').boundingBox()).height;

  // Tapping and scrolling are what they were
  await p.tap('.days [data-u="row"] >> nth=0');
  ok('a tap still opens the expense', await p.waitForSelector('.modal >> text=Edit expense').then(() => true, () => false));
  await p.click('.modal-foot >> text=Cancel');
  await p.waitForSelector('.modal', { state: 'detached' });
  await p.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  y = 500;
  await touch('touchStart', 120, y);
  await to(300, 10);
  await p.waitForTimeout(500);
  const swiped = await p.evaluate(() => scrollY);
  ok('a swipe still scrolls', swiped > 100 && !(await p.$('.drag-ghost')), swiped);
  await touch('touchEnd');
  await p.waitForTimeout(400);

  // Within a day
  await lift('Dinner');
  ok('holding lifts it', await p.isVisible('.drag-ghost') && await p.isVisible('.date-wheel'));
  ok('it stays under the finger', Math.abs(await mid(p.locator('.drag-ghost')) - y) < 6, [await mid(p.locator('.drag-ghost')), y]);
  await to(y + h);
  await drop();
  ok('letting go places it', same((await read()).slice(0, 2), list(['Taxi', D.Taxi], ['Dinner', D.Dinner])), await read());
  ok('everything is put away', !(await p.$('.drag-ghost, .drag-leaving, .date-wheel, .empty-day, .is-dragging, [data-lifted], [data-settling], [data-sorting]')));
  ok('no sheet opened', !(await p.$('.modal')));
  ok('the hint has gone', !(await p.$('.collapse:not(.closing) .sort-hint')));
  await p.waitForTimeout(300);

  // Onto a day between two others
  await lift('Dinner');
  const empty = await p.$$eval('.empty-day', (x) => x.map((e) => e.dataset.date));
  ok('all days of a short gap are listed', same(empty, [day(0), day(2), day(3), day(4)]), empty);
  await under(`.empty-day[data-date="${day(3)}"]`);
  ok('it says which day', (await p.innerText('.ghost-date.on')).length > 5);
  await shot('1');
  await drop();
  const onThird = list(['Taxi', D.Taxi], ['Dinner', day(3)], ['Hotel', D.Hotel]);
  ok('it moves to that day', same((await read()).slice(0, 3), onThird), await read());
  ok('with a message and Undo', /Moved to/.test(await p.innerText('.toast')));
  await p.click('.toast-undo');
  await p.waitForTimeout(500);
  ok('Undo puts it back where it was', same((await read()).slice(0, 2), list(['Taxi', D.Taxi], ['Dinner', D.Dinner])), await read());

  // A year on a wheel
  const front = () => p.evaluate(() => [...document.querySelectorAll('.date-wheel[data-active] .wheel-day')].sort((a, b) => b.style.opacity - a.style.opacity)[0]?.dataset.k);
  const wheel = p.locator('.date-wheel >> nth=0');
  await lift('Hotel');
  const size = await p.evaluate(() => document.documentElement.scrollHeight);
  ok('a gap of a year takes no more room than a wheel', (await wheel.boundingBox()).height < 150 && size < 2600, size);
  const centre = async () => mid(wheel);
  await to(await centre() - 20, 20);
  await p.waitForTimeout(250);
  await to(await centre());
  await p.waitForTimeout(400);
  const first = Number(await front());
  ok('in the middle it rests', first < 12 && Number(await front()) === first, first);
  await shot('2');
  await to(await centre() + 45, 6);
  await p.waitForTimeout(1200);
  await shot('3');
  const later = Number(await front());
  ok('held below, it turns to older days', later > first + 2, [first, later]);
  await p.waitForTimeout(1500);
  ok('faster the longer it is held', Number(await front()) - later > later - first, [first, later, await front()]);
  await to(await centre() - 45, 6);
  const high = Number(await front());
  await p.waitForTimeout(900);
  ok('held above, it turns back', Number(await front()) < high, [high, await front()]);
  await to(await centre(), 6);
  await p.waitForTimeout(500);
  const k = Number(await front());
  const said = await p.innerText('.ghost-date.on');
  ok('the badge shows the same day as the wheel', (await wheel.locator(`.wheel-day[data-k="${k}"]`).innerText()) === said, said);
  await drop();
  const target = new Date(Date.parse(`${D.Hotel}T00:00:00Z`) - (k + 1) * 864e5).toISOString().slice(0, 10);
  // Hotel was alone on its day, so the wheel began the day before it
  ok('letting go picks that day', (await read()).includes(`Hotel ${target}`), [target, await read()]);
  await p.click('.toast-undo');
  await p.waitForTimeout(500);

  // The page scrolls at its edge, all the way to the end
  await lift('Taxi');
  const from = await p.evaluate(() => scrollY);
  await to(800);
  await p.waitForTimeout(1500);
  ok('the page scrolls at the edge', await p.evaluate(() => scrollY) > from + 20);
  await touch('touchCancel');
  await p.waitForTimeout(450);
  const still = await read();
  ok('a cancelled drag changes nothing', still[0] === `Taxi ${D.Taxi}`, still);

  // Another phone, a visitor, a mouse
  const q = await open({ ...phone });
  await q.goto(p.url());
  await q.click('.pick:has-text("Ravi")');
  await q.waitForTimeout(600);
  ok('another phone has the same order', same(await read(q), await read()), await read(q));
  await q.click('.modal button', { timeout: 300 }).catch(() => {});
  await q.locator('.days [data-u="row"]:has-text("Dinner")').click();
  ok('a new date is in the edit history', await q.waitForSelector('text=/history/i').then(() => true, () => false));

  const m = await open({ viewport: { width: 1280, height: 800 } });
  await m.goto(p.url());
  await m.click('.pick:has-text("Ravi")');
  await m.waitForSelector('.modal', { state: 'detached' });
  await m.waitForTimeout(400);
  const mrow = (t) => m.locator(`.days [data-u="row"]:has-text("${t}")`);
  const b = await mrow('Visa').boundingBox();
  await m.mouse.move(b.x + 200, b.y + 30);
  await m.mouse.down();
  await m.mouse.move(b.x + 200, b.y + 20);
  await m.waitForSelector('.drag-ghost');
  await m.mouse.move(b.x + 200, b.y + 30 - b.height, { steps: 10 });
  await m.waitForTimeout(100);
  if (process.env.SHOT) await m.screenshot({ path: `${process.env.SHOT}-wide.png` });
  await m.mouse.up();
  await m.waitForTimeout(600);
  const byMouse = await read(m);
  ok('a mouse can drag too', byMouse.indexOf(`Visa ${D.Visa}`) < byMouse.indexOf(`Flight ${D.Flight}`), byMouse);
  ok('and does not open it', !(await m.$('.modal')));
  await m.mouse.move(b.x + 200, b.y + 30);
  await m.mouse.down();
  await m.mouse.move(b.x + 200, b.y - 200, { steps: 8 });
  await m.keyboard.press('Escape');
  await m.mouse.up();
  await m.waitForTimeout(500);
  ok('Escape cancels', same(await read(m), byMouse) && !(await m.$('.drag-ghost')), await read(m));
  await p.waitForTimeout(300);
  ok('phones follow', same(await read(), byMouse), await read());
  await p.reload();
  await p.waitForSelector('.days [data-u="row"]');
  await p.waitForTimeout(400);
  ok('it is saved', same(await read(), byMouse), await read());

  ok('no page errors', !errs.length, errs);
  await br.close();
})().catch((e) => { console.error('FAIL', e.message); process.exit(1); });
