import { describe, expect, it, vi } from 'vitest';

vi.mock('./firebase.js', () => ({ GOOGLE_CLIENT_ID: 'x' }));
const { inOtherApp } = await import('./google.js');

describe('browsers inside other apps, where Google refuses to sign people in', () => {
  const ios = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)';
  const android = 'Mozilla/5.0 (Linux; Android 16; Pixel 10) AppleWebKit/537.36 (KHTML, like Gecko)';
  it('finds them', () => {
    expect(inOtherApp(`${android.replace('Pixel 10', 'Pixel 10; wv')} Version/4.0 Chrome/143.0 Mobile Safari/537.36`)).toBe(true);
    expect(inOtherApp(`${ios} Mobile/15E148 Instagram 400.0`)).toBe(true);
    expect(inOtherApp(`${ios} Mobile/15E148`)).toBe(true);
  });
  it('leaves real browsers and the installed app alone', () => {
    expect(inOtherApp(`${ios} Version/26.1 Mobile/15E148 Safari/604.1`)).toBe(false);
    expect(inOtherApp(`${ios} Mobile/15E148`, true)).toBe(false);
    expect(inOtherApp(`${android} Chrome/143.0 Mobile Safari/537.36`)).toBe(false);
    expect(inOtherApp('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0 Safari/537.36')).toBe(false);
  });
});
