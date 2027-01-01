// E2E check (Playwright). See e2e/README.md for how to run it.
// Edit history: every edit is recorded and can be undone, records can't be forged or changed, and
// Invite asks which link to send.
const { chromium } = require('playwright');
const { autoConfirm, payerChip } = require('./helpers.cjs');
const BASE = process.env.E2E_BASE || 'http://127.0.0.1:5173';
const ROOT = 'projects/demo-splitter/databases/(default)/documents';
const DB = `http://127.0.0.1:8080/v1/${ROOT}`;
const AUTH = 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=x';

(async () => {
  const br = await chromium.launch();
  const errs = [];
  const open = async () => {
    const ctx = await br.newContext({ viewport: { width: 390, height: 844 }, permissions: ['clipboard-read', 'clipboard-write'] });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errs.push(e.message));
    await autoConfirm(p);
    return p;
  };
  const ok = (label, good, got = '') => {
    console.log(good ? 'ok  ' : 'FAIL', label, good ? '' : JSON.stringify(got));
    if (!good) process.exitCode = 1;
  };
  const sees = (p, sel) => p.waitForSelector(sel, { timeout: 12000 }).then(() => true, () => false);
  const closed = (p) => p.waitForSelector('.modal', { state: 'detached' });
  const save = async (p) => { await p.click('.modal-foot >> text=Save'); await closed(p); };

  const a = await open();
  await a.goto(BASE);
  await a.fill('input[aria-label="Trip name"]', 'History trip');
  await a.press('input[aria-label="Trip name"]', 'Enter');
  await a.fill('input[aria-label="Your name"]', 'Asha');
  await a.fill('input[aria-label="Person 2"]', 'Ravi');
  await a.click('text=Start the trip');
  await a.waitForSelector(':is(.me-chip, .side-me):has-text("Asha") >> visible=true');
  const code = a.url().split('/t/')[1];
  await a.click('text=Add the first expense');
  await a.fill('.modal input[aria-label="Amount"]', '500');
  await a.fill('#exp-title', 'Hotel');
  await a.click('.modal-foot >> text=Add');
  await closed(a);
  await a.waitForTimeout(800);
  await a.click('.expense-row:has-text("Hotel")');
  ok('no history button before the first edit', !(await a.$('.history-btn')));
  await save(a); // nothing changed

  // Ravi's phone changes it
  const b = await open();
  await b.goto(`${BASE}/t/${code}`);
  await b.click('.pick:has-text("Ravi")');
  await b.click('.expense-row:has-text("Hotel")');
  ok('saving without a change records nothing', !(await b.$('.history-btn')));
  await b.fill('.modal input[aria-label="Amount"]', '5000');
  await b.click(payerChip('Ravi'));
  await save(b);

  ok('the edit reaches the other phone', await sees(a, '.expense-row:has-text("₹5,000")'));
  await a.click('.expense-row:has-text("Hotel")');
  await a.click('.history-btn');
  await sees(a, '.history-list li');
  const text = (await a.innerText('.history-list')).replace(/\s+/g, ' ');
  ok('shows who changed what, before and after', /Ravi ·/.test(text) && /Amount ₹500 ₹5,000/.test(text) && /Paid by Asha Ravi/.test(text), text);
  await a.waitForTimeout(900);
  const below = await a.evaluate(() => document.querySelector('.history-list').getBoundingClientRect().bottom - document.querySelector('.modal-foot').getBoundingClientRect().top);
  ok('it scrolls into view', below <= 1, below);
  await a.click('.history-list >> text=Restore');
  await closed(a);
  ok('restoring brings the old version back', await sees(b, '.expense-row:has-text("₹500"):has-text("Asha paid")'));
  await b.click('.expense-row:has-text("Hotel")');
  await b.click('.history-btn');
  await sees(b, '.history-list li:nth-child(2)');
  ok('the restore is in the history too', (await b.$$('.history-list li')).length === 2);
  ok('no Restore for the version already showing', (await b.$$('.history-list >> text=Restore')).length === 1, await b.innerText('.history-list'));
  await b.click('.modal button[aria-label="Close"]');
  await closed(b);

  // Offline edits are recorded once back online
  await a.context().setOffline(true);
  await a.click('.expense-row:has-text("Hotel")');
  await a.fill('.modal input[aria-label="Amount"]', '640');
  await save(a);
  await a.context().setOffline(false);
  ok('an offline edit syncs', await sees(b, '.expense-row:has-text("₹640")'));
  await b.click('.expense-row:has-text("Hotel")');
  await b.click('.history-btn');
  ok('with its history', await sees(b, '.history-list li:nth-child(3)'));
  await b.click('.modal button[aria-label="Close"]');

  // Straight to the database, with the trip code
  const { idToken, localId } = await (await fetch(AUTH, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"returnSecureToken":true}' })).json();
  const headers = { Authorization: `Bearer ${idToken}`, 'Content-Type': 'application/json' };
  const entry = (await (await fetch(`${DB}/trips/${code}/entries`)).json()).documents[0];
  const record = (await (await fetch(`${DB}/${entry.name.split('/documents/')[1]}/history`)).json()).documents[0];
  const send = async (method, path, body) => (await fetch(`${DB}/${path}`, { method, headers, body: body && JSON.stringify(body) })).status;
  const path = record.name.split('/documents/')[1];
  ok('a record can\'t be changed', (await send('PATCH', path, { fields: record.fields })) === 403);
  ok('or deleted', (await send('DELETE', path)) === 403);
  const now = (fieldPath) => ({ fieldPath, setToServerValue: 'REQUEST_TIME' });
  const commit = async (after, withEdit) => {
    const edit = { update: { name: entry.name, fields: { ...entry.fields, updatedUid: { stringValue: localId } } }, updateTransforms: [now('updatedAt')] };
    const { before } = record.fields;
    const hist = {
      update: { name: `${entry.name}/history/forged${Math.random().toString(36).slice(2)}`, fields: { before, after, by: { nullValue: null }, uid: { stringValue: localId } } },
      updateTransforms: [now('at')], currentDocument: { exists: false },
    };
    const r = await fetch(`${DB}:commit`, { method: 'POST', headers, body: JSON.stringify({ writes: withEdit ? [edit, hist] : [hist] }) });
    return r.status;
  };
  const keep = ['title', 'amount', 'paidBy', 'payers', 'date', 'split', 'category'];
  const real = { mapValue: { fields: Object.fromEntries(Object.entries(entry.fields).filter(([k]) => keep.includes(k))) } };
  const fake = { mapValue: { fields: { ...real.mapValue.fields, amount: { integerValue: '1' } } } };
  ok('a record without an edit is refused', (await commit(real, false)) === 403);
  ok('a record that misstates the edit is refused', (await commit(fake, true)) === 403);
  const good = await commit(real, true);
  ok('(an honest one is accepted, so the refusals mean something)', good === 200, good);

  // Invite: the choice, then the right link
  for (const [label, want] of [['Can edit', `/t/${code}`], ['View only', '/v/']]) {
    await a.click('.invite-btn');
    await a.click(`.invite-list .share-row:has-text("${label}")`);
    await closed(a);
    const link = await a.evaluate(() => navigator.clipboard.readText());
    ok(`Invite → ${label}`, link.includes(want) && (want !== '/v/' || !link.includes(code)), link);
  }

  console.log('ERRORS', JSON.stringify(errs));
  await br.close();
})().catch((e) => { console.error(e); process.exit(1); });
