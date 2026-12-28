import { useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, FileUp } from 'lucide-react';
import { importTrip } from '../api.js';
import { formatMoney, isSettled } from '../logic.js';
import { navigate } from '../router.js';
import { setSeen } from '../storage.js';
import { groupName, planImport, readSplitwise, symbolOf } from '../splitwise.js';
import { Avatar, Modal, setTripPeople } from './ui.jsx';
import { Collapse } from './motion.jsx';

// Android greys out files whose type isn't listed, and phones disagree on what a .csv is
const TYPES = '.csv,text/csv,text/comma-separated-values,application/csv,application/vnd.ms-excel,text/plain';
const day = (d) => new Date(`${d}T00:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
const many = (n, one, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;

/** Home page: make a trip from a group exported from Splitwise. Shows what it found before adding anything. */
export default function ImportSheet({ onClose }) {
  const input = useRef(null);
  const [file, setFile] = useState(null); // { read, plans: { currency: plan } }
  const [currency, setCurrency] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function choose(e) {
    const picked = e.target.files[0];
    e.target.value = ''; // so the same file can be chosen again
    if (!picked) return;
    setError('');
    let read;
    try {
      read = picked.size > 5e6 ? { error: 'This file is too big to be a Splitwise export.' } : readSplitwise(await picked.text());
    } catch {
      read = { error: "Couldn't open this file. Try choosing it again." };
    }
    if (read.error) {
      setFile(null);
      setError(read.error);
      return;
    }
    setTripPeople(read.people); // same colours here as in the trip
    setFile({ read, plans: Object.fromEntries(read.currencies.map((c) => [c, planImport(read, c)])) });
    setCurrency(read.currencies[0]);
    setName(groupName(picked.name));
  }

  async function run() {
    if (!name.trim()) return setError('Give your trip a name');
    setError('');
    setBusy(true);
    try {
      const code = await importTrip({ name, currency: symbolOf(currency), people: file.read.people }, plan.entries);
      setSeen(code, 0); // made here: whatever others add is new
      navigate(`/t/${code}`);
    } catch (err) {
      setError(/offline|unavailable|network/i.test(err.message || '')
        ? "Can't reach the server. Check your internet connection and try again."
        : `Couldn't bring the group over: ${err.message}`);
      setBusy(false);
    }
    return undefined;
  }

  const plan = file?.plans[currency];
  const symbol = symbolOf(currency);
  const notes = !plan ? [] : [
    plan.older && `Long history: ${many(plan.older.count, 'entry', 'entries')} from before ${day(plan.older.before)} become one opening balance.`,
    plan.refunds > 0 && `${many(plan.refunds, 'refund')} will show as payments.`,
    plan.skipped > 0 && `${many(plan.skipped, 'expense')} that changed nobody's balance ${plan.skipped === 1 ? 'is' : 'are'} left out.`,
    file.read.currencies.length > 1 && 'A trip has one currency. Import the file again to make a trip for another one.',
  ].filter(Boolean);

  return (
    <Modal
      title="Import from Splitwise"
      onClose={onClose}
      className="import-sheet"
      footer={plan && (
        <>
          <span className="grow" />
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="button" className="btn primary" onClick={run} disabled={busy || !plan.entries.length}>{busy ? 'Importing…' : 'Import'}</button>
        </>
      )}
    >
      <input ref={input} type="file" accept={TYPES} onChange={choose} hidden aria-label="Splitwise file" />
      <Collapse>
        {!file && (
          <div>
            <ol className="import-steps">
              <li>
                <b>Get the file from Splitwise.</b> In the app, open the group, swipe the row of buttons to the end and tap <b>Export</b>.
                On splitwise.com, open the group's settings and choose <b>Export as spreadsheet</b>.
              </li>
              <li><b>Choose it here.</b> You'll see what's in it before anything is added.</li>
            </ol>
            <button type="button" className="btn primary block" onClick={() => input.current.click()}><FileUp size={18} /> Choose file</button>
            <p className="muted small import-foot">Splitwise isn't changed. It makes a new trip here, which you can then share.</p>
          </div>
        )}
      </Collapse>
      <Collapse>
        {plan && (
          <div>
            <label className="field">
              <span>Trip or group name</span>
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Goa 2026" maxLength={80} />
            </label>
            {file.read.currencies.length > 1 && (
              <div className="field">
                <span>Currency</span>
                <div className="chip-row chip-wrap import-currencies" role="radiogroup" aria-label="Currency">
                  {file.read.currencies.map((c) => (
                    <button type="button" key={c} role="radio" aria-checked={c === currency} className={`person-chip ${c === currency ? 'active' : ''}`} onClick={() => setCurrency(c)}>
                      {c || 'None'} <span className="muted">{file.plans[c].expenses + file.plans[c].payments}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
            <div className="import-found">
              <span className="strong">{many(plan.expenses, 'expense')}{plan.payments > 0 && ` and ${many(plan.payments, 'payment')}`}</span>
              <span className="muted small">{day(plan.from)}{plan.to !== plan.from && ` – ${day(plan.to)}`}</span>
            </div>
            <ul className="list import-people">
              {file.read.people.map((p) => {
                const b = plan.balances[p.id];
                return (
                  <li key={p.id}>
                    <Avatar person={p} size={32} />
                    <span className="grow strong ellipsis">{p.name}</span>
                    {isSettled(b)
                      ? <span className="muted small">settled</span>
                      : <span className={`import-bal ${b > 0 ? 'pos' : 'neg'}`}><span className="small">{b > 0 ? 'gets back' : 'owes'}</span> {formatMoney(Math.abs(b), symbol)}</span>}
                  </li>
                );
              })}
            </ul>
            {plan.matches && <p className="import-check pos small"><CheckCircle2 size={16} aria-hidden="true" /> Matches the balances in Splitwise</p>}
            {plan.matches === false && <p className="import-check neg small"><AlertCircle size={16} aria-hidden="true" /> These don't match the totals in the file. Compare them with Splitwise before you go on.</p>}
            {notes.map((n) => <p key={n} className="muted small import-note">{n}</p>)}
            <button type="button" className="link-btn import-again" disabled={busy} onClick={() => input.current.click()}>Choose another file</button>
          </div>
        )}
      </Collapse>
      <Collapse>{error && <p className="error import-error" role="alert">{error}</p>}</Collapse>
    </Modal>
  );
}
