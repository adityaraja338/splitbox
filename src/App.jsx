import { usePath } from './router.js';
import { isConfigured } from './firebase.js';
import { HOW_PATH } from './about.js';
import Home from './components/Home.jsx';
import HowItWorks from './components/HowItWorks.jsx';
import Privacy from './components/Privacy.jsx';
import Trip from './components/Trip.jsx';
import { UpdateBanner } from './components/Pwa.jsx';
import { ConfirmHost } from './components/ui.jsx';

export default function App() {
  const path = usePath();
  if (!isConfigured) {
    return (
      <div className="page narrow">
        <div className="card">
          <h2>Firebase not configured</h2>
          <p className="muted">
            Copy <code>.env.example</code> to <code>.env</code> and fill in your Firebase web app config, then restart
            the dev server. See README.md.
          </p>
        </div>
      </div>
    );
  }
  // /t/CODE: the trip, editable. /v/ID: its read-only copy (view-only link). /new: start a trip
  // when this device already has some (then / lists those). /privacy: what's saved. /how-it-works
  const m = path.match(/^\/([tv])\/([A-Za-z0-9]+)\/?$/);
  const id = m?.[2].toUpperCase();
  return (
    <>
      {m ? <Trip key={m[1] + id} code={id} readOnly={m[1] === 'v'} /> : path === '/privacy' ? <Privacy /> : path.replace(/\/$/, '') === HOW_PATH ? <HowItWorks /> : <Home adding={path === '/new'} />}
      <UpdateBanner />
      <ConfirmHost />
    </>
  );
}
