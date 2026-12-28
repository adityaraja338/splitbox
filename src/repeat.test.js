import { describe, expect, it } from 'vitest';
import { dueRepeats, latestOf, newRepeat, nextDate, repeatOf, repeating } from './repeat.js';

const e = (id, more) => ({ id, type: 'expense', title: 'Rent', ...more });
const monthly = (start, after = start) => ({ every: 'month', start, after });
const slots = (r, today, all = [e('A')]) => dueRepeats({ A: r }, all, today).map((d) => d.date);

describe('repeating expenses', () => {
  it('adds what is due, up to today', () => {
    expect(slots(monthly('2026-10-01'), '2026-12-01')).toEqual(['2026-11-01', '2026-12-01']);
    expect(slots(monthly('2026-10-01'), '2026-10-31')).toEqual([]);
    expect(slots({ every: 'week', start: '2026-12-25', after: '2026-12-25' }, '2027-01-08')).toEqual(['2027-01-01', '2027-01-08']);
    expect(slots({ every: '2weeks', start: '2026-12-25', after: '2026-12-25' }, '2027-01-08')).toEqual(['2027-01-08']);
    expect(slots({ every: 'year', start: '2024-02-29', after: '2024-02-29' }, '2026-03-01')).toEqual(['2025-02-28', '2026-02-28']);
  });
  it('uses the last day of short months without drifting', () => {
    expect(slots(monthly('2027-01-31'), '2027-04-30')).toEqual(['2027-02-28', '2027-03-31', '2027-04-30']);
  });
  it('never adds one twice, nor one that was deleted', () => {
    const all = [e('A'), e('A_2026-11-01', { deletedAt: 1 }), e('A_2026-12-01')];
    expect(slots(monthly('2026-10-01'), '2027-01-01', all)).toEqual(['2027-01-01']);
  });
  it('copies the newest one still there', () => {
    const all = [e('A_2026-12-01', { deletedAt: 1 }), e('A'), e('A_2026-11-01')];
    expect(latestOf('A', all).id).toBe('A_2026-11-01');
    expect(dueRepeats({ A: monthly('2026-10-01') }, all, '2027-01-01')[0]).toEqual({ root: 'A', id: 'A_2027-01-01', date: '2027-01-01', copy: 'A_2026-11-01' });
    expect(slots(monthly('2026-10-01'), '2027-01-01', [e('A', { deletedAt: 1 })])).toEqual([]);
  });
  it('only looks ahead when it is turned on', () => {
    const r = newRepeat('month', '2026-10-05', '2026-12-28');
    expect(slots(r, '2026-12-28')).toEqual([]);
    expect(nextDate(r, '2026-12-28')).toBe('2027-01-05');
    expect(nextDate(newRepeat('week', '2027-02-01', '2026-12-28'), '2026-12-28')).toBe('2027-02-08');
  });
  it('ignores broken schedules', () => {
    for (const bad of [null, {}, { every: 'day', start: '2026-01-01', after: '2026-01-01' }, { every: 'week', start: 'x', after: '' }]) {
      expect(repeatOf({ A: bad }, 'A')).toBe(null);
      expect(slots(bad, '2027-01-01')).toEqual([]);
    }
  });
  it('adds a long backlog in turns', () => {
    expect(slots({ every: 'week', start: '2020-01-01', after: '2020-01-01' }, '2026-01-01')).toHaveLength(40);
  });
  it('lists what repeats, soonest first', () => {
    const list = repeating({ A: monthly('2026-10-20'), B: monthly('2026-10-01'), C: monthly('2026-10-02') }, [e('A'), e('B')], '2026-12-28');
    expect(list.map((r) => [r.entry.id, r.next])).toEqual([['B', '2027-01-01'], ['A', '2027-01-20']]);
  });
});
