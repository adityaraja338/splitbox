import { describe, expect, it } from 'vitest';
import { mergeTrips, packTrip } from './account-merge.js';

const t = (code, at, more) => ({ code, name: code, at, people: ['Asha'], ...more });
const inAccount = (...list) => Object.fromEntries(list.map(([x, me]) => [x.code, packTrip(x, me)]));
const merge = (o) => mergeTrips({ local: [], me: {}, remote: {}, base: {}, synced: true, ...o });
const codes = (r) => r.list.map((x) => x.code);

describe('trips on this device and in the account', () => {
  it('first sign-in: everything here goes to the account', () => {
    const r = merge({ local: [t('B', 2), t('A', 1)], me: { A: 'p1' } });
    expect(codes(r)).toEqual(['B', 'A']);
    expect(Object.keys(r.save)).toEqual(['B', 'A']);
    expect(r.save.A).toEqual({ name: 'A', people: ['Asha'], me: 'p1', view: false, budget: false, at: 1 });
    expect(r.base).toEqual({ A: 'p1', B: '' });
  });
  it('a new device gets them all, newest first, with who you are', () => {
    const r = merge({ remote: inAccount([t('A', 1), 'p1'], [t('V', 5, { view: true, budget: true })]) });
    expect(r.list).toEqual([t('V', 5, { view: true, budget: true }), t('A', 1)]);
    expect(r.me).toEqual({ A: 'p1', V: '' });
    expect(r.save).toEqual({});
  });
  it('both have trips: together', () => {
    const r = merge({ local: [t('A', 3), t('B', 2)], remote: inAccount([t('B', 2)], [t('C', 9)]) });
    expect(codes(r)).toEqual(['C', 'A', 'B']);
    expect(Object.keys(r.save)).toEqual(['A']);
  });
  it('taken off the list on another device: gone here too', () => {
    const r = merge({ local: [t('A', 1), t('B', 2)], remote: inAccount([t('B', 2)]), base: { A: '', B: '' } });
    expect(codes(r)).toEqual(['B']);
    expect(r.save).toEqual({});
  });
  it('but not while the server hasn’t answered: nothing goes and nothing is saved', () => {
    const base = { A: '', B: '' };
    const r = merge({ local: [t('A', 1), t('N', 3)], remote: {}, base, synced: false });
    expect(codes(r)).toEqual(['N', 'A']);
    expect(r.save).toEqual({});
    expect(r.base).toBe(base);
  });
  it('who you are: the side that changed it wins, and this device if both did', () => {
    const local = [t('A', 1)];
    const who = (here, there, last) => merge({ local, me: { A: here }, remote: inAccount([t('A', 1), there]), base: last === undefined ? {} : { A: last } });
    expect(who('p2', 'p1', 'p1').save.A.me).toBe('p2');
    expect(who('p1', 'p2', 'p1').me.A).toBe('p2');
    expect(who('p1', 'p2', 'p1').save).toEqual({});
    expect(who(null, 'p2').me.A).toBe('p2');
    expect(who('p3', 'p2').me.A).toBe('p3');
  });
  it('a renamed trip: whoever opened it last is right', () => {
    const here = merge({ local: [t('A', 9, { name: 'New' })], remote: inAccount([t('A', 5)]), base: { A: '' } });
    expect(here.save.A.name).toBe('New');
    const there = merge({ local: [t('A', 5)], remote: inAccount([t('A', 9, { name: 'New' })]), base: { A: '' } });
    expect(there.list[0].name).toBe('New');
    expect(there.save).toEqual({});
  });
  it('opening a trip is saved, for the same order everywhere, and saving settles', () => {
    const r = merge({ local: [t('A', 2000)], remote: inAccount([t('A', 1000)]), base: { A: '' } });
    expect(r.save.A.at).toBe(2000);
    expect(merge({ local: r.list, me: r.me, remote: { A: r.save.A }, base: r.base }).save).toEqual({});
  });
});
