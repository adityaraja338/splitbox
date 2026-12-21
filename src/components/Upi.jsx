// UPI: Splitbox never touches money. It only builds standard upi://pay links that open the
// payer's own UPI app (GPay, PhonePe, Paytm, BHIM…) with the amount filled in, plus a shareable
// https /pay page for requests (upi:// links aren't clickable in WhatsApp).
import { useEffect, useState } from 'react';
import { ArrowRight, Copy, QrCode, ShieldCheck, Smartphone, Wallet, ExternalLink, Link2Off } from 'lucide-react';
import { addEntry, setPersonUpi } from '../api.js';
import { formatMoney, upiLink, payPageLink, parsePayParams, isValidUpiId, normalizeUpiId } from '../logic.js';
import { navigate } from '../router.js';
import { Modal, Avatar, initials } from './ui.jsx';

export const isRupee = (currency) => (currency || '').trim() === '₹';
const isPhone = () => typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches;
const noteFor = (tripName) => `Splitbox · ${tripName}`.slice(0, 50);

async function copy(text, flash, what) {
  try {
    await navigator.clipboard.writeText(text);
    flash(`${what} copied`);
  } catch {
    prompt(`Copy ${what.toLowerCase()}`, text);
  }
}

/** QR code for a UPI link (scan it with a phone's UPI app). The library loads only when needed. */
export function UpiQr({ text, size = 200 }) {
  const [svg, setSvg] = useState('');
  useEffect(() => {
    let alive = true;
    import('qrcode')
      .then((QR) => QR.toString(text, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#0c1322', light: '#ffffff' } }))
      .then((s) => alive && setSvg(s))
      .catch(() => {});
    return () => { alive = false; };
  }, [text]);
  return (
    <div className="upi-qr" style={{ width: size, height: size }}>
      {svg ? <img alt="UPI QR code" src={`data:image/svg+xml;utf8,${encodeURIComponent(svg)}`} width={size} height={size} /> : <QrCode size={40} className="muted" />}
    </div>
  );
}

/** The block shared by the pay sheet and the /pay page: amount, payee, Pay button, QR, copy ID. */
function PayPanel({ vpa, name, amount, note, flash }) {
  const link = upiLink({ vpa, name, amount, note });
  const [showQr, setShowQr] = useState(() => !isPhone());
  return (
    <div className="pay-panel">
      <div className="pay-amount">{formatMoney(amount, '₹')}</div>
      <div className="pay-to">
        to <strong>{name || 'them'}</strong>
        <button type="button" className="upi-id" onClick={() => copy(vpa, flash, 'UPI ID')} title="Copy UPI ID">
          {vpa} <Copy size={13} />
        </button>
      </div>
      <a className="btn primary block upi-open" href={link}>
        <Smartphone size={18} /> Pay with any UPI app
      </a>
      {showQr ? (
        <div className="qr-wrap">
          <UpiQr text={link} />
          <span className="muted small">Scan with GPay, PhonePe, Paytm or any UPI app</span>
        </div>
      ) : (
        <button type="button" className="link-btn top-gap" onClick={() => setShowQr(true)}><QrCode size={15} /> Show QR code</button>
      )}
      <p className="pay-fine"><ShieldCheck size={14} /> Splitbox only opens your UPI app. Check the name and UPI ID there before you pay.</p>
    </div>
  );
}

/** "You owe Kabir ₹2,902" → Pay: opens the UPI app, then records the payment once you've paid. */
export function PaySheet({ s, byId, me, tripName, code, onClose, flash }) {
  const payee = byId[s.to];
  const [busy, setBusy] = useState(false);
  async function recordPaid() {
    setBusy(true);
    try {
      await addEntry(code, {
        type: 'payment', from: s.from, to: s.to, amount: s.amount,
        date: new Date().toLocaleDateString('en-CA'), note: 'via UPI', createdBy: me || null,
      });
      flash('Payment recorded');
      onClose();
    } catch (e) {
      flash(`Failed: ${e.message}`);
      setBusy(false);
    }
  }
  return (
    <Modal
      title={`Pay ${payee?.name || ''}`}
      onClose={onClose}
      className="pay-sheet"
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>Not now</button>
          <button type="button" className="btn soft grow paid-btn" disabled={busy} onClick={recordPaid}>I've paid, record it</button>
        </>
      }
    >
      <div className="confirm-pay" aria-hidden="true">
        <Avatar person={byId[s.from]} size={40} />
        <ArrowRight size={18} className="muted" />
        <Avatar person={payee} size={40} />
      </div>
      <PayPanel vpa={payee.upi} name={payee.name} amount={s.amount} note={noteFor(tripName)} flash={flash} />
    </Modal>
  );
}

/** Add or change someone's UPI ID. */
export function UpiIdSheet({ person, me, code, onClose, flash }) {
  const [value, setValue] = useState(person.upi || '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const mine = person.id === me;
  async function save(e) {
    e.preventDefault();
    const v = normalizeUpiId(value);
    if (v && !isValidUpiId(v)) return setError("That doesn't look like a UPI ID. It should look like name@okaxis or 98xxxxxx@ybl.");
    setBusy(true);
    try {
      await setPersonUpi(code, person.id, v);
      flash(v ? 'UPI ID saved' : 'UPI ID removed');
      onClose();
    } catch (er) {
      setError(er.message);
      setBusy(false);
    }
  }
  return (
    <Modal
      title={mine ? 'Your UPI ID' : `${person.name}'s UPI ID`}
      onClose={onClose}
      footer={
        <>
          {person.upi && <button type="button" className="btn danger" onClick={() => setValue('')}>Clear</button>}
          <span className="grow" />
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="submit" form="upi-form" className="btn primary" disabled={busy}>Save</button>
        </>
      }
    >
      <form id="upi-form" onSubmit={save}>
        <div className="upi-intro">
          <span className="badge-icon"><Wallet size={22} /></span>
          <p className="text-2 small">
            {mine ? 'Friends who owe you' : `People who owe ${person.name}`} get a <strong>Pay</strong> button that opens their UPI app with the
            amount filled in. Splitbox never handles the money.
          </p>
        </div>
        <label className="field">
          <span>UPI ID</span>
          <input
            value={value}
            onChange={(e) => { setValue(e.target.value); setError(''); }}
            placeholder="name@okaxis"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            inputMode="email"
            aria-label="UPI ID"
            autoFocus
          />
        </label>
        {error && <p className="error">{error}</p>}
        <p className="muted small">Everyone with this trip's link can see it. Find yours in your UPI app's profile.</p>
      </form>
    </Modal>
  );
}

/** "Kabir owes you ₹2,902" → share a link Kabir can tap to pay with his UPI app. */
export async function requestPayment({ s, byId, me, tripName, code, flash }) {
  const meP = byId[me];
  const debtor = byId[s.from];
  const link = payPageLink(location.origin, { vpa: meP.upi, name: meP.name, amount: s.amount, note: noteFor(tripName), code });
  const text = `Hi ${debtor?.name}! You owe me ${formatMoney(s.amount, '₹')} for "${tripName}" on Splitbox. Pay in one tap with any UPI app: ${link}`;
  if (navigator.share) {
    try {
      await navigator.share({ title: `Pay ${meP.name}`, text });
      return;
    } catch (e) {
      if (e.name === 'AbortError') return;
    }
  }
  try {
    await navigator.clipboard.writeText(text);
    flash('Payment request copied: paste it in WhatsApp');
  } catch {
    prompt('Copy this payment request', text);
  }
}

/** /pay?pa=…&pn=…&am=…&tn=…&t=… : the page a payment request link opens. */
export function PayPage() {
  const params = parsePayParams(location.search);
  const [toast, setToast] = useState('');
  const flash = (m) => { setToast(m); setTimeout(() => setToast(''), 2000); };
  useEffect(() => {
    document.title = params ? `Pay ${params.name || params.vpa} · Splitbox` : 'Splitbox';
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="page narrow pay-page">
      <header className="pay-brand">
        <span className="brand-lockup"><img src="/favicon.svg" alt="" width="30" height="30" /> Splitbox</span>
      </header>
      {params ? (
        <section className="card pay-card">
          <div className="pay-head">
            <span className="avatar" style={{ width: 56, height: 56, fontSize: 21, background: 'var(--brand)' }}>{initials(params.name || '?')}</span>
            <h1>Pay {params.name || 'your friend'}</h1>
            {params.note && <p className="muted small">{params.note}</p>}
          </div>
          <PayPanel vpa={params.vpa} name={params.name} amount={params.amount} note={params.note} flash={flash} />
          {params.code && (
            <button type="button" className="btn block top-gap" onClick={() => navigate(`/t/${params.code}`)}>
              Paid? Open the trip and tap “I paid” <ExternalLink size={15} />
            </button>
          )}
        </section>
      ) : (
        <div className="empty">
          <div className="empty-art"><Link2Off size={36} /></div>
          <h3>This payment link is broken</h3>
          <p>Ask your friend to send it again from Splitbox.</p>
          <button className="btn" onClick={() => navigate('/')}>Go to Splitbox</button>
        </div>
      )}
      {toast && <div className="toast home" role="status"><span>{toast}</span></div>}
    </div>
  );
}
