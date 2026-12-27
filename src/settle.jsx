import { ArrowRight } from 'lucide-react';
import { addEntry, deleteEntry, restoreEntry, newEntryId } from './api.js';
import { formatMoney } from './logic.js';
import { POT_ID } from './pot.js';
import { Avatar, askConfirm } from './components/ui.jsx';

const failed = (flash) => (e) => flash(`Failed: ${e.message}`);

/** Save a new payment and offer Undo. Doesn't wait for the server, so it works offline too. */
export function recordPayment({ code, payment, me, flash }) {
  const id = newEntryId(code);
  addEntry(code, { type: 'payment', ...payment, createdBy: me || null }, id).catch(failed(flash));
  flash('Payment recorded', {
    undo: () => {
      deleteEntry(code, id, me).catch(failed(flash));
      flash('Payment undone');
    },
  });
}

/** Delete an expense or payment and offer Undo. */
export function deleteWithUndo({ code, entry, me, flash }) {
  const what = entry.type === 'payment' ? 'Payment' : 'Expense';
  deleteEntry(code, entry.id, me).catch(failed(flash));
  flash(`${what} deleted`, {
    undo: () => {
      restoreEntry(code, entry.id, me).catch(failed(flash));
      flash(`${what} restored`);
    },
  });
}

/**
 * Ask for confirmation, then record that `s.from` paid `s.to` `s.amount`. Returns true if recorded.
 * from/to/me can be shared balances (shared.js); a payment is always between two people, so it's
 * recorded for `person` (who's holding the phone) or else the first of them.
 */
export async function markPaid({ code, s, me, person = me, byId, currency, flash }) {
  const called = (id) => (id === me ? 'you' : id === POT_ID ? 'the pot' : byId[id]?.name);
  const from = called(s.from);
  const to = called(s.to);
  const ok = await askConfirm({
    title: 'Record this payment?',
    confirmLabel: 'Record payment',
    body: (
      <>
        <div className="confirm-pay" aria-hidden="true">
          <Avatar person={byId[s.from]} size={44} />
          <ArrowRight size={20} className="muted" />
          <Avatar person={byId[s.to]} size={44} />
        </div>
        <span className="amount">{formatMoney(s.amount, currency)}</span>
        <p className="center">
          {from[0].toUpperCase() + from.slice(1)} paid {to}. Everyone's balances update right away.
        </p>
      </>
    ),
  });
  if (!ok) return false;
  recordPayment({
    code, me: person, flash,
    payment: { from: s.from === me ? person : s.from, to: s.to === me ? person : s.to, amount: s.amount, date: new Date().toLocaleDateString('en-CA'), note: '' },
  });
  return true;
}
