import { useState } from 'react';
import { updateEntry } from '../api.js';
import { POT, POT_ID } from '../pot.js';
import { recordPayment, deleteWithUndo } from '../settle.jsx';
import { parseAmount, toInput } from '../logic.js';
import { ArrowDown, Trash2 } from 'lucide-react';
import { Modal, Avatar, askConfirm } from './ui.jsx';
import { Collapse } from './motion.jsx';
import History from './History.jsx';
import { sameContent } from '../history.js';

const today = () => new Date().toLocaleDateString('en-CA'); // yyyy-mm-dd in local time

export default function PaymentForm({ code, people, allPeople, me, currency, entry, preset, onClose, flash, pot }) {
  const isEdit = Boolean(entry);
  const init = entry || preset || {};
  const [from, setFrom] = useState(init.from || me || people[0]?.id || '');
  const [to, setTo] = useState(init.to || people.find((p) => p.id !== (init.from || me))?.id || '');
  const [amountStr, setAmountStr] = useState(init.amount ? toInput(init.amount) : '');
  const [date, setDate] = useState(entry?.date || today());
  const [note, setNote] = useState(entry?.note || '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const withPot = pot ? [...people, POT] : people;
  const forPot = from === POT_ID || to === POT_ID;

  async function save(e) {
    e.preventDefault();
    const amount = parseAmount(amountStr);
    if (!from || !to) return setError('Choose both people');
    if (from === to) return setError('Pick two different people');
    if (!(amount > 0)) return setError('Enter a valid amount');
    setBusy(true);
    const data = { type: 'payment', from, to, amount, date, note: note.trim() };
    if (isEdit && sameContent('payment', entry, data)) return onClose(); // nothing to save or record
    try {
      if (isEdit) {
        updateEntry(code, entry, data, me).catch((er) => flash(`Failed to save: ${er.message}`));
        flash('Payment updated');
      } else recordPayment({ code, payment: data, me, flash });
      onClose();
    } catch (er) {
      setError(er.message);
      setBusy(false);
    }
  }

  async function remove() {
    const ok = await askConfirm({
      title: 'Delete this payment?',
      body: 'It will move to Recently deleted, where anyone in the trip can restore it.',
      confirmLabel: 'Delete',
      tone: 'danger',
    });
    if (!ok) return;
    deleteWithUndo({ code, entry, me, flash });
    onClose();
  }

  const footer = (
    <>
      {isEdit && <button type="button" className="btn danger" onClick={remove}><Trash2 size={16} /> Delete</button>}
      <span className="grow" />
      <button type="button" className="btn" onClick={onClose}>Cancel</button>
      <button type="submit" form="payment-form" className="btn primary" disabled={busy}>{isEdit ? 'Save' : 'Record payment'}</button>
    </>
  );

  return (
    <Modal title={isEdit ? 'Edit payment' : 'Record a payment'} onClose={onClose} footer={footer}>
      <form id="payment-form" onSubmit={save}>
        <div className="amount-hero">
          <div className="money-input">
            {currency && <span className="prefix">{currency.trim()}</span>}
            <input value={amountStr} onChange={(e) => setAmountStr(e.target.value)} inputMode="decimal" placeholder="0" aria-label="Amount" />
          </div>
        </div>
        <div className="pay-route">
          <div className="field">
            <span>From</span>
            <PersonChips people={withPot} me={me} value={from} onChange={setFrom} label="From" kind="from" />
          </div>
          <div className="route-arrow" aria-hidden="true"><ArrowDown size={18} /></div>
          <div className="field">
            <span>To</span>
            <PersonChips people={withPot} me={me} value={to} onChange={setTo} label="To" kind="to" />
          </div>
        </div>
        <label className="field">
          <span>Date</span>
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
        <label className="field">
          <span>Note <span className="muted small">(optional)</span></span>
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="via UPI" maxLength={100} />
        </label>
        <Collapse>{error && <p className="error">{error}</p>}</Collapse>
        <p className="muted small">{forPot ? 'Money going into or out of the common pot.' : 'Use this when someone pays back money they owe (cash, UPI, bank transfer…).'}</p>
        {isEdit && (
          <History code={code} entry={entry} people={people} allPeople={allPeople} me={me} currency={currency} onClose={onClose} flash={flash} />
        )}
      </form>
    </Modal>
  );
}

function PersonChips({ people, me, value, onChange, label, kind }) {
  return (
    <div className="chip-row" role="radiogroup" aria-label={label}>
      {people.map((p) => (
        <button
          type="button"
          key={p.id}
          role="radio"
          aria-checked={value === p.id}
          data-name={p.name}
          className={`person-chip ${kind}-chip ${value === p.id ? 'active' : ''}`}
          onClick={() => onChange(p.id)}
        >
          <Avatar person={p} size={28} />
          <span>{p.name}{p.id === me && <span className="you"> (you)</span>}</span>
        </button>
      ))}
    </div>
  );
}
