import { useState } from 'react';
import { tripExists } from '../api.js';
import { normalizeCode, viewIdFrom } from '../logic.js';
import { navigate } from '../router.js';
import { Collapse } from './motion.jsx';

/** Open a trip someone shared: its code, or a pasted link. */
export default function JoinField({ hint = 'Got a code from a friend?' }) {
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function open(e) {
    e.preventDefault();
    setError('');
    const view = viewIdFrom(code);
    if (view) return navigate(`/v/${view}`);
    const c = normalizeCode(code);
    if (c.length < 6) return setError('That code is too short. Check it and try again.');
    setBusy(true);
    try {
      if (await tripExists(c)) navigate(`/t/${c}`);
      else setError('No trip has that code. Check it and try again.');
    } catch (err) {
      setError(/offline|unavailable|network/i.test(err.message || '')
        ? "Can't reach the server. Check your internet connection and try again."
        : err.message || 'Could not look up that code');
    } finally {
      setBusy(false);
    }
    return undefined;
  }

  return (
    <form className="join" onSubmit={open}>
      <div className={`join-row ${code ? 'typed' : ''}`}>
        <input
          value={code}
          onChange={(e) => setCode(e.target.value)}
          placeholder={hint}
          autoCapitalize="characters"
          autoComplete="off"
          aria-label="Trip code or link"
        />
        <button disabled={busy || !code.trim()}>Open</button>
      </div>
      <Collapse>{error && <p className="join-error" role="alert">{error}</p>}</Collapse>
    </form>
  );
}
