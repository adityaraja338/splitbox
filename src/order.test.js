import { describe, expect, it } from 'vitest';
import { compareEntries, dateOf, dayNumber, daysAbove, daysBelow, daysBetween, monthsBetween, placeEntry, stripPause } from './order.js';
import { packView, unpackView } from './view.js';

const e = (id, date, at, order) => ({ id, date, createdAt: { toMillis: () => at }, ...(order !== undefined && { order }) });
const ids = (list) => [...list].sort(compareEntries).map((x) => x.id).join('');
const move = (list, id, date, above) => {
  const orders = placeEntry(list, list.find((x) => x.id === id), date, above);
  return { orders, list: list.map((x) => ({ ...x, ...(x.id === id && { date }), ...(x.id in orders && { order: orders[x.id] }) })) };
};

describe('order of the list', () => {
  const list = [e('a', '2026-12-12', 5000), e('b', '2026-12-12', 4000), e('c', '2026-12-12', 3000), e('d', '2026-12-08', 9000)];

  it('is by date, then newest first', () => expect(ids(list)).toBe('abcd'));

  it('moves within a day, writing only the entry that moved', () => {
    const up = move(list, 'c', '2026-12-12', 'a');
    expect(ids(up.list)).toBe('acbd');
    expect(Object.keys(up.orders)).toEqual(['c']);
    expect(ids(move(list, 'c', '2026-12-12', null).list)).toBe('cabd');
    expect(ids(move(list, 'a', '2026-12-12', 'c').list)).toBe('bcad');
  });

  it('moves to another day, or an empty one', () => {
    expect(ids(move(list, 'a', '2026-12-08', 'd').list)).toBe('bcda');
    const empty = move(list, 'a', '2026-12-10', null);
    expect(ids(empty.list)).toBe('bcad');
    expect(empty.orders).toEqual({});
  });

  it('writes nothing when it is already in place', () => expect(move(list, 'b', '2026-12-12', 'a').orders).toEqual({}));

  it('something new still goes on top', () => {
    const moved = move(list, 'c', '2026-12-12', null).list;
    expect(ids([...moved, e('n', '2026-12-12', 60000)])[0]).toBe('n');
  });

  it('numbers the day again when everything was added at once', () => {
    const same = ['i1', 'i2', 'i3', 'i4'].map((id) => e(id, '2026-12-12', 7000));
    expect(ids(same)).toBe('i4i3i2i1');
    expect(ids(move(same, 'i1', '2026-12-12', 'i4').list)).toBe('i4i1i3i2');
  });

  it('survives a thousand random moves', () => {
    let now = Array.from({ length: 8 }, (_, i) => e(`x${i}`, `2026-12-0${1 + (i % 3)}`, i < 4 ? 1000 : i * 1000));
    let seed = 7;
    const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
    for (let i = 0; i < 1000; i++) {
      const id = `x${rnd(8)}`;
      const date = `2026-12-0${1 + rnd(3)}`;
      const day = now.filter((x) => x.date === date && x.id !== id).sort(compareEntries);
      const at = rnd(day.length + 1);
      now = move(now, id, date, at ? day[at - 1].id : null).list;
      const after = now.filter((x) => x.date === date).sort(compareEntries).map((x) => x.id);
      expect(after).toEqual([...day.slice(0, at).map((x) => x.id), id, ...day.slice(at).map((x) => x.id)]);
    }
  });

  it('is the same for view-only visitors', () => {
    const money = { type: 'payment', from: 'p', to: 'q', amount: 1, note: '' };
    const all = [e('a', '2026-12-12', 5000), e('b', '2026-12-12', 5000), e('c', '2026-12-12', 3000, 6000)].map((x) => ({ ...money, ...x }));
    expect(ids(unpackView({ data: packView({ name: 'T', people: [] }, all) }).entries)).toBe(ids(all));
  });
});

describe('empty days while dragging', () => {
  const n = dayNumber;
  it('lists a short gap', () => expect(daysBetween(n('2026-12-12'), n('2026-12-08'))).toEqual({ days: ['2026-12-11', '2026-12-10', '2026-12-09'] }));
  it('puts a longer one on a strip', () => {
    const { strip } = daysBetween(n('2026-12-12'), n('2025-12-12'));
    expect([dateOf(strip.from), dateOf(strip.from - strip.count + 1)]).toEqual(['2026-12-11', '2025-12-13']);
  });
  it('has nothing between neighbours or without a date', () => {
    expect(daysBetween(n('2026-03-01'), n('2026-02-28'))).toBe(null);
    expect(daysBetween(n('2026-03-01'), n(''))).toBe(null);
  });
  it('goes up to today, never past it', () => {
    expect(daysAbove(n('2026-12-28'), n('2026-12-29'))).toEqual({ days: ['2026-12-29'] });
    expect(daysAbove(n('2026-12-29'), n('2026-12-29'))).toBe(null);
    expect(daysAbove(n('2027-01-05'), n('2026-12-29'))).toBe(null);
  });
  it('goes back from the oldest', () => expect(dateOf(daysBelow(n('2026-01-01')).strip.from)).toBe('2025-12-31'));
});

describe('the week strip', () => {
  const n = dayNumber;
  it('has a letter for every month, also the first and last', () => {
    expect(monthsBetween(n('2025-11-25'), n('2026-02-01')).map(dateOf)).toEqual(['2025-11-01', '2025-12-01', '2026-01-01', '2026-02-01']);
    expect(monthsBetween(n('2026-03-05'), n('2026-03-09')).map(dateOf)).toEqual(['2026-03-01']);
  });
  it('starts slowly, and crosses two months in a few seconds', () => {
    expect(stripPause(0)).toBeGreaterThan(0.35);
    let t = 0;
    for (let week = 0; week < 9; week++) t += stripPause(t);
    expect(t).toBeLessThan(3);
    expect(stripPause(60)).toBeGreaterThan(0.05);
  });
});
