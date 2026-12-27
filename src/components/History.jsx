import { useEffect, useRef, useState } from 'react';
import { ArrowRight, ChevronDown, RotateCcw } from 'lucide-react';
import { updateEntry, watchHistory } from '../api.js';
import { canRestore } from '../logic.js';
import { POT } from '../pot.js';
import { changes, restored, sameContent } from '../history.js';
import { AuditLine, askConfirm } from './ui.jsx';
import { Collapse } from './motion.jsx';

const when = (t) => (t?.toDate?.() ?? new Date()).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

/**
 * "Added by …" and, once an entry has been edited, everything that changed with a way back.
 * Restoring is an edit too, so it's recorded and can itself be undone from here.
 */
export default function History({ code, entry, people, allPeople, me, currency, onClose, flash }) {
  const [open, setOpen] = useState(false);
  const [list, setList] = useState(null); // null = loading
  const [error, setError] = useState(false);
  const panel = useRef(null);
  const everyone = allPeople || people;
  const nameOf = (id) => [...everyone, POT].find((p) => p.id === id)?.name || 'Someone';
  const ms = (t) => t?.toMillis?.() ?? 0;
  const edited = ms(entry.updatedAt) > ms(entry.createdAt);

  // Only fetched when somebody looks
  useEffect(() => {
    if (!open) return undefined;
    setError(false);
    return watchHistory(code, entry.id, setList, () => setError(true));
  }, [open, code, entry.id]);

  // It opens at the very end of the form, below the fold: bring it into view once it has unfolded
  const loaded = open && list !== null;
  useEffect(() => {
    if (!loaded) return undefined;
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const t = setTimeout(() => panel.current?.scrollIntoView({ block: 'nearest', behavior: calm ? 'auto' : 'smooth' }), 250);
    return () => clearTimeout(t);
  }, [loaded]);

  async function restore(h) {
    const version = restored(entry.type, h.before);
    if (!canRestore(version, people)) return flash('That version includes someone who was removed. Bring them back on the People tab first');
    const lines = changes(entry.type, entry, version, { nameOf, currency });
    const ok = await askConfirm({
      title: 'Go back to this version?',
      body: `${lines.map((l) => `${l.label}: ${l.to}`).join(' · ')}. Balances update for everyone. You can undo this from the history.`,
      confirmLabel: 'Restore',
    });
    if (!ok) return undefined;
    updateEntry(code, entry, version, me).catch((e) => flash(`Failed: ${e.message}`));
    flash('Earlier version restored');
    return onClose();
  }

  return (
    <div className="history" ref={panel}>
      <AuditLine entry={entry} people={everyone} />
      {edited && (
        <button type="button" className={`link-btn small history-btn ${open ? 'open' : ''}`} aria-expanded={open} onClick={() => setOpen(!open)}>
          Edit history <ChevronDown size={15} aria-hidden="true" />
        </button>
      )}
      <Collapse>
        {open && (error ? <p className="error">Couldn't load the history.</p> : list && (
          list.length === 0 ? (
            <p className="muted small history-none">No earlier versions. Edits made before this feature existed weren't recorded.</p>
          ) : (
            <ul className="history-list">
              {list.map((h) => {
                const lines = changes(entry.type, h.before, h.after, { nameOf, currency });
                return (
                  <li key={h.id}>
                    <div className="history-head">
                      <span className="muted small"><strong>{h.by ? nameOf(h.by) : 'Someone'}</strong> · {when(h.at)}</span>
                      {!sameContent(entry.type, entry, h.before) && (
                        <button type="button" className="link-btn small" onClick={() => restore(h)}><RotateCcw size={13} /> Restore</button>
                      )}
                    </div>
                    {lines.map((l) => (
                      <div key={l.label} className="history-line">
                        <span className="muted">{l.label}</span>
                        <span><s>{l.from}</s> <ArrowRight size={12} aria-label="changed to" /> <b>{l.to}</b></span>
                      </div>
                    ))}
                    {!lines.length && <div className="history-line muted">Small change to the split</div>}
                  </li>
                );
              })}
            </ul>
          )
        ))}
      </Collapse>
    </div>
  );
}
