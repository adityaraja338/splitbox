import { plain } from './filter.js';

/** Spending categories. The ids are saved in Firestore and listed in firestore.rules. */
export const CATEGORIES = [
  { id: 'stay', label: 'Stay', icon: 'stay' },
  { id: 'food', label: 'Food & drinks', icon: 'food' },
  { id: 'transport', label: 'Transport', icon: 'car' },
  { id: 'flights', label: 'Flights', icon: 'plane' },
  { id: 'activities', label: 'Activities', icon: 'tickets' },
  { id: 'groceries', label: 'Groceries', icon: 'groceries' },
  { id: 'home', label: 'Home & bills', icon: 'home' },
  { id: 'shopping', label: 'Shopping', icon: 'shopping' },
  { id: 'health', label: 'Health', icon: 'health' },
  { id: 'other', label: 'Other', icon: 'other' },
];
const byId = Object.fromEntries(CATEGORIES.map((c) => [c.id, c]));
export const categoryLabel = (id) => (byId[id] || byId.other).label;

// [category, icon, words]: the first match wins, and a plural "s" is fine. Titles are matched
// without accents. An icon can be more specific than its category (coffee is Food & drinks).
const GUESSES = [
  ['flights', 'plane', 'flight|plane|airfare|indigo|air india|akasa|vistara|spicejet'],
  ['transport', 'train', 'train|irctc|metro|railway'],
  ['transport', 'bus', 'bus|buses|volvo|shuttle'],
  ['transport', 'fuel', 'fuel|petrol|diesel|gas station|cng'],
  ['transport', 'car', 'cab|taxi|uber|ola|rapido|auto|autorickshaw|rickshaw|car|jeep|ride|drive|driver|toll|parking|scooty|scooties|scooter|bike|rental|transfer|transport|airport'],
  ['stay', 'stay', 'hotel|stay|homestay|hostel|room|airbnb|resort|lodge|camp|camping|villa|oyo|booking'],
  ['food', 'drinks', 'beer|drink|bar|pub|wine|alcohol|liquor|whisky|rum|vodka|cocktail'],
  ['food', 'coffee', 'chai|tea|coffee|cafe|starbucks'],
  ['food', 'food', 'lunch|lunches|dinner|breakfast|brunch|food|meal|restaurant|dhaba|momo|maggi|snack|pizza|burger|biryani|thali|zomato|swiggy|eat|dessert|ice ?cream'],
  ['activities', 'tickets', 'ticket|entry|entrance|permit|pass|passes|guide|tour|trek|hike|rafting|paragliding|scuba|snorkell?ing|kayaking|water ?sport|museum|show|movie|concert|park|activity|activities|safari|boat|ferry|ropeway'],
  ['home', 'home', 'rent|wi ?fi|wi-fi|internet|broadband|electricity|water bill|gas bill|gas cylinder|lpg|maid|cook|cleaner|cleaning|housekeeping|laundry|plumber|electrician|furniture|society maintenance'],
  ['groceries', 'groceries', 'grocery|groceries|supermarket|mart|water|fruit|vegetable|blinkit|zepto|bigbasket'],
  ['shopping', 'shopping', 'shopping|clothes|jacket|boot|shoe|gear|souvenir|gift|market'],
  ['health', 'health', 'medicine|pharmacy|chemist|doctor|hospital|first aid'],
].map(([id, icon, words]) => ({ id, icon, re: new RegExp(`\\b(${words})s?\\b`) }));

/** { id, icon } for a title. `chosen` = the category somebody picked by hand; it always wins. */
export function categoryFor(title = '', chosen = null) {
  const text = plain(title);
  const guess = GUESSES.find((g) => g.re.test(text)) || { id: 'other', icon: 'other' };
  if (!byId[chosen] || chosen === guess.id) return { id: guess.id, icon: guess.icon };
  return { id: chosen, icon: byId[chosen].icon };
}
export const categoryOf = (e) => categoryFor(e.title, e.category).id;

/** What each category cost, biggest first. Payments aren't spending, so they don't count. */
export function byCategory(entries) {
  const sums = {};
  for (const e of entries) {
    if (e.type === 'payment') continue;
    const id = categoryOf(e);
    sums[id] ||= { id, label: categoryLabel(id), amount: 0, count: 0 };
    sums[id].amount += e.amount;
    sums[id].count += 1;
  }
  return Object.values(sums).sort((a, b) => b.amount - a.amount);
}

export function percentOf(amount, total) {
  const p = total > 0 ? (amount / total) * 100 : 0;
  return p > 0 && p < 1 ? '<1%' : `${Math.round(p)}%`;
}
