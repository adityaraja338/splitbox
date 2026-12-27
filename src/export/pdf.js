import { percentOf } from '../category.js';
import { formatMoney, isSettled } from '../logic.js';

// Pages are drawn on a canvas and put in the PDF as pictures. PDF libraries need a font file for
// every script; this way the phone's own fonts draw ₹, Hindi names and emoji correctly, with no
// library. The price: text in the PDF can't be selected (the Excel file has the data).
const W = 595, H = 842, M = 40; // A4 in points
const SCALE = 2.5; // 180 dpi: sharp in print, about 200 KB a page
const FONT = '"Splitbox Zero", "Plus Jakarta Sans Variable", system-ui, sans-serif';
const C = { text: '#0c1322', soft: '#475467', muted: '#7b8494', line: '#e5e7eb', brand: '#0e7c6b', pos: '#067647', neg: '#c4320a', band: '#f3f7f6' };

const day = (iso, opts = { day: 'numeric', month: 'short', year: 'numeric' }) =>
  (iso ? new Date(`${iso}T00:00:00`).toLocaleDateString(undefined, opts) : '');

/** Lay the report out as pages, each a list of drawing steps. Drawn later, one at a time. */
function layout(ctx, r) {
  const pages = [[]];
  let y = M;
  const put = (fn) => pages[pages.length - 1].push(fn);
  const font = (size, weight) => `${weight} ${size}px ${FONT}`;
  const fit = (s, max) => {
    if (ctx.measureText(s).width <= max) return s;
    const chars = Array.from(s); // whole emoji, not halves
    let lo = 0, hi = chars.length;
    while (lo < hi) {
      const mid = Math.ceil((lo + hi) / 2);
      if (ctx.measureText(`${chars.slice(0, mid).join('')}…`).width <= max) lo = mid; else hi = mid - 1;
    }
    return `${chars.slice(0, lo).join('').trimEnd()}…`;
  };
  const text = (s, x, ty, { size = 9.5, weight = 500, color = C.text, align = 'left', max = W } = {}) => {
    ctx.font = font(size, weight);
    const shown = fit(String(s), max);
    put((c) => { c.font = font(size, weight); c.fillStyle = color; c.textAlign = align; c.fillText(shown, x, ty); });
  };
  const rect = (x, ry, w, h, color) => put((c) => { c.fillStyle = color; c.fillRect(x, ry, w, h); });
  const newPage = () => { pages.push([]); y = M; };
  const need = (h) => { if (y + h > H - M - 14) { newPage(); return true; } return false; };
  const money = (n) => formatMoney(n, r.currency);

  /** cols: { label, w, right?, get: row → string | { s, color, weight } } */
  const table = (title, cols, rows) => {
    const header = () => {
      rect(M, y, W - 2 * M, 20, C.band);
      let x = M;
      for (const c of cols) {
        text(c.label, c.right ? x + c.w - 6 : x + 6, y + 13.5, { size: 8, weight: 700, color: C.soft, align: c.right ? 'right' : 'left', max: c.w - 10 });
        x += c.w;
      }
      y += 20;
    };
    need(80); // keep a heading together with its first rows
    text(title, M, y + 12, { size: 12.5, weight: 750 });
    y += 22;
    header();
    for (const row of rows) {
      if (need(21)) header();
      let x = M;
      for (const c of cols) {
        const v = c.get(row);
        const { s, ...style } = typeof v === 'object' ? v : { s: v };
        text(s, c.right ? x + c.w - 6 : x + 6, y + 14, { align: c.right ? 'right' : 'left', max: c.w - 10, ...style });
        x += c.w;
      }
      y += 21;
      rect(M, y - 0.5, W - 2 * M, 0.5, C.line);
    }
    y += 22;
  };

  // Heading
  text('Splitbox', W - M, y + 11, { size: 11, weight: 800, color: C.brand, align: 'right' });
  text(r.name, M, y + 18, { size: 21, weight: 800, max: W - 2 * M - 80 });
  y += 34;
  const span = r.from ? (r.from === r.to ? day(r.from) : `${day(r.from)} to ${day(r.to)}`) : '';
  const n = r.expenses.length;
  text([span, `${r.people.length} ${r.people.length === 1 ? 'person' : 'people'}`, `${n} ${n === 1 ? 'expense' : 'expenses'}`].filter(Boolean).join('  ·  '), M, y, { color: C.soft, size: 10 });
  y += 14;
  const b = r.budget;
  const band = b ? 68 : 54;
  rect(M, y, W - 2 * M, band, C.brand);
  text('Total spent', M + 16, y + 20, { size: 9, weight: 600, color: 'rgba(255,255,255,0.8)' });
  text(money(r.total), M + 16, y + 42, { size: 19, weight: 800, color: '#fff' });
  if (b) { // as on the balance card in the app
    const right = W - M - 16, full = W - 2 * M - 32;
    text(`${b.over ? 'Over' : 'Left of'} ${money(b.budget)}`, right, y + 20, { size: 9, weight: 600, color: 'rgba(255,255,255,0.8)', align: 'right' });
    text(money(b.left), right, y + 42, { size: 19, weight: 800, color: b.over ? '#ffc9c0' : '#fff', align: 'right' });
    rect(M + 16, y + 53, full, 4, 'rgba(255,255,255,0.22)');
    rect(M + 16, y + 53, full * (b.percent / 100), 4, b.over ? '#ffb4a8' : '#5eead4');
  }
  y += band + 26;

  const signed = (v, weight = 500) => (isSettled(v)
    ? { s: weight > 500 ? 'settled' : '–', color: C.muted }
    : { s: `${v > 0 ? '+' : '−'}${money(Math.abs(v))}`, color: weight > 500 ? (v > 0 ? C.pos : C.neg) : C.text, weight });
  const balanceTable = (title, label, rows) => table(title, [
    { label, w: 155, get: (p) => ({ s: p.name, weight: 650 }) },
    { label: 'Paid', w: 90, right: true, get: (p) => money(p.paid) },
    { label: 'Share', w: 90, right: true, get: (p) => money(p.share) },
    { label: 'Settle-up payments', w: 90, right: true, get: (p) => signed(p.payments) },
    { label: 'Balance', w: 90, right: true, get: (p) => signed(p.balance, 700) },
  ], rows);
  balanceTable('Per person', 'Person', r.people);
  if (r.shared.length) balanceTable('Shared balances', 'Together', r.shared);

  const byCategoryTable = () => table('Spending by category', [
    { label: 'Category', w: 215, get: (c) => ({ s: c.label, weight: 650 }) },
    { label: 'Expenses', w: 90, right: true, get: (c) => String(c.count) },
    { label: 'Of total', w: 100, right: true, get: (c) => percentOf(c.amount, r.total) },
    { label: 'Amount', w: 110, right: true, get: (c) => ({ s: money(c.amount), weight: 700 }) },
  ], r.categories);

  if (r.settlements.length) {
    table('To settle up', [
      { label: 'Who pays', w: 205, get: (s) => ({ s: s.from, weight: 650 }) },
      { label: 'To', w: 205, get: (s) => ({ s: s.to, weight: 650 }) },
      { label: 'Amount', w: 105, right: true, get: (s) => ({ s: money(s.amount), weight: 700 }) },
    ], r.settlements);
  } else {
    need(40);
    text('Everyone is settled up', M, y + 6, { size: 12.5, weight: 750, color: C.pos });
    y += 32;
  }
  if (n) {
    byCategoryTable();
    table('Expenses', [
      { label: 'Date', w: 72, get: (e) => ({ s: day(e.date), color: C.soft }) },
      { label: 'Expense', w: 173, get: (e) => ({ s: e.title, weight: 650 }) },
      { label: 'Paid by', w: 85, get: (e) => e.paidBy },
      { label: 'For', w: 100, get: (e) => ({ s: e.forWhom, color: C.soft }) },
      { label: 'Amount', w: 85, right: true, get: (e) => ({ s: money(e.amount), weight: 700 }) },
    ], r.expenses);
  }
  if (r.payments.length) {
    table('Settle-up payments', [
      { label: 'Date', w: 72, get: (p) => ({ s: day(p.date), color: C.soft }) },
      { label: 'From', w: 118, get: (p) => p.from },
      { label: 'To', w: 118, get: (p) => p.to },
      { label: 'Note', w: 122, get: (p) => ({ s: p.note, color: C.soft }) },
      { label: 'Amount', w: 85, right: true, get: (p) => ({ s: money(p.amount), weight: 700 }) },
    ], r.payments);
  }
  const made = `Made with Splitbox on ${new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}`;
  pages.forEach((p, i) => p.push((c) => {
    c.font = font(8, 500); c.fillStyle = C.muted;
    c.textAlign = 'left'; c.fillText(made, M, H - 26);
    c.textAlign = 'right'; c.fillText(`${i + 1} / ${pages.length}`, W - M, H - 26);
  }));
  return pages;
}

/** Wrap JPEG pages in a PDF file. `images`: [{ bytes, w, h }]. */
export function pdfBytes(images, title) {
  const enc = new TextEncoder();
  const chunks = [];
  const offsets = [];
  let size = 0;
  const add = (x) => { const b = typeof x === 'string' ? enc.encode(x) : x; chunks.push(b); size += b.length; };
  const obj = (id, ...body) => { offsets[id] = size; add(`${id} 0 obj\n`); body.forEach(add); add('\nendobj\n'); };
  // UTF-16 hex, so any script is safe in the title
  const hex = `FEFF${Array.from({ length: title.length }, (_, i) => title.charCodeAt(i).toString(16).padStart(4, '0')).join('')}`;

  add('%PDF-1.4\n%\u00e2\u00e3\n');
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  obj(2, `<< /Type /Pages /Count ${images.length} /Kids [${images.map((_, i) => `${4 + i * 3} 0 R`).join(' ')}] >>`);
  obj(3, `<< /Title <${hex}> /Producer (Splitbox) >>`);
  images.forEach(({ bytes, w, h }, i) => {
    const id = 4 + i * 3;
    const draw = `q ${W} 0 0 ${H} 0 0 cm /P Do Q`;
    obj(id, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /XObject << /P ${id + 2} 0 R >> >> /Contents ${id + 1} 0 R >>`);
    obj(id + 1, `<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`);
    obj(id + 2, `<< /Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${bytes.length} >>\nstream\n`, bytes, '\nendstream');
  });
  const xref = size;
  const count = offsets.length;
  add(`xref\n0 ${count}\n0000000000 65535 f \n${offsets.slice(1).map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`);
  add(`trailer\n<< /Size ${count} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(chunks, { type: 'application/pdf' });
}

export async function makePdf(report) {
  // Canvas doesn't wait for web fonts by itself; ₹ lives in a separate file
  await Promise.all([500, 700].map((w) => document.fonts.load(`${w} 10px ${FONT}`, 'Aa0₹').catch(() => {})));
  const canvas = document.createElement('canvas'); // one, reused: phones limit canvas memory
  canvas.width = Math.round(W * SCALE);
  canvas.height = Math.round(H * SCALE);
  const ctx = canvas.getContext('2d', { alpha: false });
  const images = [];
  for (const steps of layout(ctx, report)) {
    ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0);
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, W, H);
    steps.forEach((draw) => draw(ctx));
    const blob = await new Promise((ok) => canvas.toBlob(ok, 'image/jpeg', 0.92));
    if (!blob) throw new Error('not enough memory');
    images.push({ bytes: new Uint8Array(await blob.arrayBuffer()), w: canvas.width, h: canvas.height });
  }
  canvas.width = 0; // free it right away (iOS)
  return pdfBytes(images, report.name);
}
