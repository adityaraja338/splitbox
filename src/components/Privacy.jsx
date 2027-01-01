import { ChevronLeft } from 'lucide-react';
import { back } from '../router.js';
import { Brand, useStatusBar, useTitle } from './HomeParts.jsx';
import { privacyParts } from '../about.js';
import { GOOGLE_CLIENT_ID } from '../firebase.js';
import '../home.css';

const PARTS = privacyParts(Boolean(GOOGLE_CLIENT_ID));

export default function Privacy() {
  useStatusBar();
  useTitle('Privacy · Splitbox');
  return (
    <div className="home privacy-page">
      <div className="h-cover" />
      <div className="h-bar">
        <button className="h-brand h-back" onClick={back} aria-label="Back"><ChevronLeft size={24} aria-hidden="true" /><Brand /></button>
      </div>
      <main>
        <h1>What’s saved, and who sees it</h1>
        {PARTS.map(([title, lines]) => (
          <section key={title}>
            <h2>{title}</h2>
            {lines.map((l) => <p key={l}>{l}</p>)}
          </section>
        ))}
        <p className="h-sub">Last changed on 1 January 2027.</p>
      </main>
    </div>
  );
}
