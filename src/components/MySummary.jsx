import { useState } from 'react';
import { PartyPopper, Pencil, UserRound, Send, Wallet, Smartphone } from 'lucide-react';
import { formatMoney } from '../logic.js';
import { markPaid } from '../settle.jsx';
import { Avatar } from './ui.jsx';

/** "Who do I owe / who owes me" card for the current person. */
export default function MySummary({ me, byId, settlements, currency, code, flash, onPickMe, onEdit, upi }) {
  const [busy, setBusy] = useState(null);

  if (!me) {
    return (
      <section className="card my-summary">
        <div className="all-good">
          <span className="badge-icon" style={{ background: 'var(--brand-soft)', color: 'var(--brand)' }}><UserRound size={22} /></span>
          <div className="grow">
            <h2 style={{ margin: 0 }}>Your balance</h2>
            <p className="muted small" style={{ margin: '2px 0 0' }}>Choose who you are to see whom you owe and who owes you.</p>
          </div>
        </div>
        <button className="btn primary block top-gap" onClick={onPickMe}>Choose who I am</button>
      </section>
    );
  }

  const iOwe = settlements.filter((s) => s.from === me);
  const owedToMe = settlements.filter((s) => s.to === me);
  const totalOwe = iOwe.reduce((a, s) => a + s.amount, 0);
  const totalOwed = owedToMe.reduce((a, s) => a + s.amount, 0);
  const net = totalOwed - totalOwe;

  async function settle(s) {
    const key = `${s.from}-${s.to}`;
    setBusy(key);
    await markPaid({ code, s, me, byId, currency, flash });
    setBusy(null);
  }

  const row = (s, mine) => {
    const other = byId[mine ? s.to : s.from];
    const key = `${s.from}-${s.to}`;
    return (
      <li key={key} className="list-item settle">
        <Avatar person={other} size={38} />
        <div className="grow">
          <div className="who-line">
            {mine ? <>You owe <strong>{other?.name}</strong></> : <><strong>{other?.name}</strong> owes you</>}
          </div>
          <span className={`amount ${mine ? 'neg' : 'pos'}`}>{formatMoney(s.amount, currency)}</span>
        </div>
        <div className="row-actions">
          {mine && upi && other?.upi ? (
            <button className="btn small-btn primary pay-btn" onClick={() => upi.onPay(s)}>
              <Smartphone size={15} /> Pay
            </button>
          ) : (
            <button className={`btn small-btn ${mine ? 'primary' : 'soft'}`} disabled={busy === key} onClick={() => settle(s)}>
              {mine ? 'I paid' : 'Got it'}
            </button>
          )}
          {!mine && upi && (
            <button className="icon-btn request-btn" title={`Ask ${other?.name} to pay you via UPI`} aria-label={`Request payment from ${other?.name}`} onClick={() => upi.onRequest(s)}>
              <Send size={16} />
            </button>
          )}
          <button className="icon-btn" title="Record a different amount" aria-label="Record a different amount" onClick={() => onEdit(s)}>
            <Pencil size={16} />
          </button>
        </div>
      </li>
    );
  };

  return (
    <section className="card my-summary">
      <div className="summary-head">
        <span className="eyebrow">Your balance</span>
        <button className="link-btn small" onClick={onPickMe}>Not you?</button>
      </div>
      {!iOwe.length && !owedToMe.length ? (
        <div className="all-good">
          <span className="badge-icon"><PartyPopper size={22} /></span>
          <div>
            <div className="strong">You're all settled up</div>
            <div className="muted small">Nothing to pay, nothing to collect.</div>
          </div>
        </div>
      ) : (
        <>
          <div className="big-line">
            <span className={`amount ${net >= 0 ? 'pos' : 'neg'}`}>{formatMoney(Math.abs(net), currency)}</span>
            <span className="muted small">{net >= 0 ? 'coming back to you' : 'to pay in total'}</span>
          </div>
          {iOwe.length > 0 && (
            <>
              <div className="group-label neg">You owe {formatMoney(totalOwe, currency)}</div>
              <ul className="list">{iOwe.map((s) => row(s, true))}</ul>
            </>
          )}
          {owedToMe.length > 0 && (
            <>
              <div className="group-label pos">You are owed {formatMoney(totalOwed, currency)}</div>
              {upi && !byId[me]?.upi && (
                <button className="hint upi-hint" onClick={() => upi.onEditUpi(byId[me])}>
                  <Wallet size={17} />
                  <span><strong>Add your UPI ID</strong> so friends can pay you in one tap. Splitbox only opens their UPI app.</span>
                </button>
              )}
              <ul className="list">{owedToMe.map((s) => row(s, false))}</ul>
            </>
          )}
        </>
      )}
    </section>
  );
}
