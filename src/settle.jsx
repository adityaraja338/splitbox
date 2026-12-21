import { ArrowRight } from 'lucide-react';
import { addEntry } from './api.js';
import { formatMoney } from './logic.js';
import { Avatar, askConfirm } from './components/ui.jsx';

/** Ask for confirmation, then record that `s.from` paid `s.to` `s.amount`. Returns true if recorded. */
export async function markPaid({ code, s, me, byId, currency, flash }) {
  const from = s.from === me ? 'you' : byId[s.from]?.name;
  const to = s.to === me ? 'you' : byId[s.to]?.name;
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
  try {
    await addEntry(code, {
      type: 'payment', from: s.from, to: s.to, amount: s.amount,
      date: new Date().toLocaleDateString('en-CA'), note: '', createdBy: me || null,
    });
    flash('Payment recorded');
    return true;
  } catch (e) {
    flash(`Failed: ${e.message}`);
    return false;
  }
}
