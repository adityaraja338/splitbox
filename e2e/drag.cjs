// E2E check (Playwright). See e2e/README.md for how to run it.
// Hold and drag in the expense list: another place, another day, a day in a long gap (the week strip).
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
  // In small steps until that day is the one, as an eye would
  const under = async (date) => { for (let i = 0; i < 60 && !(await p.$(`.empty-day[data-date="${date}"][data-target]`)); i++) { y += 5; await touch('touchMove', 120, y); await p.waitForTimeout(24); } };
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

  const gapAt = () => p.evaluate(() => ({ days: [...document.querySelectorAll('.open-gap .empty-day')].map((e) => e.dataset.date), strips: document.querySelectorAll('.week-strip').length, gaps: document.querySelectorAll('.open-gap').length }));
  /** Move slowly until a gap opens. */
  const into = async (way) => { for (let i = 0; i < 60 && !(await p.$('.open-gap')); i++) { y += way * 5; await touch('touchMove', 120, y); await p.waitForTimeout(24); } await p.waitForTimeout(260); };
  const out = async (way) => { for (let i = 0; i < 90 && await p.$('.open-gap'); i++) { y += way * 5; await touch('touchMove', 120, y); await p.waitForTimeout(20); } await p.waitForTimeout(260); };

  // Within a day
  await lift('Dinner');
  ok('holding lifts it', await p.isVisible('.drag-ghost'));
  ok('no empty days until it is dragged into a gap', (await gapAt()).gaps === 0);
  ok('it stays under the finger', Math.abs(await mid(p.locator('.drag-ghost')) - y) < 6, [await mid(p.locator('.drag-ghost')), y]);
  await to(y + h);
  await drop();
  ok('letting go places it', same((await read()).slice(0, 2), list(['Taxi', D.Taxi], ['Dinner', D.Dinner])), await read());
  const tidy = () => p.$('.drag-ghost, .open-gap, .is-dragging, [data-lifted], [data-settling], [data-sorting]');
  ok('everything is put away', !(await tidy()));
  ok('no sheet opened', !(await p.$('.modal')));
  ok('the hint has gone', !(await p.$('.collapse:not(.closing) .sort-hint')));
  await p.waitForTimeout(300);

  // Onto a day between two others
  await lift('Dinner');
  await into(1);
  let g = await gapAt();
  ok('only the gap it is in opens, with its days listed', same(g, { days: [day(2), day(3), day(4)], strips: 0, gaps: 1 }), g);
  await under(day(3));
  await p.waitForTimeout(250);
  ok('it says which day', (await p.innerText('.ghost-date.on')).length > 5);
  await shot('1');
  await out(-1);
  g = await gapAt();
  ok('dragged out of it, the gap closes', g.gaps === 0, g);
  await into(1);
  await under(day(3));
  await drop();
  const onThird = list(['Taxi', D.Taxi], ['Dinner', day(3)], ['Hotel', D.Hotel]);
  ok('it moves to that day', same((await read()).slice(0, 3), onThird), await read());
  ok('with a message and Undo', /Moved to/.test(await p.innerText('.toast')));
  await p.click('.toast-undo');
  await p.waitForTimeout(500);
  ok('Undo puts it back where it was', same((await read()).slice(0, 2), list(['Taxi', D.Taxi], ['Dinner', D.Dinner])), await read());

  // Over a year, on a week strip
  const strip = p.locator('.week-strip');
  const chosen = async () => (await strip.getAttribute('data-day')) && new Date(Number(await strip.getAttribute('data-day')) * 864e5).toISOString().slice(0, 10);
  const before = (date, n) => new Date(Date.parse(`${date}T00:00:00Z`) - n * 864e5).toISOString().slice(0, 10);
  let x = 120;
  const side = async (nx, steps = 8) => { for (let i = 1; i <= steps; i++) { await touch('touchMove', x + ((nx - x) * i) / steps, y); await p.waitForTimeout(16); } x = nx; };
  const at = async (sel) => { const b = await p.locator(sel).boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
  /** To the middle of something in the strip, sideways and up or down. */
  const onto = async (sel) => { const t = await at(sel); const from = { x, y }; for (let i = 1; i <= 10; i++) { await touch('touchMove', from.x + ((t.x - from.x) * i) / 10, from.y + ((t.y - from.y) * i) / 10); await p.waitForTimeout(16); } x = t.x; y = t.y; await p.waitForTimeout(80); };
  await lift('Hotel');
  await into(1);
  g = await gapAt();
  ok('a gap of a year opens as a week strip, and nothing else', same(g, { days: [], strips: 1, gaps: 1 }), g);
  // The other days still look like one card each: corners at its ends, a line in between
  const looks = (t) => row(t).evaluate((e) => { const c = getComputedStyle(e); return [parseFloat(c.borderTopLeftRadius) > 0, parseFloat(c.borderBottomLeftRadius) > 0, c.boxShadow !== 'none']; });
  const upper = await read().then((r) => r.filter((e) => e.endsWith(D.Taxi)).map((e) => e.split(' ')[0]));
  const shapes = [await looks(upper[0]), await looks(upper[1])];
  ok('other cards stay whole', same(shapes, [[true, false, true], [false, true, false]]), shapes);
  // Hotel was alone on its day, so the gap begins the day before Taxi's
  ok('it starts with the newest week', (await strip.locator('.ws-days span').count()) === 7 && (await strip.locator('.ws-days span').last().getAttribute('data-n')) === String(Date.parse(`${before(D.Hotel, 1)}T00:00:00Z`) / 864e5), await chosen());
  await shot('2');
  await onto('.ws-days span >> nth=2');
  const third = await chosen();
  ok('sideways picks the day', third === before(D.Hotel, 5), third);
  ok('and says which', (await strip.locator('.ws-date b').innerText()).includes(String(Number(third.slice(8)))));
  const pill = await p.locator('.drag-pill.on').boundingBox(), box = await strip.boundingBox();
  ok('the row is a small label above it', pill.y + pill.height <= box.y, [pill, box]);
  await side(18);
  await p.waitForTimeout(700);
  const older = await chosen();
  await p.waitForTimeout(1200);
  const oldest = await chosen();
  ok('held at the arrow, older weeks come', older < third && oldest < older, [third, older, oldest]);
  ok('faster the longer it is held', Date.parse(older) - Date.parse(oldest) > Date.parse(third) - Date.parse(older), [third, older, oldest]);
  await onto('.ws-months span >> nth=3');
  const jumped = await chosen();
  ok('a letter jumps to its month', jumped.endsWith('-01'), jumped);
  await shot('3');
  await onto('.ws-days span >> nth=4');
  const target = await chosen();
  ok('then the day in it', target === before(jumped, -4), [jumped, target]);
  await drop();
  ok('letting go picks that day', (await read()).includes(`Hotel ${target}`), [target, await read()]);
  ok('the strip is put away', !(await tidy()) && !(await p.$('.drag-pill')));
  await p.click('.toast-undo');
  await p.waitForTimeout(500);
  x = 120;

  // Past the gap, to the day below it
  await lift('Hotel');
  await into(1);
  await out(1);
  ok('dragged on, the strip closes', (await gapAt()).gaps === 0 && !(await p.$('.drag-pill.on')));
  await drop();
  const below = await read();
  ok('and it lands on the day below the gap, on top', same(below.slice(2, 4), list(['Hotel', D.Flight], ['Flight', D.Flight])), below);
  await p.click('.toast-undo');
  await p.waitForTimeout(500);

  // From below: the gap opens upwards, and starts at its oldest day
  await p.evaluate(() => window.scrollTo({ top: 300, behavior: 'instant' }));
  await lift('Hotel');
  const still0 = await mid(row('Flight'));
  await into(-1);
  g = await gapAt();
  ok('dragged up, it opens the gap above instead', same(g, { days: [day(2), day(3), day(4)], strips: 0, gaps: 1 }), g);
  ok('starting at its oldest day', (await p.getAttribute('.empty-day[data-target]', 'data-date')) === day(4));
  ok('and what is below stays where it was', Math.abs(await mid(row('Flight')) - still0) < 3, [still0, await mid(row('Flight'))]);
  await out(-1);
  ok('out at the top it closes', (await gapAt()).gaps === 0);
  await touch('touchCancel');
  await p.waitForTimeout(450);
  ok('all is put away again', !(await tidy()));

  // The page scrolls at its edge, all the way to the end
  await p.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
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
