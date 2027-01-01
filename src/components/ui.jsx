import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { inTransition } from '../transition.js';
import { usePresence } from './motion.jsx';
import { isAutomatic } from '../repeat.js';
import { categoryFor } from '../category.js';
import {
  X, AlertCircle, CheckCircle2, Plane, TrainFront, Bus, Fuel, Car, BedDouble, Wine, Coffee, Utensils,
  ShoppingCart, Ticket, ShoppingBag, Pill, ReceiptText, PiggyBank,
  House,
} from 'lucide-react';

export const CURRENCIES = [
  ['₹', 'INR ₹'], ['$', 'USD $'], ['€', 'EUR €'], ['£', 'GBP £'], ['¥', 'JPY ¥'],
  ['A$', 'AUD A$'], ['C$', 'CAD C$'], ['S$', 'SGD S$'], ['AED ', 'AED'], ['฿', 'THB ฿'],
  ['Rp ', 'IDR Rp'], ['RM ', 'MYR RM'], ['CHF ', 'CHF'], ['', 'None'],
];

// Phone back button / back gesture should close an open modal, not leave the trip.
// While any modal is open we keep one extra history entry (same URL, state {modal:true}).
// Back pops it (popstate -> close); closing any other way pops it ourselves.
const openModals = new Set(); // refs to each open modal's onClose
let selfPop = false; // our own history.back() is in flight (it's async)
if (typeof window !== 'undefined') {
  // A reload while a modal was open leaves a stale marker entry; clear it so the next close
  // doesn't step back off the page.
  if (history.state?.modal) history.replaceState(null, '', location.href);
  window.addEventListener('popstate', () => {
    if (selfPop) {
      selfPop = false;
      // A modal opened while our back was in flight: give it its entry now.
      if (openModals.size && !history.state?.modal) history.pushState({ modal: true }, '', location.href);
      return;
    }
    if (!history.state?.modal) [...openModals].forEach((r) => r.current());
  });
}

/** Open another page from a sheet: `fn` runs once the sheet's own history entry is gone, or that late step back would leave the new page. */
export function afterSheet(fn) {
  const go = () => (openModals.size || selfPop || history.state?.modal ? setTimeout(go, 16) : fn());
  setTimeout(go, 0);
}

function useBackToClose(onClose) {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    openModals.add(closeRef);
    if (!history.state?.modal && !selfPop) history.pushState({ modal: true }, '', location.href);
    return () => {
      openModals.delete(closeRef);
      // Deferred so a StrictMode unmount/remount (or a modal swapped for another) keeps the entry.
      setTimeout(() => {
        if (!openModals.size && history.state?.modal && !selfPop) {
          selfPop = true;
          history.back();
        }
      }, 0);
    };
  }, []);
}

/**
 * Slide the sheet away instead of cutting it off. However it was closed, React has already
 * removed its element, so put that element back for a moment, inert, just for the exit animation.
 */
function useExitAnimation() {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const el = ref.current;
    return () => queueMicrotask(() => {
      // Still connected: a StrictMode remount, not a close
      if (el.isConnected || inTransition() || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
      el.classList.add('closing');
      el.inert = true;
      el.setAttribute('aria-hidden', 'true');
      document.body.append(el);
      setTimeout(() => el.remove(), 200); // matches sheet-out / dialog-out
    });
  }, []);
  return ref;
}

export function Modal({ title, onClose, children, footer, className = '' }) {
  useBackToClose(onClose);
  const exitRef = useExitAnimation();
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    document.body.classList.add('no-scroll');
    return () => {
      document.removeEventListener('keydown', onKey);
      // Another sheet may still be open (e.g. a confirm over a form)
      if (!openModals.size) document.body.classList.remove('no-scroll');
    };
  }, [onClose]);
  return (
    <div ref={exitRef} className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal ${className}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="sheet-handle" aria-hidden="true" />
        <div className="modal-head">
          <h3>{title}</h3>
          <button className="icon-btn" onClick={onClose} aria-label="Close"><X size={20} /></button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  );
}

/* ---------- In-app confirm (replaces the browser's grey confirm box) ---------- */

let showConfirm = null;
/**
 * askConfirm({ title, body, confirmLabel, tone: 'danger' | 'primary' }) → Promise<boolean>.
 * Falls back to window.confirm if no <ConfirmHost/> is mounted.
 */
export function askConfirm(opts) {
  return new Promise((resolve) => {
    if (!showConfirm) return resolve(window.confirm(opts.title));
    showConfirm({ ...opts, resolve });
  });
}

export function ConfirmHost() {
  const [req, setReq] = useState(null);
  useEffect(() => {
    showConfirm = setReq;
    return () => { showConfirm = null; };
  }, []);
  const done = useCallback((ok) => {
    setReq((r) => {
      r?.resolve(ok);
      return null;
    });
  }, []);
  if (!req) return null;
  return (
    <Modal
      title={req.title}
      onClose={() => done(false)}
      className="confirm-sheet"
      footer={
        <>
          <button type="button" className="btn grow confirm-cancel" onClick={() => done(false)}>Cancel</button>
          <button
            type="button"
            className={`btn grow confirm-ok ${req.tone === 'danger' ? 'danger-solid' : 'primary'}`}
            onClick={() => done(true)}
            autoFocus
          >
            {req.confirmLabel || 'Confirm'}
          </button>
        </>
      }
    >
      {req.body && <div className="confirm-body">{req.body}</div>}
    </Modal>
  );
}

/* ---------- People ---------- */

// Ordered so neighbouring people in a trip get clearly different hues
const COLORS = ['#0E9384', '#7A5AF8', '#EF6820', '#2E90FA', '#DD2590', '#4CA30D', '#0BA5EC', '#B54708', '#C11574', '#444CE7', '#E31B54', '#088AB2'];

// Colour by position in the current trip, so people never share a colour (up to 12 people)
let tripOrder = {};
export function setTripPeople(people) {
  tripOrder = Object.fromEntries(people.map((p, i) => [p.id, i]));
}

/** The colour the person at this place in a trip gets. */
export const colorAt = (i) => COLORS[i % COLORS.length];

export function colorFor(id = '') {
  if (id in tripOrder) return COLORS[tripOrder[id] % COLORS.length];
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return COLORS[h % COLORS.length];
}

export function initials(name = '?') {
  return name.split(/\s+/).filter(Boolean).map((w) => w[0]).join('').slice(0, 2).toUpperCase() || '?';
}

export function Avatar({ person, size = 32 }) {
  if (person?.pot) return <span className="avatar pot" style={{ width: size, height: size }}><PiggyBank size={Math.round(size * 0.56)} /></span>; // pot.js
  if (person?.members) { // a shared balance: its first two people, in the space of one
    return (
      <span className="avatar duo" style={{ width: size, height: size }}>
        {person.members.slice(0, 2).map((p) => <Avatar key={p.id} person={p} size={Math.round(size * 0.66)} />)}
      </span>
    );
  }
  return (
    <span className="avatar" style={{ background: colorFor(person?.id), width: size, height: size, fontSize: size * 0.4 }}>
      {initials(person?.name)}
    </span>
  );
}

/** Overlapping avatars, "+5" for the rest. */
export function AvatarStack({ people, max = 4, size = 30 }) {
  const shown = people.slice(0, max);
  const rest = people.length - shown.length;
  return (
    <span className="avatar-stack" aria-label={`${people.length} people`}>
      {shown.map((p) => <Avatar key={p.id} person={p} size={size} />)}
      {rest > 0 && <span className="avatar more" style={{ width: size, height: size, fontSize: size * 0.36 }}>+{rest}</span>}
    </span>
  );
}

/* ---------- Expense categories (src/category.js) ---------- */

const ICONS = { // icon → [colour class, component]
  plane: ['flights', Plane], train: ['transport', TrainFront], bus: ['transport', Bus], fuel: ['fuel', Fuel], car: ['transport', Car],
  stay: ['stay', BedDouble], drinks: ['drinks', Wine], coffee: ['coffee', Coffee], food: ['food', Utensils],
  groceries: ['groceries', ShoppingCart], tickets: ['activities', Ticket], shopping: ['shopping', ShoppingBag],
  home: ['home', House], health: ['health', Pill], other: ['other', ReceiptText],
};

/** Icon for an expense: from the category if one was picked, otherwise from the title. */
export function CategoryTile({ title, category, size = 40 }) {
  const [tone, Icon] = ICONS[categoryFor(title, category).icon];
  return (
    <span className={`tile t-${tone}`} style={{ width: size, height: size }} aria-hidden="true">
      <Icon size={Math.round(size * 0.48)} strokeWidth={2} />
    </span>
  );
}

/* ---------- Tabs ---------- */

/**
 * The highlight behind the active tab. It slides there, stretching on the way and squashing as it
 * lands (styles.css, "Tabs"). First child of any row or column of tabs with class "slider".
 */
export function SlideThumb({ index, count }) {
  const last = useRef({ index, turn: 0, move: 0 });
  if (last.current.index !== index) {
    last.current = { index, turn: last.current.turn + 1, move: index - last.current.index };
  }
  const { turn, move } = last.current;
  const style = {
    '--i': index,
    '--n': count,
    '--far': Math.abs(move), // further = stretchier
    '--front': move > 0 ? '100%' : '0%', // the leading edge stays put, so it never leaves the bar
    // Two identical animations, taking turns, so each tap restarts it. None on first load
    animationName: turn ? `squash-${turn % 2}` : 'none',
  };
  return <span className="slide-thumb" style={style} aria-hidden="true" />;
}

/** Small tabs inside a page or form. `options` = [[id, label]]. */
export function Segmented({ options, value, onChange, label }) {
  return (
    <div className="segmented slider" role="group" aria-label={label}>
      <SlideThumb index={options.findIndex(([id]) => id === value)} count={options.length} />
      {options.map(([id, text]) => (
        <button type="button" key={id} className={value === id ? 'active' : ''} aria-pressed={value === id} onClick={() => onChange(id)}>{text}</button>
      ))}
    </div>
  );
}

/* ---------- Feedback ---------- */

/** `toast` = { message, undo? or action?: [label, fn], id, bad?, icon?, lift?: px from the bottom }. A new id restarts the animation. */
export function Toast({ toast }) {
  const { mounted, closing, value } = usePresence(toast, 180);
  if (!mounted) return null;
  const { message, undo, id } = value;
  const [label, act] = value.action ?? (undo ? ['Undo', undo] : []);
  const bad = value.bad ?? /fail|couldn|can't|cannot|error|part of some/i.test(message);
  const Icon = value.icon ?? (bad ? AlertCircle : CheckCircle2);
  return (
    <div key={id} style={value.lift ? { bottom: value.lift } : undefined} className={`toast ${bad ? 'bad' : ''} ${act ? 'has-undo' : ''} ${closing ? 'closing' : ''}`} role={value.bad ? 'alert' : 'status'} inert={closing}>
      <Icon size={18} />
      <span>{message}</span>
      {act && <button type="button" className="toast-undo" onClick={act}>{label}</button>}
    </div>
  );
}

/** "Added by Asha · last edited by Ravi". Names are self-reported (no accounts), so it's a courtesy trail. */
export function AuditLine({ entry, people }) {
  const name = (id) => people.find((p) => p.id === id)?.name;
  const added = name(entry.createdBy);
  const automatic = isAutomatic(entry.id); // a repeating expense
  const edited = entry.updatedBy && entry.updatedBy !== entry.createdBy ? name(entry.updatedBy) : null;
  if (!added && !edited && !automatic) return null;
  return (
    <p className="muted small audit">
      {automatic ? 'Added automatically' : added && `Added by ${added}`}
      {(added || automatic) && edited && ' · '}
      {edited && `last edited by ${edited}`}
    </p>
  );
}
