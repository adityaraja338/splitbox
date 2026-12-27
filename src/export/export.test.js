import { describe, it, expect } from 'vitest';
import { unzipSync, strFromU8 } from 'fflate';
import { buildReport, fileName } from './report.js';
import { xlsxBytes } from './xlsx.js';
import { pdfBytes } from './pdf.js';

const people = [{ id: 'a', name: 'Asha' }, { id: 'r', name: 'Ravi & <Co>' }];
const byId = { ...Object.fromEntries(people.map((p) => [p.id, p])), g: { id: 'g', name: 'Gone' } };
const entries = [
  { type: 'payment', from: 'r', to: 'a', amount: 10000, date: '2026-12-03', note: '' },
  { type: 'expense', title: '=1+1', amount: 90000, paidBy: 'a', date: '2026-12-02', split: { mode: 'equal', parts: { a: 1, r: 1 } } },
  { type: 'expense', title: 'Taxi', amount: 30000, paidBy: 'g', date: '2026-12-01', split: { mode: 'equal', parts: { a: 1, r: 1, g: 1 } } },
];
const report = buildReport({ name: 'Goa', currency: '₹', people, byId, entries, settlements: [{ from: 'r', to: 'a', amount: 25000 }] });

describe('trip export', () => {
  it('adds up: paid − share + payments = balance, and balances cancel out', () => {
    for (const p of report.people) expect(p.paid - p.share + p.payments).toBe(p.balance);
    expect(report.people.reduce((a, p) => a + p.balance, 0)).toBe(0);
    expect(report.people.reduce((a, p) => a + p.share, 0)).toBe(report.total);
    expect(report.total).toBe(120000);
  });
  it('keeps removed people who have money in the trip, oldest expense first', () => {
    expect(report.people.map((p) => p.name)).toEqual(['Asha', 'Ravi & <Co>', 'Gone']);
    expect(report.expenses.map((e) => e.title)).toEqual(['Taxi', '=1+1']);
  });
  it('adds up shared balances and settles them as one', () => {
    const both = { id: 'a', name: 'Asha & Ravi', members: people };
    const r = buildReport({ name: 'Goa', currency: '₹', people, byId, units: [both], unitById: { ...byId, a: both }, entries, settlements: [{ from: 'a', to: 'g', amount: 20000 }] });
    expect(r.shared).toEqual([{ id: 'a', name: 'Asha & Ravi', paid: 90000, share: 110000, payments: 0, balance: -20000 }]);
    expect(r.settlements[0]).toEqual({ from: 'Asha & Ravi', to: 'Gone', amount: 20000 });
    expect(r.people).toEqual(report.people);
    expect(strFromU8(unzipSync(xlsxBytes(r))['xl/worksheets/sheet1.xml'])).toContain('Shared balances');
  });
  it('includes the budget only if there is one', () => {
    const sheet = (budget) => strFromU8(unzipSync(xlsxBytes(buildReport({ name: 'Goa', currency: '₹', people, byId, entries, settlements: [], budget })))['xl/worksheets/sheet1.xml']);
    expect(sheet(undefined)).not.toContain('udget');
    expect(sheet(200000)).toMatch(/Budget \(₹\).*<v>2000<\/v>.*Left in budget \(₹\).*<v>800<\/v>/);
    expect(sheet(100000)).toMatch(/Over budget by \(₹\).*<v>200<\/v>/);
  });
  it('lists the common pot so the columns add up, but not as a person', () => {
    const r = buildReport({ name: 'Goa', currency: '₹', people, byId: { ...byId, pot: { id: 'pot', name: 'Pot' } }, settlements: [], entries: [
      { type: 'payment', from: 'a', to: 'pot', amount: 50000, date: '2026-12-01', note: '' },
      { type: 'expense', title: 'Fuel', amount: 20000, paidBy: 'pot', date: '2026-12-02', split: { mode: 'equal', parts: { a: 1, r: 1 } } },
    ] });
    expect(r.count).toBe(2);
    expect(r.people[2]).toEqual({ id: 'pot', name: 'Common pot', paid: 20000, share: 0, payments: -50000, balance: -30000 });
    expect(r.people.reduce((a, p) => a + p.balance, 0)).toBe(0);
    expect(strFromU8(unzipSync(xlsxBytes(r))['xl/worksheets/sheet2.xml'])).not.toContain('Common pot&#39;s share');
  });
  it('adds a sheet for bills split by item', () => {
    const split = { mode: 'exact', parts: { a: 30000, r: 10000 }, items: [{ name: 'Beer', amount: 20000, people: ['a'] }, { name: 'Naan', amount: 20000, people: ['a', 'r'] }] };
    const r = buildReport({ name: 'Goa', currency: '₹', people, byId, settlements: [], entries: [{ type: 'expense', title: 'Dinner', amount: 40000, paidBy: 'a', date: '2026-12-02', split }] });
    expect(r.items.map((i) => [i.item, i.who])).toEqual([['Beer', 'Asha'], ['Naan', 'Everyone there']]);
    const files = unzipSync(xlsxBytes(r));
    expect(strFromU8(files['xl/workbook.xml'])).toContain('Bill items');
    expect(strFromU8(files['xl/worksheets/sheet4.xml'])).toContain('Naan');
  });
  it('writes real numbers and dates, and text that is never a formula', () => {
    const files = unzipSync(xlsxBytes(report));
    const s = strFromU8(files['xl/worksheets/sheet2.xml']);
    expect(s).toContain('<t xml:space="preserve">=1+1</t>');
    expect(s).not.toContain('<f>');
    expect(s).toContain('<v>900</v>');
    expect(s).toContain('<v>46357</v>'); // 2026-12-01
    expect(s).toContain('Ravi &amp; &lt;Co&gt;');
  });
  it('makes safe file names', () => {
    expect(fileName('Goa 12/26: "fun"', 'pdf')).toBe('Goa 12 26 fun - Splitbox.pdf');
    expect(fileName('गोवा 🌴', 'xlsx')).toBe('गोवा 🌴 - Splitbox.xlsx');
    expect(fileName('///', 'pdf')).toBe('Trip - Splitbox.pdf');
  });
  it('PDF object offsets are right', async () => {
    const raw = new Uint8Array(await pdfBytes([{ bytes: new Uint8Array([255, 216]), w: 1, h: 1 }], 'गोवा').arrayBuffer());
    const t = new TextDecoder('latin1').decode(raw);
    const offs = [...t.matchAll(/^(\d{10}) 00000 n/gm)].map((m) => Number(m[1]));
    offs.forEach((o, i) => expect(t.slice(o).startsWith(`${i + 1} 0 obj`)).toBe(true));
    expect(offs).toHaveLength(6);
  });
});
