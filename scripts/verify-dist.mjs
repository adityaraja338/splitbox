// Deploy guard: refuse to ship a build that points at the local emulator, or at another project than it's deployed to.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const dir = 'dist/assets';
const wanted = process.env.GCLOUD_PROJECT || 'splitter-61a04';
const code = readdirSync(dir).filter((f) => f.endsWith('.js')).map((f) => readFileSync(join(dir, f), 'utf8')).join('\n');
const fail = (...lines) => { console.error(`\n✖ ${lines.join('\n  ')}\n`); process.exit(1); };

if (/VITE_USE_EMULATOR:[`"]true/.test(code)) {
  fail('Build is configured for the Firestore emulator.', 'Remove .env.local (or set VITE_USE_EMULATOR=false) and deploy again.');
}
// src/firebase.js: the project from the environment, or else the live one
const found = code.match(/VITE_FIREBASE_PROJECT_ID:[`"']([\w-]+)[`"']/)?.[1] || 'splitter-61a04';
if (found !== wanted) fail(`This build uses the Firebase project "${found}", but it's being deployed to "${wanted}".`, 'Check .env.staging, or any VITE_FIREBASE_* you have set.');
// The words search engines read (src/about.js), and the files they ask for
const page = readFileSync('dist/index.html', 'utf8');
const how = readFileSync('dist/how-it-works.html', 'utf8');
if (!page.includes('href="/how-it-works"') || !how.includes('<h1>How it works</h1>') || !how.includes('splitbox.web.app/how-it-works') || !page.includes('application/ld+json')) fail('dist/index.html or how-it-works.html is missing the text for search engines (vite.config.js).');
if ((wanted === 'splitter-61a04') === page.includes('noindex') || page.includes('noindex') !== how.includes('noindex')) fail('Only the test site may be hidden from search engines (vite.config.js).');
if (!page.includes('google-site-verification')) fail('dist/index.html is missing the Google Search Console tag (index.html).');
if (/sign in with Google/.test(page + how) !== code.includes('.apps.googleusercontent.com')) fail('The pages must mention signing in with Google exactly when this build has it (VITE_GOOGLE_CLIENT_ID, in .env.production or .env.staging).');
for (const f of ['robots.txt', 'sitemap.xml']) readFileSync(join('dist', f));
console.log(`✔ dist uses the Firebase project ${wanted}`);
