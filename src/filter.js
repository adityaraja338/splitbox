import { entryPeople, expensePayers, toInput } from './logic.js';

export const NO_FILTER = { text: '', type: 'all', person: null, role: 'involved', category: null };
export const isFiltering = (f) => Boolean(f.text.trim() || f.type !== 'all' || f.person || f.category);

// Case and accents don't matter: "cafe" finds "Café". Only Latin accents (U+0300–036F) are dropped,
// since in Hindi and other scripts the combining marks are the vowels
export const plain = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/**
 * Filter entries. Every word typed must match something: title, note, an item on the bill, a name, or the start of
 * the amount ("1,200" and "₹1200" both work).
 *   type    'all' | 'expense' | 'payment'
 *   category  id; needs categoryOf(entry) (passed in, since category.js uses this file)
 *   person  id, with role 'involved' (paid, shares, sends or receives) or 'paid'
 */
export function filterEntries(entries, f, nameOf, categoryOf) {
  const words = plain(f.text).split(/\s+/).filter(Boolean);
  return entries.filter((e) => {
    const payment = e.type === 'payment';
    if (f.type !== 'all' && (f.type === 'payment') !== payment) return false;
    if (f.category && (payment || categoryOf(e) !== f.category)) return false;
    if (f.person) {
      const ids = f.role === 'paid' ? (payment ? [e.from] : Object.keys(expensePayers(e))) : entryPeople(e);
      if (!ids.includes(f.person)) return false;
    }
    if (!words.length) return true;
    // Names: who paid (and who received). Everyone who shares would make a name match nearly all
    const names = (payment ? [e.from, e.to] : Object.keys(expensePayers(e))).map(nameOf);
    const text = plain([e.title, e.note, ...(e.split?.items || []).map((i) => i.name), ...names].filter(Boolean).join(' '));
    const amount = toInput(e.amount);
    return words.every((w) => {
      const digits = w.replace(/[^\d.]/g, '');
      return text.includes(w) || (/^[^\p{L}\d]*[\d.,]+$/u.test(w) && digits && amount.startsWith(digits));
    });
  });
}
