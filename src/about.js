// What Splitbox is, in words: shown under the bill on a first visit (About.jsx) and put in the page itself at
// build time (vite.config.js), for search engines and previews that don't run the app. Keep every claim true.

export const URL = 'https://splitbox.web.app/';
export const HEADLINE = 'Put it all on one bill.';
export const SUB = 'Write down who paid. We’ll work out who owes whom. No money moves here.';

export const INTRO = 'Splitbox is a free way to split expenses with friends. Use it for a trip, a shared flat or one long dinner.';

export const STEPS = [
  ['Start a trip', 'Name it and add who’s in. Then send your friends the link, and everyone sees the same bill.'],
  ['Add what people paid', 'Split it equally, by exact amounts, by percentage, or item by item.'],
  ['See who owes whom', 'Splitbox works out the payments that settle everything. Pay each other however you like, then mark it paid.'],
];

export const QUESTIONS = [
  ['Is it really free?', 'Yes, all of it. There’s no paid version and there are no ads.'],
  ['Do my friends need an account or an app?', 'No. They open your link in any browser, on a phone or a computer. If you like it, you can put it on your home screen like an app.'],
  ['Is it only for trips?', 'No. It works for rent and groceries with flatmates, office lunches, weekends away or a couple’s costs. Rent and other regular bills can repeat by themselves.'],
  ['Who can see our expenses?', 'Anyone with the link or code, and they can change them too, so only share it with your group. There’s also a view-only link for people who should just look.'],
  ['Does it work without internet?', 'Yes, once you’ve opened the trip on your phone. What you add is sent to the others when you’re back online.'],
  ['What if I get a new phone?', 'Open a trip’s link there and it’s all the same. Or sign in with Google, and your whole list of trips comes along. Signing in is optional.'],
  ['Can I move over from Splitwise?', 'Yes. Export your group there as a spreadsheet and open it here. It becomes a new trip with the same balances.'],
];

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');

/** The same words as plain HTML. React replaces it when the app starts. */
export const aboutHtml = () => `<div class="before-app"><h1>${esc(HEADLINE)}</h1><p>${esc(SUB)}</p>`
  + `<h2>How it works</h2><p>${esc(INTRO)}</p><ol>${STEPS.map(([t, d]) => `<li><h3>${esc(t)}</h3><p>${esc(d)}</p></li>`).join('')}</ol>`
  + `<h2>Good to know</h2>${QUESTIONS.map(([q, a]) => `<h3>${esc(q)}</h3><p>${esc(a)}</p>`).join('')}</div>`;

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
