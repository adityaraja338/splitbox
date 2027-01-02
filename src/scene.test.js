import { readdirSync } from 'node:fs';
import { expect, test } from 'vitest';
import { HUES, SCENES, hillDrop, pictureOf } from './scene.js';

const sceneOf = (name, code = 'ABCDEFGH22') => pictureOf({ code, name }).scene;

test('the name picks the picture', () => {
  expect(['Goa weekend', 'Long road trip', 'Manali', 'Flat 302', 'The big college reunion', 'One coffee', 'Japan'].map((n) => sceneOf(n)))
    .toEqual(['palm', 'cab', 'pine', 'house', 'pizza', 'stand', 'tower']);
  expect(sceneOf('GOA 2027')).toBe('palm');
  expect(sceneOf('Two cafés')).toBe('stand');
});

test('only whole words count', () => {
  const any = sceneOf('Xyz');
  expect(sceneOf('Carnival')).toBe(any); // not a car
  expect(sceneOf('Seattle')).toBe(any); // not the sea
});

test('without a hint it comes from the code, and stays the same', () => {
  const codes = Array.from({ length: 200 }, (_, i) => `TRIP${i}ABCD`);
  const all = codes.map((code) => pictureOf({ code, name: 'Xyz' }));
  expect(codes.map((code) => pictureOf({ code, name: 'Xyz' }))).toEqual(all);
  expect(new Set(all.map((p) => p.scene)).size).toBe(8);
  for (let hue = 0; hue < HUES; hue++) expect(all.filter((p) => p.hue === hue).length).toBeGreaterThan(20);
  expect(pictureOf({ code: 'ABCDEFGH22' }).scene).toBeTruthy(); // no name yet
});

test('every scene can be drawn: its pictures exist and stand on the hill', () => {
  const there = readdirSync(new URL('./images/things/', import.meta.url));
  for (const { things, more } of Object.values(SCENES)) {
    for (const { name, x, h } of [...things, ...more]) {
      expect(there).toContain(`thing-${name}.webp`);
      expect(x > 5 && x < 96 && h > 0).toBe(true);
      expect(hillDrop(x, 34)).toBeLessThan(34);
    }
  }
  expect(hillDrop(50, 34)).toBe(0);
});
