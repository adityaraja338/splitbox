import { describe, expect, it } from 'vitest';
import { MAX_ROWS, groupName, planImport, readSplitwise, symbolOf } from './splitwise.js';
import { computeBalances, expensePayers, expenseShares } from './logic.js';

const file = (rows, names = 'Asha,Ravi,Meera') => `Date,Description,Category,Cost,Currency,${names}\n\n${rows.join('\n')}\n`;
const plan = (rows, names, cur = 'INR') => {
  const read = readSplitwise(file(rows, names));
  expect(read.error).toBeUndefined();
  const p = planImport(read, cur);
  const nameOf = Object.fromEntries(read.people.map((x) => [x.id, x.name]));
  const named = (o) => Object.fromEntries(Object.entries(o).map(([id, v]) => [nameOf[id], v]));
  return { ...p, read, named, bal: named(p.balances) };
};

describe('importing from Splitwise', () => {
  it('reads an ordinary group', () => {
    const p = plan([
      '2026-12-01,"Dinner, drinks",Dining out,900.00,INR,600.00,-300.00,-300.00',
      '2026-12-02,Thing,Taxi,200.00,INR,-100.00,100.00,0.00',
      '2026-12-03,Ravi paid Asha,Payment,300.00,INR,-300.00,300.00,0.00',
      '',
      '2026-12-28,Total balance, , ,INR,200.00,100.00,-300.00',
    ]);
    const [dinner, taxi, pay] = p.entries;
    expect(dinner).toMatchObject({ title: 'Dinner, drinks', amount: 90000, payers: null, category: null, split: { mode: 'equal' } });
    expect(p.named(expensePayers(dinner))).toEqual({ Asha: 90000 });
    expect(taxi.category).toBe('transport');
    expect(p.named(expenseShares(taxi))).toEqual({ Asha: 10000, Ravi: 10000 }); // Meera sat it out
    expect(pay).toMatchObject({ type: 'payment', amount: 30000 });
    expect(p.bal).toEqual({ Asha: 20000, Ravi: 10000, Meera: -30000 });
    expect(p).toMatchObject({ expenses: 2, payments: 1, matches: true, from: '2026-12-01', to: '2026-12-03', older: null, skipped: 0 });
  });
  it('keeps balances exact when several people paid', () => {
    const p = plan(['2026-12-01,Hotel,Hotel,150,INR,25,25,-50', '2026-12-02,Boat,General,100,INR,50,10,-60']);
    expect(p.named(expensePayers(p.entries[0]))).toEqual({ Asha: 7500, Ravi: 7500 });
    expect(p.entries[0].split.mode).toBe('equal');
    expect(p.bal).toEqual({ Asha: 7500, Ravi: 3500, Meera: -11000 });
  });
  it('keeps who got the odd paisa', () => {
    for (const nets of ['66.67,-33.33,-33.34', '66.67,-33.34,-33.33', '66.66,-33.33,-33.33']) {
      const p = plan([`2026-12-01,Tea,General,100,INR,${nets}`]);
      const want = nets.split(',').map((n) => Math.round(n * 100));
      if (want.reduce((a, b) => a + b) === 0) expect(Object.values(p.bal)).toEqual(want);
      expect(Object.values(expenseShares(p.entries[0])).reduce((a, b) => a + b)).toBe(10000);
    }
  });
  it('copes with rounding that does not add up, and with someone paying only for others', () => {
    const p = plan(['2026-12-01,A,General,1.55,INR,0.78,-0.77,0', '2026-12-01,B,General,1.55,INR,0.77,-0.78,0', '2026-12-02,C,General,80,INR,0,80,-80']);
    expect(p.entries.map((e) => e.amount)).toEqual([155, 155, 8000]);
    expect(p.named(expenseShares(p.entries[2]))).toEqual({ Meera: 8000 });
  });
  it('turns refunds into payments and leaves out rows that change nothing', () => {
    const p = plan(['2026-12-01,Deposit back,General,-100,INR,-50,50,0', '2026-12-02,Own coffee,General,90,INR,0,0,0']);
    expect(p).toMatchObject({ refunds: 1, skipped: 1, payments: 1, expenses: 0 });
    expect(p.entries[0]).toMatchObject({ note: 'Deposit back', amount: 5000 });
    expect(p.bal).toEqual({ Asha: -5000, Ravi: 5000, Meera: 0 });
  });
  it('imports one currency at a time, the most used first', () => {
    const rows = ['2026-12-01,A,General,10,USD,5,-5,0', '2026-12-01,B,General,20,INR,10,-10,0', '2026-12-02,C,General,30,INR,15,-15,0', '2026-12-28,Total balance, , ,USD,5,-5,0'];
    const p = plan(rows);
    expect(p.read.currencies).toEqual(['INR', 'USD']);
    expect(p).toMatchObject({ expenses: 2, matches: null });
    expect(plan(rows, undefined, 'USD')).toMatchObject({ expenses: 1, matches: true });
    expect([symbolOf('INR'), symbolOf('NPR'), symbolOf('')]).toEqual(['₹', 'NPR ', '']);
  });
  it('folds the oldest rows of a long history into an opening balance', () => {
    const day = (n) => new Date(Date.UTC(2024, 0, 1 + n)).toISOString().slice(0, 10);
    const rows = Array.from({ length: MAX_ROWS + 40 }, (_, n) => `${day(n)},Tea ${n},General,10,INR,5,-5,0`).reverse();
    const p = plan([...rows, `${day(900)},Total balance, , ,INR,${(MAX_ROWS + 40) * 5},-${(MAX_ROWS + 40) * 5},0`]);
    expect(p).toMatchObject({ expenses: MAX_ROWS, payments: 1, matches: true, older: { count: 40, before: day(40) } });
    expect(p.entries[1].title).toBe('Tea 40');
  });
  it('says when totals differ', () => {
    expect(plan(['2026-12-01,A,General,10,INR,5,-5,0', '2026-12-28,Total balance, , ,INR,50,-50,0']).matches).toBe(false);
  });
  it('knows payments in other languages', () => {
    expect(plan(['2026-12-01,X,Zahlung,10,INR,10,-10,0', '2026-12-01,Y,Paiement,10,INR,10,-10,0']).payments).toBe(2);
  });
  it('makes names unique and short', () => {
    const { people } = readSplitwise(file(['2026-12-01,A,General,10,INR,5,-5,0,0'], `Asha,asha,,${'x'.repeat(60)}`));
    expect(people.map((x) => x.name)).toEqual(['Asha', 'asha 2', 'Person 3', 'x'.repeat(36)]);
  });
  it('refuses files it cannot trust', () => {
    for (const bad of ['', 'hello', 'a,b,c\n1,2,3', file([]), file(['01/12/2026,A,General,10,INR,5,-5,0']), file(['2026-02-30,A,General,10,INR,5,-5,0']),
      file(['2026-12-01,A,General,"12,50",INR,5,-5,0']), file(['2026-12-01,A,General,10,INR,five,-5,0'])]) expect(readSplitwise(bad).error).toBeTruthy();
    expect(readSplitwise(file(['2026-12-01,A,General,"1,250.50",INR,625.25,-625.25,0'])).rows[0].amount).toBe(125050);
  });
  it('balances random groups to the paisa, with valid entries', () => {
    let seed = 7;
    const rnd = (n) => { seed = (seed * 16807) % 2147483647; return seed % n; };
    const want = [0, 0, 0, 0];
    const rows = Array.from({ length: 300 }, (_, k) => {
      const paid = [0, 0, 0, 0].map(() => (rnd(3) ? 0 : rnd(50000)));
      paid[rnd(4)] += 1 + rnd(90000);
      const cost = paid.reduce((a, b) => a + b);
      const share = [0, 0, 0, 0];
      for (let left = cost; left > 0;) { const x = Math.min(left, 1 + rnd(40000)); share[rnd(4)] += x; left -= x; }
      const nets = paid.map((x, i) => x - share[i]);
      nets.forEach((x, i) => { want[i] += x; });
      return `2026-12-01,Row ${k},General,${(cost / 100).toFixed(2)},INR,${nets.map((x) => (x / 100).toFixed(2)).join(',')}`;
    });
    const p = plan(rows, 'A,B,C,D');
    expect(Object.values(p.bal)).toEqual(want);
    for (const e of p.entries) {
      expect(Object.values(expenseShares(e)).reduce((a, b) => a + b)).toBe(e.amount);
      expect(Object.values(expensePayers(e)).reduce((a, b) => a + b)).toBe(e.amount);
      if (e.payers) expect(Object.values(e.payers).reduce((a, b) => a + b)).toBe(e.amount);
    }
    expect(computeBalances(p.read.people, p.entries).balances).toEqual(p.balances);
  });
  it('names the trip after the file', () => {
    expect(groupName('goa-trip_2026-12-28_export (1).csv')).toBe('Goa trip');
    expect(groupName('export.csv')).toBe('');
  });
});
