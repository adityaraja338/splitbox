// What Splitbox is, in words: shown on the home page and on /how-it-works (HowItWorks.jsx), and put in those pages
// themselves at build time (vite.config.js), for search engines and previews that don't run the app. Keep every claim true.

export const URL = 'https://splitbox.web.app/';
export const TITLE = 'Split expenses with friends, free and no sign-up | Splitbox'; // same as index.html
export const HOW_PATH = '/how-it-works';
export const HOW_TITLE = 'How it works: split expenses in three steps | Splitbox';
export const HOW_DESCRIPTION = 'Start a trip, add what people paid, and see who owes whom. How Splitbox works, who can see your expenses, and moving over from Splitwise.';
export const HEADLINE = 'Put it all on one bill.';
export const SUB = 'See who paid, and who owes whom.';

export const INTRO = 'Splitbox is a free way to split expenses with friends. Use it for a trip, a shared flat or one long dinner.';

export const STEPS = [
  ['Start a trip', 'Name it and add who’s in. Then send your friends the link, and everyone sees the same bill.'],
  ['Add what people paid', 'Split it equally, by exact amounts, by percentage, or item by item.'],
  ['See who owes whom', 'Splitbox works out the payments that settle everything. Pay each other however you like, then mark it paid.'],
];

/** `login`: this site has Google login; otherwise it isn't mentioned. */
export const questions = (login) => [
  ['Is it really free?', 'Yes, all of it. There’s no paid version and there are no ads.'],
  ['Do my friends need an account or an app?', 'No. They open your link in any browser, on a phone or a computer. If you like it, you can put it on your home screen like an app.'],
  ['Is it only for trips?', 'No. It works for rent and groceries with flatmates, office lunches, weekends away or a couple’s costs. Rent and other regular bills can repeat by themselves.'],
  ['Who can see our expenses?', 'Anyone with the link or code, and they can change them too, so only share it with your group. There’s also a view-only link for people who should just look.'],
  ['Does it work without internet?', 'Yes, once you’ve opened the trip on your phone. What you add is sent to the others when you’re back online.'],
  ['What if I get a new phone?', 'Open a trip’s link there and it’s all the same.' + (login ? ' Or sign in with Google, and your whole list of trips comes along. Signing in is optional.' : '')],
  ['Can I move over from Splitwise?', 'Yes. Export your group there as a spreadsheet and open it here. It becomes a new trip with the same balances.'],
];

/**
 * The privacy page (Privacy.jsx). Every line must stay true: check it when something new is saved or another service is used.
 * `login`: this site has Google login. Without it, nothing may mention signing in.
 */
export const privacyParts = (login) => [
  ['The short version', ['Splitbox saves what you type into your trips, so your group can see it. There are no ads, and nothing is sold.']],
  ['Your trips', [
    'A trip’s name, the people’s names, and its expenses and payments are saved on Google’s servers (Firebase).',
    'Anyone with a trip’s link or code can open and change it. Anyone with its view-only link can see it. Trips aren’t listed anywhere, and search engines are told to leave them out.',
    'Deleted expenses stay in “Recently deleted”, so they can be put back.',
    'The people who run Splitbox could look a trip up in the database. They only do that to fix a problem.',
  ]],
  [login ? 'Without an account' : 'Your device', ['Each device gets a random number, so the app can tell which changes were made on it. It isn’t linked to your name or email. Your list of trips stays on the device.']],
  login && ['If you sign in with Google', [
    'Google tells Splitbox your name, email address and profile picture link. They’re kept with your login. Splitbox never sees your password and can’t open anything else in your Google account.',
    'Your account also keeps your list of trips and who you are in each one. Only you can open that list.',
    'Your friends don’t see that you have an account, or your email address.',
  ]],
  login && ['Deleting it', ['Tap your initial on the home page, then “Delete account”. Your login and saved list are deleted right away. The trips stay, because they belong to everyone in them.']],
  ['Google’s part', ['Splitbox runs on Google Firebase. Google reCAPTCHA checks in the background that requests come from the real app, to keep robots out. Google’s own privacy policy covers both.']],
].filter(Boolean);

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');

/** The same words as plain HTML, for each page. React replaces them when the app starts. */
export const homeHtml = () => `<div class="before-app"><h1>${esc(HEADLINE)}</h1><p>${esc(SUB)}</p><p>${esc(INTRO)}</p><p><a href="${HOW_PATH}">How it works</a></p></div>`;
export const howHtml = (login) => `<div class="before-app"><h1>How it works</h1><p>${esc(INTRO)}</p>`
  + `<ol>${STEPS.map(([t, d]) => `<li><h2>${esc(t)}</h2><p>${esc(d)}</p></li>`).join('')}</ol>`
  + `<h2>Good to know</h2>${questions(login).map(([q, a]) => `<h3>${esc(q)}</h3><p>${esc(a)}</p>`).join('')}<p><a href="/">Start a trip</a></p></div>`;

/** index.html, as built, turned into the page for /how-it-works: its own words, title and address. */
export function howPage(html, login) {
  const swap = (from, to) => { if (!html.includes(from)) throw new Error(`index.html has no ${from.slice(0, 60)}`); html = html.replace(from, () => to); };
  const description = html.match(/name="description" content="([^"]+)"/)[0];
  swap(homeHtml(), howHtml(login));
  swap(TITLE, HOW_TITLE);
  swap(description, `name="description" content="${HOW_DESCRIPTION}"`);
  swap(`rel="canonical" href="${URL}"`, `rel="canonical" href="${URL.slice(0, -1)}${HOW_PATH}"`);
  return html;
}

/** Tells search engines the site's name and that it's a free app. */
export const aboutData = (description) => JSON.stringify({
  '@context': 'https://schema.org',
  '@graph': [
    { '@type': 'WebSite', name: 'Splitbox', url: URL },
    {
      '@type': 'WebApplication', name: 'Splitbox', url: URL, description, applicationCategory: 'FinanceApplication', operatingSystem: 'Any',
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
    },
  ],
});
