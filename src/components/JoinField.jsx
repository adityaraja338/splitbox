import { useEffect, useRef, useState } from 'react';
import { findTrip, prepareTrip } from '../api.js';
import { joinProblem, normalizeCode, viewIdFrom } from '../logic.js';
import { navigate } from '../router.js';
import { Collapse } from './motion.jsx';

const SLOW = 3000; // say that it's still looking

/**
 * Open a trip someone shared: its code, or a pasted link. The button turns into a loader while it's looked up.
 * What went wrong is said above the field: below it, a phone's keyboard would cover it.
 */
export default function JoinField() {
  const field = useRef(null);
  const here = useRef(true);
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [slow, setSlow] = useState(false);
  useEffect(() => { here.current = true; return () => { here.current = false; }; }, []);
  useEffect(() => {
    if (!busy) return undefined;
    const t = setTimeout(() => setSlow(true), SLOW);
    return () => { clearTimeout(t); setSlow(false); };
  }, [busy]);

  async function open(e) {
    e.preventDefault();
    if (busy || !code.trim()) return undefined;
    setError('');
    const view = viewIdFrom(code);
    if (view) return navigate(`/v/${view}`);
    field.current.focus(); // a tap on the button would close the keyboard, and they may have to correct it
    const c = normalizeCode(code);
    const wrong = joinProblem(c);
    if (wrong) return setError(wrong);
    setBusy(true);
    try {
      if (await findTrip(c)) {
        await prepareTrip(c);
        if (here.current) navigate(`/t/${c}`); // not if they went elsewhere meanwhile
        return undefined; // the loader stays until the trip is there
      }
      setError(joinProblem(c, true));
    } catch (err) {
      setError(/offline|unavailable|network/i.test(`${err.code} ${err.message}`)
        ? "Can't reach the server. Check your internet."
        : "That didn't work. Try again in a moment.");
    }
    setBusy(false);
    return undefined;
  }

  return (
    <form className={`join ${busy ? 'busy' : ''}`} onSubmit={open}>
      <Collapse>{error && <p className="join-error" id="join-error" role="alert">{error}</p>}</Collapse>
      <Collapse>{slow && <p className="join-slow" role="status">Slow connection. Still looking…</p>}</Collapse>
      <div className={`join-row ${code ? 'typed' : ''}`}>
        <input
          ref={field}
          value={code}
          readOnly={busy} // not disabled: that would close the keyboard
          onChange={(e) => { setCode(e.target.value); setError(''); }}
          placeholder="Enter a trip code"
          autoCapitalize="characters"
          autoCorrect="off"
          spellCheck={false}
          autoComplete="off"
          enterKeyHint="go"
          aria-label="Trip code or link"
          aria-invalid={Boolean(error)}
          aria-describedby={error ? 'join-error' : undefined}
        />
        <button className="join-go" disabled={!code.trim()} aria-busy={busy} aria-label={busy ? 'Looking for the trip' : undefined}><span>Open</span><i aria-hidden="true" /></button>
      </div>
    </form>
  );
}
