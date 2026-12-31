import { useEffect } from 'react';
import { ChevronLeft } from 'lucide-react';
import { navigate } from '../router.js';
import { Brand, useStatusBar } from './HomeParts.jsx';
import '../home.css';

// Every line here must stay true: check it when something new is saved or another service is used
const PARTS = [
  ['The short version', ['Splitbox saves what you type into your trips, so your group can see it. There are no ads, and nothing is sold.']],
  ['Your trips', [
    'A trip’s name, the people’s names, and its expenses and payments are saved on Google’s servers (Firebase).',
    'Anyone with a trip’s link or code can open and change it. Anyone with its view-only link can see it. Trips aren’t listed anywhere, and search engines are told to leave them out.',
    'Deleted expenses stay in “Recently deleted”, so they can be put back.',
    'The people who run Splitbox could look a trip up in the database. They only do that to fix a problem.',
  ]],
  ['Without an account', ['Each device gets a random number, so the app can tell which changes were made on it. It isn’t linked to your name or email. Your list of trips stays on the device.']],
  ['If you sign in with Google', [
    'Google tells Splitbox your name, email address and profile picture link. They’re kept with your login. Splitbox never sees your password and can’t open anything else in your Google account.',
    'Your account also keeps your list of trips and who you are in each one. Only you can open that list.',
    'Your friends don’t see that you have an account, or your email address.',
  ]],
  ['Deleting it', ['Tap your initial on the home page, then “Delete account”. Your login and saved list are deleted right away. The trips stay, because they belong to everyone in them.']],
  ['Google’s part', ['Splitbox runs on Google Firebase. Google reCAPTCHA checks in the background that requests come from the real app, to keep robots out. Google’s own privacy policy covers both.']],
];

export default function Privacy() {
  useStatusBar();
  useEffect(() => {
    const before = document.title;
    document.title = 'Privacy · Splitbox';
    return () => { document.title = before; };
  }, []);
  return (
    <div className="home privacy-page">
      <div className="h-cover" />
      <div className="h-bar">
        <button className="h-brand h-back" onClick={() => navigate('/')} aria-label="Back to the home page"><ChevronLeft size={24} aria-hidden="true" /><Brand /></button>
      </div>
      <main>
        <h1>What’s saved, and who sees it</h1>
        {PARTS.map(([title, lines]) => (
          <section key={title}>
            <h2>{title}</h2>
            {lines.map((l) => <p key={l}>{l}</p>)}
          </section>
        ))}
        <p className="h-sub">Last changed on 31 December 2026.</p>
      </main>
    </div>
  );
}
