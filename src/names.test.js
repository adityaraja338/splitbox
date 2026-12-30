import { describe, expect, it } from 'vitest';
import { namesOf, removeRow, tidyRows, twice, whoLine } from './names.js';

const rows = (...names) => names.map((name, i) => ({ id: `r${i}`, name }));
const shown = (list) => list.filter((r) => !r.gone).map((r) => r.name);

describe('names on the bill', () => {
  it('typing in the last line opens the next one', () => {
    expect(shown(tidyRows(rows('Asha', '')))).toEqual(['Asha', '']);
    expect(shown(tidyRows(rows('Asha', 'R'), 'r1'))).toEqual(['Asha', 'R', '']);
  });
  it('emptying the last name leaves one empty line, the one being typed in', () => {
    const out = tidyRows(rows('Asha', 'Ravi', '', ''), 'r2');
    expect(shown(out)).toEqual(['Asha', 'Ravi', '']);
    expect(out.find((r) => r.gone).id).toBe('r3');
  });
  it('a name emptied in the middle goes once its line is left', () => {
    expect(shown(tidyRows(rows('Asha', '', 'Meera', ''), 'r1'))).toEqual(['Asha', '', 'Meera', '']);
    expect(shown(tidyRows(rows('Asha', '', 'Meera', '')))).toEqual(['Asha', 'Meera', '']);
  });
  it('never fewer than two lines, and the first stays', () => {
    expect(shown(tidyRows(rows('', '', '')))).toEqual(['', '']);
    expect(shown(tidyRows(rows('', 'Ravi', '')))).toEqual(['', 'Ravi', '']);
    expect(shown(tidyRows(removeRow(rows('Asha', 'Ravi', ''), 'r1')))).toEqual(['Asha', '']);
    expect(shown(tidyRows(removeRow(rows('Asha', ''), 'r0')))).toEqual(['', '']);
  });
  it('nothing to do returns the same list', () => {
    const list = rows('Asha', 'Ravi', '');
    expect(tidyRows(list)).toBe(list);
  });
  it('removed names are not saved, and doubles are found', () => {
    expect(namesOf(removeRow(rows('Asha', ' Ravi ', 'Meera', ''), 'r2'))).toEqual(['Asha', 'Ravi']);
    expect(twice(['Asha', 'Ravi', 'asha'])).toBe('asha');
    expect(twice(['Asha', 'Ravi'])).toBeUndefined();
  });
  it('says who is in a trip', () => {
    expect(whoLine(['Asha'])).toBe('Asha');
    expect(whoLine(['Asha', 'Ravi', 'Meera'])).toBe('Asha, Ravi and Meera');
    expect(whoLine(['Asha', 'Ravi', 'Meera', 'Dev'])).toBe('Asha, Ravi and 2 more');
  });
});
