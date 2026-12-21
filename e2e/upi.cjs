// E2E check (Playwright). See e2e/README.md for how to run it.
// UPI pay/request: Splitbox only builds upi:// links (and a shareable /pay page); money never touches it.
const { autoConfirm, payerChip } = require('./helpers.cjs');
const path = require('path');
const SHOTS = path.join(__dirname, 'screenshots') + '/';
require('fs').mkdirSync(SHOTS, { recursive: true });
const { chromium } = require('playwright');
const BASE = process.env.E2E_BASE || 'http://127.0.0.1:5173';

let failed = false;
const fail = (m) => { failed = true; console.log('FAIL', m); };

(async () => {
  const br = await chromium.launch();
  const errs = [];
  const mk = async () => {
    const ctx = await br.newContext({ viewport: { width: 400, height: 860 } });
    await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errs.push(e.message));
    await autoConfirm(p);
    // Use the clipboard path for requests (headless Chrome may or may not have navigator.share)
    await p.addInitScript(() => { try { Object.defineProperty(navigator, 'share', { value: undefined }); } catch { /* ignore */ } });
    return p;
  };

  // Alice pays ₹1,000 for two → Bob owes Alice ₹500
  const a = await mk();
  await a.goto(BASE);
  await a.fill('input[placeholder="Goa 2026"]', 'UPI test');
  await a.fill('input[aria-label="Your name"]', 'Alice');
  await a.fill('input[aria-label="Person 2"]', 'Bob');
  await a.click('text=Create trip');
  await a.waitForSelector('.pick');
  await a.click('.pick:has-text("Alice")');
  await a.click('text=Add the first expense');
  await a.fill('.modal input[aria-label="Amount"]', '1000');
  await a.fill('input[placeholder="Dinner, taxi, hotel…"]', 'Hotel');
  await a.click(payerChip('Alice'));
  await a.click('.modal-foot >> text=Add');
  await a.waitForSelector('.list-item:has-text("Hotel")');
  const tripUrl = a.url();
  const code = tripUrl.split('/t/')[1];

  // 1. Alice is owed money but has no UPI ID → prompt to add one; invalid IDs are rejected
  await a.click('.tabs >> text=Balances');
  await a.waitForSelector('.upi-hint');
  await a.click('.upi-hint');
  await a.fill('input[aria-label="UPI ID"]', 'alice');
  await a.click('.modal-foot >> text=Save');
  await a.waitForSelector('.modal .error');
  await a.fill('input[aria-label="UPI ID"]', ' Alice@OKAXIS ');
  await a.click('.modal-foot >> text=Save');
  await a.waitForSelector('.upi-hint', { state: 'detached' });
  console.log('1) UPI ID saved (bad one rejected), hint gone');

  // 2. Alice requests ₹500 from Bob: a shareable https link to the /pay page
  await a.click('button[aria-label="Request payment from Bob"]');
  await a.waitForSelector('.toast');
  const msg = await a.evaluate(() => navigator.clipboard.readText());
  const link = (msg.match(/https?:\/\/\S+/) || [])[0] || '';
  const want = `/pay?pa=alice%40okaxis&pn=Alice&am=500.00&tn=Splitbox%20%C2%B7%20UPI%20test&t=${code}`;
  if (!link.endsWith(want)) fail(`request link wrong: ${link}`);
  if (!/You owe me ₹500 for "UPI test"/.test(msg)) fail(`request text wrong: ${msg}`);
  console.log('2) request message:', msg);

  // 3. Bob sees Pay → sheet with the exact upi:// link and a QR, then records the payment
  const b = await mk();
  await b.goto(tripUrl);
  await b.waitForSelector('.pick');
  await b.click('.pick:has-text("Bob")');
  await b.click('.tabs >> text=Balances');
  await b.waitForSelector('.my-summary .pay-btn');
  await b.click('.my-summary .pay-btn');
  await b.waitForSelector('.pay-sheet .upi-open');
  const href = await b.getAttribute('.pay-sheet .upi-open', 'href');
  if (href !== 'upi://pay?pa=alice%40okaxis&pn=Alice&am=500.00&cu=INR&tn=Splitbox%20%C2%B7%20UPI%20test') fail(`upi link wrong: ${href}`);
  await b.waitForSelector('.pay-sheet .upi-qr img');
  await b.screenshot({ path: SHOTS + 'upi-pay-sheet.png' });
  console.log('3) pay sheet upi link:', href);
  await b.click('.pay-sheet .paid-btn');
  await b.waitForSelector('.my-summary .all-good');
  await a.waitForSelector('.my-summary .all-good', { timeout: 15000 });
  console.log('   after "I\'ve paid": both phones settled');

  // 4. The request link opens the /pay page, which hands off to a UPI app
  await b.goto(link);
  await b.waitForSelector('.pay-card');
  const pageHref = await b.getAttribute('.pay-card .upi-open', 'href');
  if (!pageHref.startsWith('upi://pay?pa=alice%40okaxis&pn=Alice&am=500.00&cu=INR')) fail(`pay page link wrong: ${pageHref}`);
  if (!(await b.$('text=Pay Alice'))) fail('pay page title missing');
  await b.waitForSelector('.pay-card .upi-qr img');
  await b.screenshot({ path: SHOTS + 'upi-pay-page.png' });
  await b.click('text=Open the trip');
  await b.waitForSelector('.tabs');
  if (!b.url().endsWith(`/t/${code}`)) fail('pay page did not go back to the trip');
  console.log('4) /pay page OK and links back to the trip');

  // 5. Broken / tampered links are refused
  await b.goto(`${BASE}/pay?pa=<script>&am=10`);
  await b.waitForSelector('text=This payment link is broken');
  console.log('5) broken link rejected');

  // 6. UPI only shows for rupee trips
  const c = await mk();
  await c.goto(BASE);
  await c.fill('input[placeholder="Goa 2026"]', 'Dollar trip');
  await c.selectOption('select', { label: 'USD $' });
  await c.fill('input[aria-label="Your name"]', 'Cara');
  await c.fill('input[aria-label="Person 2"]', 'Dan');
  await c.click('text=Create trip');
  await c.waitForSelector('.pick');
  await c.click('.pick:has-text("Cara")');
  await c.click('.tabs >> text=People');
  await c.waitForSelector('.cost-row');
  if (await c.$('.upi-card')) fail('UPI card shown on a USD trip');
  console.log('6) no UPI on non-rupee trips');

  console.log('ERRORS', errs);
  await br.close();
  if (failed) process.exit(1);
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
