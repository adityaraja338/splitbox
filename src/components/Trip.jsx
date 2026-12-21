import { useEffect, useMemo, useState, useCallback } from 'react';
import { watchTrip, watchEntries } from '../api.js';
import { ChevronLeft, ChevronDown, UserPlus, ReceiptText, ArrowLeftRight, Users, Plus, ArrowRight, CheckCircle2, WifiOff, CloudOff } from 'lucide-react';
import { computeBalances, formatMoney, suggestSettlements, pairwiseDebts, splitDeleted, tripPeople, isSettled } from '../logic.js';
import { getMe, setMe as storeMe, rememberTrip } from '../storage.js';
import { navigate } from '../router.js';
import { Avatar, AvatarStack, Toast, setTripPeople } from './ui.jsx';
import WhoAreYou from './WhoAreYou.jsx';
import PeopleStrip from './PeopleStrip.jsx';
import ExpenseList from './ExpenseList.jsx';
import ExpenseForm from './ExpenseForm.jsx';
import PaymentForm from './PaymentForm.jsx';
import Balances from './Balances.jsx';
import People from './People.jsx';
import Deleted from './Deleted.jsx';
import { PaySheet, UpiIdSheet, requestPayment, isRupee } from './Upi.jsx';

const TABS = [
  ['expenses', 'Expenses', ReceiptText],
  ['balances', 'Balances', ArrowLeftRight],
  ['people', 'People', Users],
];

/** Adds .scrolled to the app bar once the page moves, for a hairline under it. */
function useScrolled() {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 4);
    on();
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, []);
  return scrolled;
}

export default function Trip({ code }) {
  const [trip, setTrip] = useState(undefined); // undefined = loading, null = not found
  const [offline, setOffline] = useState(false); // data shown is only from this device's cache
  const [slow, setSlow] = useState(false); // still waiting on the server after a while
  const [allEntries, setAllEntries] = useState([]); // includes soft-deleted ones
  const [error, setError] = useState('');
  const [me, setMeState] = useState(() => getMe(code));
  const [tab, setTab] = useState('expenses');
  const [picking, setPicking] = useState(false);
  const [editing, setEditing] = useState(null); // {kind:'expense'|'payment'|'deleted', entry?, preset?}
  const [toast, setToast] = useState('');
  const scrolled = useScrolled();

  const flash = useCallback((msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 2200);
  }, []);

  useEffect(() => {
    const onErr = (e) => setError(e.message || 'Could not load trip');
    let offlineTimer;
    const u1 = watchTrip(
      code,
      (t, { fromCache }) => {
        // Only flag offline if it lasts a few seconds (the first snapshot often comes from cache)
        clearTimeout(offlineTimer);
        if (fromCache) offlineTimer = setTimeout(() => setOffline(true), 3000);
        else setOffline(false);
        // A cache miss isn't proof the trip doesn't exist: keep waiting for the server.
        if (t === null && fromCache) return;
        setTrip(t);
      },
      onErr,
    );
    const timer = setTimeout(() => setSlow(true), 8000);
    const u2 = watchEntries(code, setAllEntries, onErr);
    return () => { u1(); u2(); clearTimeout(timer); clearTimeout(offlineTimer); };
  }, [code]);

  useEffect(() => {
    if (trip) {
      rememberTrip(code, trip.name);
      document.title = `${trip.name} · Splitbox`;
    }
    return () => { document.title = 'Splitbox'; };
  }, [trip?.name, code]);

  const { live: entries, deleted } = useMemo(() => splitDeleted(allEntries), [allEntries]);
  // allPeople includes removed people (kept for names and colours); people = active only
  const allPeople = useMemo(() => tripPeople(trip), [trip]);
  const people = useMemo(() => allPeople.filter((p) => !p.removed), [allPeople]);
  const byId = useMemo(() => Object.fromEntries(allPeople.map((p) => [p.id, p])), [allPeople]);
  setTripPeople(allPeople);
  const meValid = me && byId[me] && !byId[me].removed ? me : null;

  // Ask who you are on first visit (once people exist)
  useEffect(() => {
    if (trip && people.length && !meValid) setPicking(true);
  }, [trip, people.length, meValid]);

  const setMe = (id) => {
    storeMe(code, id);
    setMeState(id);
    setPicking(false);
  };

  const stats = useMemo(() => computeBalances(people, entries), [people, entries]);
  const simplify = trip?.simplify !== false; // on unless a trip explicitly turned it off
  const settlements = useMemo(
    () => (simplify ? suggestSettlements(stats.balances) : pairwiseDebts(entries)),
    [simplify, stats, entries],
  );
  const total = useMemo(() => entries.filter((e) => e.type !== 'payment').reduce((a, e) => a + e.amount, 0), [entries]);

  async function share() {
    const url = `${location.origin}/t/${code}`;
    const text = `Join "${trip.name}" on Splitbox to add and track our shared expenses`;
    if (navigator.share) {
      try {
        await navigator.share({ title: trip.name, text, url });
        return;
      } catch (e) {
        if (e.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      flash('Link copied to clipboard');
    } catch {
      prompt('Copy this link', url);
    }
  }

  if (error) {
    return (
      <div className="page narrow">
        <div className="empty">
          <div className="empty-art"><CloudOff size={36} /></div>
          <h3>Something went wrong</h3>
          <p className="error">{error}</p>
          <button className="btn" onClick={() => navigate('/')}>Go home</button>
        </div>
      </div>
    );
  }
  if (trip === undefined) {
    return (
      <div className="page narrow">
        {(slow || offline) ? (
          <div className="empty">
            <div className="empty-art"><WifiOff size={36} /></div>
            <h3>Can't reach the server</h3>
            <p>
              Still trying to load trip <span className="mono">{code}</span>. Check your internet connection. If you're on
              mobile data, try Wi-Fi (or the other way round).
            </p>
            <button className="btn primary" onClick={() => location.reload()}>Try again</button>
          </div>
        ) : (
          <div aria-label="Loading" role="status">
            <div className="skeleton skel-hero" />
            <div className="skeleton skel-row" />
            <div className="skeleton skel-row" />
            <div className="skeleton skel-row" />
          </div>
        )}
      </div>
    );
  }
  if (trip === null) {
    return (
      <div className="page narrow">
        <div className="empty">
          <div className="empty-art"><ReceiptText size={36} /></div>
          <h3>Trip not found</h3>
          <p>No trip exists with code <span className="mono">{code}</span>. Check the link and try again.</p>
          <button className="btn" onClick={() => navigate('/')}>Go home</button>
        </div>
      </div>
    );
  }

  const cur = trip.currency ?? '';
  const myBal = meValid ? stats.balances[meValid] || 0 : 0;

  const settled = isSettled(myBal);
  // UPI pay/request links only make sense for rupee trips
  const upiProps = isRupee(cur)
    ? {
        onPay: (s) => setEditing({ kind: 'pay', s }),
        onEditUpi: (person) => setEditing({ kind: 'upi', person }),
        onRequest: (s) => {
          if (!byId[meValid]?.upi) {
            flash('Add your UPI ID first so they can pay you');
            setEditing({ kind: 'upi', person: byId[meValid] });
            return;
          }
          requestPayment({ s, byId, me: meValid, tripName: trip.name, code, flash });
        },
      }
    : null;
  const switchTab = (id) => {
    setTab(id);
    window.scrollTo({ top: 0 });
  };

  return (
    <div className="page">
      <header className={`appbar ${scrolled ? 'scrolled' : ''}`}>
        <button className="icon-btn back" onClick={() => navigate('/')} aria-label="All trips" title="All trips">
          <ChevronLeft size={24} />
        </button>
        <div className="appbar-title">
          <h1>{trip.name}</h1>
          <p className="sub-line">{people.length} {people.length === 1 ? 'person' : 'people'}</p>
        </div>
        <button className="btn soft pill invite-btn code-chip" onClick={share} title="Share this trip">
          <UserPlus size={17} /> Invite
        </button>
      </header>

      {offline && (
        <div className="offline-banner" role="status">
          <WifiOff size={16} /> Offline: showing saved data. Changes you make will sync when you're back online.
        </div>
      )}

      <section className="hero-card">
        <div className="hero-top">
          <div>
            <div className="hero-label">Total trip spend</div>
            <div className="hero-total">{formatMoney(total, cur)}</div>
          </div>
          <AvatarStack people={people} max={4} size={30} />
        </div>
        <div className="hero-main">
          {meValid ? (
            settled ? (
              <>
                <div className="hero-label hero-status"><span className="dot" /> Your balance</div>
                <div className="hero-amount settled"><CheckCircle2 size={30} /> All settled</div>
              </>
            ) : (
              <>
                <div className={`hero-label hero-status ${myBal < 0 ? 'owe' : ''}`}>
                  <span className="dot" /> {myBal > 0 ? 'You get back' : 'You owe'}
                </div>
                <div className="hero-amount">{formatMoney(Math.abs(myBal), cur)}</div>
              </>
            )
          ) : (
            <>
              <div className="hero-label">Welcome aboard</div>
              <div className="hero-amount settled">Who are you?</div>
            </>
          )}
        </div>
        <div className="hero-actions">
          <button className="hero-chip me-chip" onClick={() => setPicking(true)}>
            {meValid ? (
              <>
                <Avatar person={byId[meValid]} size={28} />
                <span>You are {byId[meValid].name}</span>
                <ChevronDown size={16} />
              </>
            ) : (
              <span style={{ paddingLeft: 8 }}>Choose who you are</span>
            )}
          </button>
          {meValid && !settled && tab !== 'balances' && (
            <button className="hero-chip solid" onClick={() => switchTab('balances')}>
              Settle up <ArrowRight size={16} />
            </button>
          )}
        </div>
      </section>

      <main className="tab-panel" key={tab}>
        {tab === 'expenses' && (
          <PeopleStrip people={people} me={meValid} balances={stats.balances} code={code} currency={cur} flash={flash} />
        )}
        {tab === 'expenses' && (
          <ExpenseList
            entries={entries}
            byId={byId}
            activeCount={people.length}
            me={meValid}
            currency={cur}
            onOpen={(entry) => setEditing({ kind: entry.type === 'payment' ? 'payment' : 'expense', entry })}
            onAdd={() => setEditing({ kind: 'expense' })}
            hasPeople={people.length > 0}
          />
        )}
        {tab === 'expenses' && deleted.length > 0 && (
          <p className="center deleted-link">
            <button className="link-btn small" onClick={() => setEditing({ kind: 'deleted' })}>
              Recently deleted ({deleted.length})
            </button>
          </p>
        )}
        {tab === 'balances' && (
          <Balances
            people={people}
            byId={byId}
            stats={stats}
            settlements={settlements}
            simplify={simplify}
            me={meValid}
            currency={cur}
            code={code}
            flash={flash}
            onRecord={(preset) => setEditing({ kind: 'payment', preset })}
            onPickMe={() => setPicking(true)}
            upi={upiProps}
          />
        )}
        {tab === 'people' && (
          <People trip={trip} code={code} people={people} allPeople={allPeople} entries={entries} me={meValid} stats={stats} flash={flash} onPickMe={() => setPicking(true)} upi={upiProps} />
        )}
      </main>

      {tab === 'expenses' && people.length > 0 && entries.length > 0 && (
        <button className="fab" onClick={() => setEditing({ kind: 'expense' })} aria-label="Add expense">
          <Plus size={22} strokeWidth={2.5} /> Add expense
        </button>
      )}

      <nav className="tabs" role="tablist" aria-label="Trip sections">
        {TABS.map(([id, label, Icon]) => (
          <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? 'active' : ''} onClick={() => switchTab(id)}>
            <Icon size={21} strokeWidth={tab === id ? 2.4 : 2} />
            <span>{label}</span>
          </button>
        ))}
      </nav>

      {picking && (
        <WhoAreYou
          people={people}
          code={code}
          current={meValid}
          onPick={setMe}
          onClose={() => setPicking(false)}
          flash={flash}
        />
      )}
      {editing?.kind === 'expense' && (
        <ExpenseForm
          code={code}
          people={people}
          allPeople={allPeople}
          me={meValid}
          currency={cur}
          entry={editing.entry}
          onClose={() => setEditing(null)}
          flash={flash}
        />
      )}
      {editing?.kind === 'payment' && (
        <PaymentForm
          code={code}
          people={people}
          allPeople={allPeople}
          me={meValid}
          currency={cur}
          entry={editing.entry}
          preset={editing.preset}
          onClose={() => setEditing(null)}
          flash={flash}
        />
      )}
      {editing?.kind === 'pay' && (
        <PaySheet s={editing.s} byId={byId} me={meValid} tripName={trip.name} code={code} onClose={() => setEditing(null)} flash={flash} />
      )}
      {editing?.kind === 'upi' && (
        <UpiIdSheet person={editing.person} me={meValid} code={code} onClose={() => setEditing(null)} flash={flash} />
      )}
      {editing?.kind === 'deleted' && (
        <Deleted
          code={code}
          entries={deleted}
          people={people}
          byId={byId}
          me={meValid}
          currency={cur}
          onClose={() => setEditing(null)}
          flash={flash}
        />
      )}
      <Toast message={toast} />
    </div>
  );
}
