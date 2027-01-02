import { plain } from './filter.js';

/**
 * "Your trips" on a computer: every trip is a small picture of its own, a place on a hill. Which one comes from its name, or else
 * from its code, so a trip looks the same on every visit and every device. Pure and unit-tested.
 */

// name, where it stands (% from the left), how high it is (px), and for what flies: how high above the hill.
// `more` is added on the newest trip's bill, which is twice as wide
const at = (list) => list.split(' ').map((s) => { const [name, x, h, up = 0] = s.split(':'); return { name, x: +x, h: +h, up: +up }; });
const scene = (things, more) => ({ things: at(things), more: at(more) });
export const SCENES = {
  palm: scene('palm:36:104 parasol:70:64', 'case_white:54:34 palm:86:76 parasol:12:54'),
  parasol: scene('parasol:42:84 palm:80:84', 'palm:16:92 case_mint:60:32'),
  pine: scene('pine:32:96 pine:58:68 house:82:46', 'pine:13:62'),
  tree: scene('tree:34:86 tree:62:58 pine:84:64', 'pine:14:60'),
  cab: scene('cab:42:66 pine:80:60', 'pine:90:44 tree:14:62'),
  plane: scene('plane:50:72:30 case_mint:20:32 case_white:84:32', 'palm:8:84 tree:94:56'),
  tower: scene('tower:36:108 plane:76:42:54', 'tree:60:48 pine:12:60'),
  hotel: scene('hotel:40:106 tree:74:58', 'palm:14:72 case_mint:56:32 tree:90:46'),
  house: scene('house:42:92 tree:82:58', 'pine:16:62 tree:66:46'),
  stand: scene('stand:42:88 tree:80:54', 'pine:14:54 parasol:63:54'),
  pizza: scene('stand:30:84 pizza:70:62:6', 'tree:90:60'),
};

// The first match wins, as with the spending categories (category.js)
const GUESSES = [
  ['pizza', 'pizza|dinner|lunch|party|birthday|restaurant|reunion|new year|diwali|christmas|holi|eid|food'],
  ['stand', 'coffee|chai|cafe|tea|snack|brunch|breakfast|market|grocery|groceries|office|team'],
  ['house', 'flat|flatmate|home|house|household|rent|room|roommate|apartment|pg|villa|farmhouse'],
  ['cab', 'road ?trip|road|drive|driving|ride|bike|car|taxi|cab|van'],
  ['palm', 'goa|kerala|varkala|gokarna|pondicherry|puducherry|andaman|lakshadweep|maldives|bali|phuket|thailand|krabi|sri lanka|hawaii|beach|island|coast|sea|surf'],
  ['pine', 'manali|shimla|himachal|kashmir|ladakh|leh|spiti|sikkim|darjeeling|munnar|ooty|coorg|uttarakhand|rishikesh|mussoorie|nainital|nepal|himalaya|switzerland|alp|hill|mountain|trek|hike|hiking|camp|camping|forest|snow|ski|skiing'],
  ['plane', 'flight|fly|abroad|europe|america|usa|world'],
  ['tower', 'japan|tokyo|dubai|singapore|london|paris|airport'],
  ['hotel', 'hotel|resort|staycation|conference|wedding|city|weekend'],
].map(([id, words]) => [id, new RegExp(`\\b(${words})(s|es)?\\b`)]);
// What fits any trip, when the name says nothing
const ANY = ['palm', 'plane', 'hotel', 'cab', 'parasol', 'tower', 'tree', 'pine'];
export const HUES = 5; // .hue-0 to .hue-4 in home.css

const number = (text, seed) => { let n = seed; for (const c of String(text)) n = Math.imul(n ^ c.charCodeAt(0), 16777619) >>> 0; return (n ^ (n >>> 15)) >>> 0; };

/** { scene, hue } for a trip. */
export function pictureOf({ code, name = '' }) {
  const guess = GUESSES.find(([, re]) => re.test(plain(name || '')));
  return { scene: guess ? guess[0] : ANY[number(code, 2166136261) % ANY.length], hue: number(code, 40503) % HUES };
}

/** How much lower the hill is at x% than in the middle; `high` = how high it is there. It's an ellipse 1.3 times as wide as the bill (home.css). */
export const hillDrop = (x, high) => 2 * high * (1 - Math.sqrt(1 - ((x - 50) / 65) ** 2));
