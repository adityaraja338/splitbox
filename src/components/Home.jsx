import { useLayoutEffect, useRef, useState } from 'react';
import { createTrip, tripExists } from '../api.js';
import { navigate } from '../router.js';
import { normalizeCode, viewIdFrom } from '../logic.js';
import { getRecent, forgetTrip, setSeen } from '../storage.js';
import { ChevronRight, Eye, X, Plus, Zap, WifiOff, ShieldCheck, ArrowRight, FileUp } from 'lucide-react';
import { CURRENCIES, colorFor } from './ui.jsx';
import ImportSheet from './ImportSheet.jsx';
import { InstallCard } from './Pwa.jsx';
import { Collapse } from './motion.jsx';

export default function Home() {
  const [name, setName] = useState('');
  const [currency, setCurrency] = useState('₹');
  const [people, setPeople] = useState(['', '']);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [code, setCode] = useState('');
  const [joinError, setJoinError] = useState('');
  const [importing, setImporting] = useState(false);
  const [recent, setRecent] = useState(getRecent);
  const focusRow = useRef(null);

  // Move focus synchronously after the row renders, so fast typing never lands in the previous field
  useLayoutEffect(() => {
    if (focusRow.current !== null) {
      document.querySelectorAll('.people-rows input')[focusRow.current]?.focus();
      focusRow.current = null;
    }
  });

  const setPersonAt = (i, v) => {
    const next = [...people];
    next[i] = v;
    setPeople(next);
  };
  const addPersonRow = () => {
    focusRow.current = people.length;
    setPeople([...people, '']);
  };
  const removePersonRow = (i) => setPeople(people.length > 1 ? people.filter((_, j) => j !== i) : ['']);

  async function onCreate(e) {
    e.preventDefault();
    setError('');
    const names = people.map((p) => p.trim()).filter(Boolean);
    if (!name.trim()) return setError('Give your trip a name');
    const lower = names.map((n) => n.toLowerCase());
    if (new Set(lower).size !== lower.length) return setError('Each person needs a different name');
    setBusy(true);
    try {
      const newCode = await createTrip({ name, currency, people: names });
      setSeen(newCode, 0); // a trip made here: whatever others add is new
      navigate(`/t/${newCode}`);
    } catch (err) {
      setError(
        /offline|unavailable|network/i.test(err.message || '')
          ? "Can't reach the server. Check your internet connection and try again."
          : err.message || 'Something went wrong',
      );
      setBusy(false);
    }
  }

  async function onJoin(e) {
    e.preventDefault();
    setJoinError('');
    const view = viewIdFrom(code);
    if (view) return navigate(`/v/${view}`);
    const c = normalizeCode(code);
    if (c.length < 6) return setJoinError('That code looks too short');
    setBusy(true);
    try {
      if (await tripExists(c)) navigate(`/t/${c}`);
      else setJoinError('No trip found with that code');
    } catch (err) {
      setJoinError(
        /offline|unavailable|network/i.test(err.message || '')
          ? "Can't reach the server. Check your internet connection and try again."
          : err.message || 'Could not look up that code',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page narrow">
      <header className="home-hero">
        <span className="brand-lockup">
          <img src="/icons/logo.webp" alt="" width="34" height="34" /> Splitbox{import.meta.env.MODE === 'staging' && ' Test'}
        </span>
        <h1>Split the trip,<br /><em>not the friendship.</em></h1>
        <p>Add expenses together, see who owes whom, settle up in a tap. Free, no sign-up: just share the link.</p>
        <div className="feature-row">
          <span className="feature-pill"><Zap size={13} /> Real-time</span>
          <span className="feature-pill"><WifiOff size={13} /> Works offline</span>
          <span className="feature-pill"><ShieldCheck size={13} /> No accounts</span>
        </div>
      </header>

      <form className="card" onSubmit={onJoin}>
        <h2>Open a trip</h2>
        <div className="join-row">
          <input
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="Trip code or link"
            autoCapitalize="characters"
            aria-label="Trip code"
          />
          <button className="btn" disabled={busy || !code.trim()}>Open</button>
        </div>
        <Collapse>{joinError && <p className="error">{joinError}</p>}</Collapse>
      </form>

      {recent.length > 0 && (
        <div className="card flush">
          <div className="card-head" style={{ padding: '16px 16px 4px' }}><h2>Your recent trips</h2></div>
          <ul className="list">
            {recent.map((t) => (
              <li key={t.code} className="list-item clickable" onClick={() => navigate(`/${t.view ? 'v' : 't'}/${t.code}`)}>
                <span className="trip-tile" style={{ background: colorFor(t.code) }} aria-hidden="true">
                  {(t.name || '?').trim()[0]?.toUpperCase()}
                </span>
                <div className="grow">
                  <div className="title-line ellipsis">{t.name}</div>
                  {t.view
                    ? <div className="sub-line view-tag"><Eye size={13} aria-hidden="true" /> View only</div>
                    : <div className="sub-line mono">{t.code}</div>}
                </div>
                <button
                  className="icon-btn"
                  title="Remove from this list"
                  aria-label={`Remove ${t.name} from recent trips`}
                  onClick={(e) => {
                    e.stopPropagation();
                    forgetTrip(t.code);
                    setRecent(getRecent());
                  }}
                >
                  <X size={18} />
                </button>
                <ChevronRight size={18} className="muted" aria-hidden="true" />
              </li>
            ))}
          </ul>
        </div>
      )}

      <form className="card" onSubmit={onCreate}>
        <h2>Start a new trip</h2>
        <label className="field">
          <span>Trip or group name</span>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Goa 2026" maxLength={80} />
        </label>
        <label className="field">
          <span>Currency</span>
          <select value={currency} onChange={(e) => setCurrency(e.target.value)}>
            {CURRENCIES.map(([sym, label]) => <option key={label} value={sym}>{label}</option>)}
          </select>
        </label>
        <div className="field">
          <span>Who's going? <span className="muted small">(you can add more later)</span></span>
          <ul className="people-rows">
            {people.map((p, i) => (
              <li key={i}>
                <span className="row-num" aria-hidden="true">{i + 1}</span>
                <input
                  value={p}
                  onChange={(e) => setPersonAt(i, e.target.value)}
                  onKeyDown={(e) => {
                    // Enter adds the next person instead of submitting the form
                    if (e.key === 'Enter' && p.trim()) {
                      e.preventDefault();
                      if (i === people.length - 1) addPersonRow();
                      else document.querySelectorAll('.people-rows input')[i + 1]?.focus();
                    }
                  }}
                  placeholder={i === 0 ? 'Your name' : `Friend ${i}`}
                  maxLength={40}
                  aria-label={i === 0 ? 'Your name' : `Person ${i + 1}`}
                />
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => removePersonRow(i)}
                  aria-label={`Remove person ${i + 1}`}
                  title="Remove"
                >
                  <X size={18} />
                </button>
              </li>
            ))}
          </ul>
          <button type="button" className="link-btn add-row" onClick={addPersonRow}><Plus size={16} /> Add person</button>
        </div>
        <Collapse>{error && <p className="error">{error}</p>}</Collapse>
        <button className="btn primary block" disabled={busy}>{busy ? 'Creating…' : <>Create trip <ArrowRight size={18} /></>}</button>
        <button type="button" className="link-btn import-link" onClick={() => setImporting(true)}><FileUp size={16} /> Import a group from Splitwise</button>
      </form>

      {/* Last: the browser offers installing a moment after load, which would push the forms down */}
      <InstallCard />
      {importing && <ImportSheet onClose={() => setImporting(false)} />}
    </div>
  );
}
