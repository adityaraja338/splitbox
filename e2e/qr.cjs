// E2E check (Playwright). See e2e/README.md for how to run it.
// Invite by QR code. A real decoder reads it off a screenshot, as a camera would.
const { chromium } = require('playwright');
const { default: jsQR } = require('jsqr');
const BASE = process.env.E2E_BASE || 'http://127.0.0.1:5173';

(async () => {
  const br = await chromium.launch();
  const errs = [];
  const ok = (label, good, got = '') => {
    console.log(good ? 'ok  ' : 'FAIL', label, good ? '' : JSON.stringify(got));
    if (!good) process.exitCode = 1;
  };
  const reader = await br.newPage(); // turns a screenshot into pixels
  const scan = async (p) => {
    await p.waitForTimeout(500);
    const png = (await p.screenshot({ scale: 'css' })).toString('base64');
    const { data, w, h } = await reader.evaluate(async (b64) => {
      const img = new Image();
      img.src = `data:image/png;base64,${b64}`;
      await img.decode();
      const c = new OffscreenCanvas(img.width, img.height).getContext('2d');
      c.drawImage(img, 0, 0);
      const px = c.getImageData(0, 0, img.width, img.height).data;
      let s = '';
      for (let i = 0; i < px.length; i += 8192) s += String.fromCharCode(...px.subarray(i, i + 8192));
      return { data: btoa(s), w: img.width, h: img.height };
    }, png);
    return jsQR(new Uint8ClampedArray(Buffer.from(data, 'base64')), w, h)?.data;
  };
  const phone = async (opts) => {
    const p = await (await br.newContext({ viewport: { width: 390, height: 844 }, ...opts })).newPage();
    p.setDefaultTimeout(10000);
    p.on('pageerror', (e) => errs.push(e.message));
    return p;
  };
  const shot = async (p, name) => process.env.SHOT && p.screenshot({ path: `${process.env.SHOT}-${name}.png` });
  const openQr = async (p) => { await p.click('.invite-btn'); await p.click('.share-row:has-text("QR code")'); };
  const join = async (p, url, who) => { await p.goto(url); await p.click(`.pick:has-text("${who}")`); await p.waitForSelector('.modal', { state: 'detached' }); };

  const a = await phone({ deviceScaleFactor: 2 });
  await a.goto(BASE);
  await a.fill('input[aria-label="Trip name"]', 'Goa 2026');
  await a.press('input[aria-label="Trip name"]', 'Enter');
  await a.fill('input[aria-label="Your name"]', 'Asha');
  await a.fill('input[aria-label="Person 2"]', 'Ravi');
  await a.click('text=Start the trip');
  await a.waitForSelector(':is(.me-chip, .side-me):has-text("Asha") >> visible=true');
  await a.waitForSelector('.modal', { state: 'detached' });
  const url = a.url();

  await a.click('.invite-btn');
  await a.waitForTimeout(400);
  await shot(a, '1');
  // Heights of the QR panel on every frame
  const heights = async (tap) => {
    await a.evaluate(() => {
      window.__h = []; window.__done = false;
      const end = performance.now() + 600;
      const f = () => { window.__h.push(Math.round(document.querySelector('.qr-panel')?.closest('.collapse').getBoundingClientRect().height ?? 0)); if (performance.now() < end) requestAnimationFrame(f); else window.__done = true; };
      requestAnimationFrame(f);
    });
    await a.click(tap);
    await a.waitForFunction(() => window.__done);
    const h = await a.evaluate(() => window.__h);
    const max = Math.max(...h);
    return { last: h.at(-1), between: new Set(h.filter((x) => x > 4 && x < max - 4)).size };
  };
  const opened = await heights('.share-row:has-text("QR code")');
  ok('opens gradually', opened.last > 200 && opened.between >= 2, opened);
  const read = await scan(a);
  ok('a scanner reads the trip link', read === url, read);
  ok('with the code to type', (await a.innerText('.qr-text')).includes(url.split('/t/')[1]));
  await shot(a, '2');
  await a.click('.qr-panel >> text=View only');
  const view = await scan(a);
  ok('view only is another link, without the trip code', /\/v\/[2-9A-Z]{16}$/.test(view) && !view.includes(url.split('/t/')[1]), view);
  ok('the trip code is off the screen', !(await a.innerText('.modal')).includes(url.split('/t/')[1]));
  await shot(a, '3');
  await a.click('.qr-panel >> text=Can edit');
  ok('and back', await scan(a) === url);
  const closed = await heights('.qr-back');
  ok('closes gradually, back to the choices', closed.last === 0 && closed.between >= 2 && await a.isVisible('.invite-list'), closed);

  const b = await phone({ viewport: { width: 320, height: 568 }, colorScheme: 'dark' });
  await join(b, url, 'Ravi');
  await openQr(b);
  ok('scans at 320px in dark mode', await scan(b) === url);
  ok('fits', await b.evaluate(() => { const m = document.querySelector('.modal-body'); return m.scrollWidth <= m.clientWidth; }));
  await shot(b, '4');
  await b.click('.qr-panel >> text=View only');
  ok('everyone gets the same view-only link', await scan(b) === view);

  const c = await phone({});
  await c.goto(view);
  await c.waitForSelector('.view-badge:visible');
  ok('it opens a read-only copy', !(await c.$('.invite-btn')));

  ok('no page errors', !errs.length, errs);
  await br.close();
})().catch((e) => { console.error('FAIL', e.message); process.exit(1); });
