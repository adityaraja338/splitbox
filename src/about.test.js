import { describe, expect, it } from 'vitest';
import { howHtml, privacyParts, questions } from './about.js';

describe('words about Google login', () => {
  const all = (login) => JSON.stringify([questions(login), privacyParts(login), howHtml(login)]);
  it('are only there on a site that has it', () => {
    expect(all(true)).toMatch(/sign in with Google/);
    expect(all(false)).not.toMatch(/sign(ing)? in|delete account|your account|without an account/i);
  });
  it('leave the rest as it is', () => {
    expect(questions(false).length).toBe(questions(true).length);
    expect(privacyParts(false).map(([t]) => t)).toEqual(['The short version', 'Your trips', 'Your device', 'Google’s part']);
  });
});
