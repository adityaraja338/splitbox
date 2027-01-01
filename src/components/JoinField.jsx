import { useEffect, useRef, useState } from 'react';
import { findTrip, loadAhead, prepareTrip } from '../api.js';
import { joinProblem, normalizeCode, unreachable, viewIdFrom } from '../logic.js';
import { navigate } from '../router.js';
import { liftOff, loadPlane } from '../takeoff.js';
import { Collapse } from './motion.jsx';

const SLOW = 3000; // say that it's still looking

/**
 * Open a trip someone shared: its code, or a pasted link. While it's looked up the button is a loader; on phones the whole field
 * is a runway, like the Start button, and the plane lifts off as the trip opens (takeoff.js).
 * What went wrong is said above the field: below it, a phone's keyboard would cover it.
 */
export default function JoinField() {
  const field = useRef(null);
  const here = useRef(true);
  const [code, setCode] = useState('');
  const runway = useRef(null);
  const [plane, setPlane] = useState(null); // its picture
  const typed = Boolean(code);
  useEffect(() => { if (typed && !plane) loadPlane().then(setPlane); }, [typed]);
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
    const since = Date.now();
    try {
      if (await findTrip(c)) {
        await prepareTrip(c);
        const ahead = loadAhead(c);
        await liftOff(runway.current, since);
        setTimeout(ahead.stop, 1000);
        if (!here.current) return undefined; // they went elsewhere meanwhile
        ahead.ready();
        navigate(`/t/${c}`);
        return undefined; // the loader stays until the trip is there
      }
      setError(joinProblem(c, true));
    } catch (err) {
      setError(unreachable(err)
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
        {plane && <span className="join-run" aria-hidden="true"><img className="h-plane" ref={runway} src={plane} alt="" />Opening…</span>}
      </div>
    </form>
  );
}
