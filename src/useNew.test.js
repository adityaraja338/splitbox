import { describe, it, expect, vi } from 'vitest';

vi.mock('./firebase.js', () => ({ ensureUser: async () => {}, currentUid: () => 'me' }));
const { changedSince, latestFromOthers } = await import('./useNew.js');

const e = (id, uid, at) => ({ id, updatedUid: uid, updatedAt: { toMillis: () => at } });
const list = [e('mine', 'me', 900), e('old', 'x', 100), e('fresh', 'x', 300), { id: 'legacy' }];

describe('new since last visit', () => {
  it('only counts later changes by other devices', () => {
    expect(changedSince(list, ['me'], 200).map((x) => x.id)).toEqual(['fresh']);
    expect(changedSince(list, ['me'], 300)).toEqual([]);
  });
  it('what this device wrote before signing in is still its own', () => {
    expect(changedSince(list, ['account', 'x'], 200).map((x) => x.id)).toEqual(['mine']);
  });
  it('last seen ignores own changes (their time may be this phone\'s clock)', () => {
    expect(latestFromOthers(list, ['me'])).toBe(300);
    expect(latestFromOthers([], ['me'])).toBe(0);
  });
});
