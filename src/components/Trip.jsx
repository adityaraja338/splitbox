import { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import { addRepeats, forgetPrepared, preparedTrip, moveEntry, watchTrip, watchEntries, watchView, keepViewFresh, createViewLink, removeViewLink } from '../api.js';
import { newViewId } from '../view.js';
import { ChevronLeft, ChevronDown, Eye, UserPlus, ReceiptText, Plus, ArrowRight, CheckCircle2, WifiOff, CloudOff } from 'lucide-react';
import { budgetStatus, computeBalances, formatMoney, suggestSettlements, pairwiseDebts, splitDeleted, tripPeople, isSettled } from '../logic.js';
import { getMe, getRecent, setMe as storeMe, rememberTrip, setSum } from '../storage.js';
import { navigate } from '../router.js';
import { afterTransition, inTransition, transition } from '../transition.js';
import { tripSummary } from '../summary.js';
import { balanceUnits, mergeStats, selfName } from '../shared.js';
import { POT, POT_ID, potStatus } from '../pot.js';
import { dueRepeats, repeating } from '../repeat.js';
import { useNew } from '../useNew.js';
import { NO_FILTER } from '../filter.js';
import { byCategory } from '../category.js';
import { entryPeople } from '../logic.js';
import ShareSheet from './ShareSheet.jsx';
import { Avatar, AvatarStack, Toast, askConfirm, setTripPeople } from './ui.jsx';
import BottomBar, { TABS, TabBar } from './BottomBar.jsx';
import { useMedia } from '../useMedia.js';
import { SITE_TITLE } from './HomeParts.jsx';
import WhoAreYou from './WhoAreYou.jsx';
import PeopleStrip from './PeopleStrip.jsx';
import { dayNumber } from '../order.js';
import { dayLabel } from '../weekStrip.js';
import ExpenseList from './ExpenseList.jsx';
import ExpenseForm from './ExpenseForm.jsx';
import PaymentForm from './PaymentForm.jsx';
import Balances from './Balances.jsx';
import People from './People.jsx';
import Deleted from './Deleted.jsx';
import EntryDetails from './EntryDetails.jsx';
import InviteSheet from './InviteSheet.jsx';

/** Marks the app bar once the page moves, for a hairline under it. No state: scrolling must not redraw the trip. */
function useScrolledMark() {
  const ref = useRef(null);
  useEffect(() => {
    const on = () => ref.current?.toggleAttribute('data-scrolled', window.scrollY > 4);
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, []);
  return ref;
}

const isoToday = () => new Date().toLocaleDateString('en-CA');

/** Same layout and sizes as the loaded page, so nothing moves when the data arrives. */
function TripSkeleton({ budget, name }) {
  const wide = useMedia('(min-width: 840px)');
  return (
    <div className="page trip-page" aria-label="Loading" role="status">
      <aside className="sidebar">
        <div className="side-top">
          <button className="link-btn side-back" onClick={() => navigate('/')}><ChevronLeft size={17} /> All trips</button>
          {name
            ? <><div className="side-title trip-name" role="heading" aria-level={1}>{name}</div><p className="sub-line">&nbsp;</p></>
            : <div className="skeleton skel-side-title" />}
          <div className="skeleton skel-side-me" />
        </div>
        {wide ? <TabBar tab="expenses" /> : <BottomBar tab="expenses" loading />}
        <div className="skeleton skel-side-add" />
      </aside>
      <div className="trip-main">
        <header className="appbar">
          <button className="icon-btn back" onClick={() => navigate('/')} aria-label="All trips"><ChevronLeft size={24} /></button>
          {name
            ? <div className="appbar-title"><h1 className="trip-name">{name}</h1><p className="sub-line">&nbsp;</p></div>
            : <div className="skeleton skel-title" />}
        </header>
        <div className={`skeleton skel-hero ${budget ? 'budget' : ''}`} />
        <div className="exp-layout">
          <div className="exp-side"><div className="skeleton skel-strip" /></div>
          <div className="exp-main">
            <div className="skeleton skel-date" />
            <div className="skeleton skel-list" />
          </div>
        </div>
      </div>
    </div>
  );
}

/** `readOnly`: opened with a view-only link. Then `code` is the link's id, never the trip code. */
export default function Trip({ code, readOnly = false }) {
  const [known] = useState(() => preparedTrip(code)); // already on this phone
  const [trip, setTrip] = useState(known?.trip); // undefined = loading, null = not found
  const [offline, setOffline] = useState(false); // data shown is only from this device's cache
  const [slow, setSlow] = useState(false); // still waiting on the server after a while
  const [allEntries, setAllEntries] = useState(known?.entries ?? []); // includes soft-deleted ones
  const [entriesLoaded, setEntriesLoaded] = useState(false); // real data, not just the wait timing out
  const [entriesReady, setEntriesReady] = useState(Boolean(known)); // avoids flashing "₹0, no expenses"
  const [held, setHeld] = useState(() => !known && inTransition()); // loading shapes stay until the page has slid in
  const [error, setError] = useState('');
  const [me, setMeState] = useState(() => getMe(code));
  const [tab, setTab] = useState('expenses');
  const [filter, setFilter] = useState(NO_FILTER); // kept here so it survives changing tabs
  const [filterOpen, setFilterOpen] = useState(false);
  const [picking, setPicking] = useState(false);
  const [editing, setEditing] = useState(null); // {kind:'expense'|'payment'|'details'|'share'|'invite'|'deleted', entry?, preset?}
  const [toast, setToast] = useState(null); // { message, undo?, id }
  const toastTimer = useRef();
  const appbar = useScrolledMark();
  // Material 3 "expanded" width: sidebar navigation instead of the bottom bar
  const wide = useMedia('(min-width: 840px)');
  const sideways = useMedia('(min-width: 840px) and (max-height: 520px)'); // phone held sideways, with the sidebar

  // Short message at the bottom; with `undo` it gets a button and stays longer
  const flash = useCallback((message, { undo } = {}) => {
    clearTimeout(toastTimer.current);
    setToast({ message, undo, id: Date.now() });
    toastTimer.current = setTimeout(() => setToast(null), undo ? 7000 : 2200);
  }, []);

  useEffect(() => forgetPrepared, []); // for this visit only
  useEffect(() => (held ? afterTransition(() => setHeld(false)) : undefined), [held]);

  useEffect(() => {
    const onErr = (e) => setError(e.message || 'Could not load trip');
    let offlineTimer;
    const onTrip = (t, { fromCache }) => {
      // Only flag offline if it lasts a few seconds (the first snapshot often comes from cache)
      clearTimeout(offlineTimer);
      if (fromCache) offlineTimer = setTimeout(() => setOffline(true), 3000);
      else setOffline(false);
      // A cache miss isn't proof the trip doesn't exist: keep waiting for the server.
      if (t === null && fromCache) return;
      setTrip(t);
    };
    const timer = setTimeout(() => setSlow(true), 8000);
    if (readOnly) {
      const stop = watchView(code, (t, list, meta) => {
        setAllEntries(list);
        setEntriesReady(true);
        onTrip(t, meta);
      }, onErr);
      return () => { stop(); clearTimeout(timer); clearTimeout(offlineTimer); };
    }
    const u1 = watchTrip(code, onTrip, onErr);
    const u2 = watchEntries(code, (list, { fromCache }) => {
      setAllEntries(list);
      setEntriesReady(true);
      if (list.length || !fromCache) setEntriesLoaded(true); // empty from cache = we don't know yet
    }, onErr);
    // On a bad connection, show the trip without its expenses rather than wait for long
    const entriesTimer = setTimeout(() => setEntriesReady(true), 2500);
    return () => { u1(); u2(); clearTimeout(timer); clearTimeout(entriesTimer); clearTimeout(offlineTimer); };
  }, [code, readOnly]);

  // While this trip has a view-only link, keep the copy behind it up to date
  const viewId = trip?.viewId;
  useEffect(() => (viewId && !readOnly ? keepViewFresh(code, viewId) : undefined), [code, viewId, readOnly]);

  const names = trip ? tripPeople(trip).filter((p) => !p.removed).map((p) => p.name).join('\n') : '';
  useEffect(() => {
    if (trip) {
      rememberTrip(code, trip.name, { view: readOnly, budget: Boolean(trip.budget), people: names ? names.split('\n') : [] });
      document.title = `${trip.name} · Splitbox`;
    }
    return () => { document.title = SITE_TITLE; };
  }, [trip?.name, trip?.budget, names, code, readOnly]);

  const { live: entries, deleted } = useMemo(() => splitDeleted(allEntries), [allEntries]);
  const news = useNew({ code, entries, loaded: entriesLoaded, viewing: tab === 'expenses' });
  // Add repeating expenses that are due: a moment after everything has loaded, and when coming back to the app
  const [today, setToday] = useState(isoToday);
  const repeats = trip?.repeats;
  useEffect(() => {
    const wake = () => document.visibilityState === 'visible' && setToday(isoToday());
    document.addEventListener('visibilitychange', wake);
    return () => document.removeEventListener('visibilitychange', wake);
  }, []);
  useEffect(() => {
    if (readOnly || offline || !entriesLoaded || !repeats) return undefined;
    const t = setTimeout(() => {
      const due = dueRepeats(repeats, allEntries, today);
      if (!due.length) return;
      addRepeats(code, due).then((titles) => {
        if (titles.length) flash(titles.length === 1 ? `${titles[0]} added (it repeats)` : `${titles.length} repeating expenses added`);
      }).catch(() => {}); // offline or refused: tried again next time
    }, 1200);
    return () => clearTimeout(t);
  }, [readOnly, offline, entriesLoaded, repeats, allEntries, today, code, flash]);
  const repeatList = useMemo(() => repeating(repeats, entries, today), [repeats, entries, today]);
  // allPeople includes removed people (kept for names and colours); people = active only
  const allPeople = useMemo(() => tripPeople(trip), [trip]);
  const people = useMemo(() => allPeople.filter((p) => !p.removed), [allPeople]);
  const byId = useMemo(() => ({ ...Object.fromEntries(allPeople.map((p) => [p.id, p])), [POT_ID]: POT }), [allPeople]);
  setTripPeople(allPeople);
  // People to filter by: everyone active, plus removed people who still appear in the list
  const filterPeople = useMemo(() => {
    const used = new Set(entries.flatMap(entryPeople));
    return [...allPeople.filter((p) => !p.removed || used.has(p.id)), ...(used.has(POT_ID) ? [POT] : [])];
  }, [allPeople, entries]);
  const meValid = me && byId[me] && !byId[me].removed ? me : null;

  // Ask who you are on first visit (once people exist)
  useEffect(() => {
    if (!trip || !people.length || meValid || readOnly) return undefined;
    return afterTransition(() => setPicking(true)); // once the page is there
  }, [trip, people.length, meValid, readOnly]);

  const setMe = (id) => {
    storeMe(code, id);
    setMeState(id);
    setPicking(false);
  };

  const stats = useMemo(() => computeBalances(people, entries), [people, entries]);
  const simplify = trip?.simplify !== false; // on unless a trip explicitly turned it off
  // Who owes whom goes by unit: a person, or a couple/family with a shared balance (shared.js)
  const { units, unitOf } = useMemo(() => balanceUnits(people), [people]);
  const unitById = useMemo(() => ({ ...byId, ...Object.fromEntries(units.map((u) => [u.id, u])) }), [byId, units]);
  const unitStats = useMemo(() => mergeStats(stats, unitOf), [stats, unitOf]);
  const settlements = useMemo(
    () => (simplify ? suggestSettlements(unitStats.balances) : pairwiseDebts(entries, unitOf)),
    [simplify, unitStats, entries, unitOf],
  );
  const myUnit = meValid && unitOf(meValid);
  const self = selfName(unitById[myUnit], meValid);
  // The common pot, if it was started or anything uses it
  const pot = useMemo(() => {
    const status = potStatus(entries);
    if (!status && !trip?.pot) return null;
    return { in: 0, spent: 0, back: 0, left: 0, from: {}, ...status, used: Boolean(status), holder: trip?.pot?.holder };
  }, [entries, trip?.pot]);
  const categories = useMemo(() => byCategory(entries), [entries]);
  const total = useMemo(() => entries.filter((e) => e.type !== 'payment').reduce((a, e) => a + e.amount, 0), [entries]);

  // For the list of trips on a computer. Once it's certain what's in it: an empty list from this device's copy proves nothing
  const certain = trip && (entriesLoaded || (readOnly && entriesReady));
  useEffect(() => { if (certain) setSum(code, { total, currency: trip.currency ?? '' }); }, [certain, code, total, trip?.currency]);

  const shareUrl = `${location.origin}/${readOnly ? 'v' : 't'}/${code}`;
  const share = () => sendLink(shareUrl, `Join "${trip.name}" on Splitbox to add and track our shared expenses`);

  /** The trip's view-only link, made the first time it's needed. Not awaited: sharing must start with the tap. */
  function viewUrl() {
    const id = viewId || newViewId();
    if (!viewId) createViewLink(code, id, trip, allEntries).catch((e) => flash(`Couldn't create the link: ${e.message}`));
    return `${location.origin}/v/${id}`;
  }
  const shareView = () => sendLink(readOnly ? shareUrl : viewUrl(), `See "${trip.name}" on Splitbox (view only)`);
  const viewLink = {
    on: Boolean(viewId),
    create: () => { viewUrl(); flash('View-only link created'); },
    copy: () => copyLink(viewUrl()),
    remove: async () => {
      const ok = await askConfirm({
        title: 'Turn off the view-only link?',
        body: 'It stops working for everyone who has it. You can create a new link later, but this one won\'t come back.',
        confirmLabel: 'Turn off',
        tone: 'danger',
      });
      if (!ok) return;
      removeViewLink(code, viewId).catch((e) => flash(`Failed: ${e.message}`));
      flash('View-only link turned off');
    },
  };

  /** Phone's share sheet, or copy where there isn't one. Returns false if they changed their mind. */
  async function sendLink(url, text) {
    if (navigator.share) {
      try {
        await navigator.share({ title: trip.name, text, url });
        return true;
      } catch (e) {
        if (e.name === 'AbortError') return false;
      }
    }
    await copyLink(url);
    return true;
  }

  async function copyLink(url) {
    try {
      await navigator.clipboard.writeText(url);
      flash('Link copied to clipboard');
    } catch {
      prompt('Copy this link', url);
    }
  }

  /** An expense or payment was dragged. Only another date is worth a message: the order you can just drag back. */
  function sortEntry(entry, date, orders) {
    const back = Object.fromEntries(Object.keys(orders).map((id) => [id, entries.find((e) => e.id === id)?.order ?? null]));
    const saved = moveEntry(code, entry, { date, orders }, meValid);
    saved.catch((err) => flash(`Couldn't move it: ${err.message}`));
    if (date !== entry.date) {
      flash(`Moved to ${dayLabel(dayNumber(date))}`, {
        undo: () => {
          moveEntry(code, { ...entry, date }, { date: entry.date, orders: back }, meValid).catch((err) => flash(`Couldn't undo: ${err.message}`));
          flash('Moved back');
        },
      });
    }
    return saved;
  }

  function openEntry(entry) {
    if (readOnly) return setEditing({ kind: 'details', entry });
    news.open(entry);
    return setEditing({ kind: entry.type === 'payment' ? 'payment' : 'expense', entry });
  }

  function addExpense() {
    setFilter(NO_FILTER); // or the new expense might not show up in the list
    setEditing({ kind: 'expense' });
  }

  async function shareSummary() {
    const text = tripSummary({
      name: trip.name, currency: trip.currency ?? '', total, people, settlements, byId: unitById, url: shareUrl, budget: trip.budget, pot,
    });
    // The link is part of the text: passing `url` as well makes some apps show it twice
    if (navigator.share) {
      try {
        await navigator.share({ title: trip.name, text });
        return true;
      } catch (e) {
        if (e.name === 'AbortError') return false; // changed their mind: keep the sheet open
      }
    }
    try {
      await navigator.clipboard.writeText(text);
      flash('Summary copied. Paste it in your group chat');
    } catch {
      flash("Couldn't copy the summary");
    }
    return true;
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
  if (trip === undefined || (trip && !entriesReady) || held) {
    if (!(trip === undefined && (slow || offline))) {
      const last = trip || getRecent().find((t) => t.code === code); // from the last visit, until it loads
      return <TripSkeleton budget={Boolean(last?.budget)} name={last?.name} />;
    }
    return (
      <div className="page narrow">
        <div className="empty">
          <div className="empty-art"><WifiOff size={36} /></div>
          <h3>Can't reach the server</h3>
          <p>
            Still trying to load {readOnly ? 'this trip' : <>trip <span className="mono">{code}</span></>}. Check your internet connection. If you're on
            mobile data, try Wi-Fi (or the other way round).
          </p>
          <button className="btn primary" onClick={() => location.reload()}>Try again</button>
        </div>
      </div>
    );
  }
  if (trip === null) {
    return (
      <div className="page narrow">
        <div className="empty">
          <div className="empty-art"><ReceiptText size={36} /></div>
          <h3>{readOnly ? "This link doesn't work" : 'Trip not found'}</h3>
          {readOnly
            ? <p>It may have been turned off. Ask someone in the group for a new one.</p>
            : <p>No trip exists with code <span className="mono">{code}</span>. Check the link and try again.</p>}
          <button className="btn" onClick={() => navigate('/')}>Go home</button>
        </div>
      </div>
    );
  }

  const cur = trip.currency ?? '';
  const budget = budgetStatus(total, trip.budget);
  const myBal = meValid ? unitStats.balances[myUnit] || 0 : 0;

  const settled = isSettled(myBal);
  const switchTab = (id) => {
    if (id === tab) return window.scrollTo({ top: 0, behavior: 'smooth' });
    const at = (t) => TABS.findIndex(([x]) => x === t);
    transition(at(id) > at(tab) ? 'forward' : 'back', () => setTab(id));
    return undefined;
  };

  // Takes the place of the "3 people" line, so going offline doesn't push the page down
  const offlineNote = (
    <p className="sub-line offline-note" role="status"><WifiOff size={13} /> {readOnly ? 'Offline · may be out of date' : 'Offline · changes sync later'}</p>
  );

  const balanceText = !meValid
    ? 'Choose who you are'
    : settled
      ? 'All settled'
      : `${self} ${myBal > 0 ? 'get back' : 'owe'} ${formatMoney(Math.abs(myBal), cur)}`;

  const canAdd = !readOnly && people.length > 0 && entries.length > 0;
  const dot = news.unseen ? 'expenses' : null;
  // The strip in the phone's bottom bar
  const barBalance = !people.length || !entries.length ? null : {
    label: !meValid ? 'Choose who you are' : settled ? 'All settled' : `${self} ${myBal > 0 ? 'get back' : 'owe'}`,
    amount: meValid && !settled ? formatMoney(Math.abs(myBal), cur) : null,
    tone: !meValid ? '' : settled ? 'settled' : myBal > 0 ? 'pos' : 'neg',
    onTap: () => (meValid ? switchTab('balances') : setPicking(true)),
  };

  return (
    <div className="page trip-page">
      {/* Sidebar from 840px; on phones only the bottom bar shows */}
      <aside className="sidebar">
        <div className="side-top">
          <button className="link-btn side-back" onClick={() => navigate('/')}><ChevronLeft size={17} /> All trips</button>
          <div className="side-title trip-name" role="heading" aria-level={1}>{trip.name}</div>
          {offline ? offlineNote : <p className="sub-line">{people.length} {people.length === 1 ? 'person' : 'people'} · {formatMoney(total, cur)} spent</p>}
          <button className="side-me" onClick={() => setPicking(true)} title="Change who you are">
            {meValid && <Avatar person={byId[meValid]} size={30} />}
            <span className="grow">
              {meValid && <span className="muted small block">You are {byId[meValid].name}</span>}
              <span className={`strong block ${!meValid || settled ? '' : myBal > 0 ? 'pos' : 'neg'}`}>{balanceText}</span>
            </span>
            <ChevronDown size={16} className="muted" />
          </button>
        </div>
        {wide ? (
          <>
            <TabBar tab={tab} onTab={switchTab} dot={dot} />
            {canAdd && (
              <button className="fab" onClick={addExpense} aria-label="Add expense">
                <Plus size={22} strokeWidth={2.5} /> <span className="fab-label">Add expense</span>
              </button>
            )}
          </>
        ) : (
          <BottomBar tab={tab} onTab={switchTab} dot={dot} balance={barBalance} onAdd={canAdd ? addExpense : undefined} />
        )}
        {readOnly
          ? <span className="view-badge side-invite"><Eye size={16} aria-hidden="true" /> View only</span>
          : <button className="btn soft block side-invite" onClick={() => setEditing({ kind: 'invite' })}><UserPlus size={17} /> Invite people</button>}
      </aside>
      {/* Sideways the sidebar's Add button is often scrolled out of view, so there's one here as well */}
      {sideways && tab === 'expenses' && canAdd && (
        <button className="fab fab-float" onClick={addExpense} aria-label="Add expense" title="Add expense">
          <Plus size={26} strokeWidth={2.4} />
        </button>
      )}

      <div className="trip-main">
        <header className="appbar" ref={appbar}>
          <button className="icon-btn back" onClick={() => navigate('/')} aria-label="All trips" title="All trips">
            <ChevronLeft size={24} />
          </button>
          <div className="appbar-title">
            <h1 className="trip-name">{trip.name}</h1>
            {offline ? offlineNote : <p className="sub-line">{people.length} {people.length === 1 ? 'person' : 'people'}</p>}
          </div>
          {readOnly ? (
            <span className="view-badge"><Eye size={16} aria-hidden="true" /> View only</span>
          ) : (
            <button className="btn soft pill invite-btn code-chip" onClick={() => setEditing({ kind: 'invite' })} title="Share this trip">
              <UserPlus size={17} /> Invite
            </button>
          )}
        </header>

        {tab === 'expenses' && (
          <section className="hero-card">
            <div className="hero-top">
              <div>
                <div className="hero-label">Total trip spend</div>
                <div className="hero-total">{formatMoney(total, cur)}</div>
              </div>
              {budget ? (
                <div className="hero-left">
                  <div className="hero-label">{budget.over ? 'Over' : 'Left of'} {formatMoney(budget.budget, cur)}</div>
                  <div className={`hero-total ${budget.over ? 'over' : ''}`}>{formatMoney(budget.left, cur)}</div>
                </div>
              ) : <AvatarStack people={people} max={4} size={30} />}
            </div>
            {budget && <div className={`hero-budget ${budget.over ? 'over' : ''}`} aria-hidden="true"><span style={{ width: `${budget.percent}%` }} /></div>}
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
                      <span className="dot" /> {self} {myBal > 0 ? 'get back' : 'owe'}
                    </div>
                    <div className="hero-amount">{formatMoney(Math.abs(myBal), cur)}</div>
                  </>
                )
              ) : (
                <>
                  <div className="hero-label">{readOnly ? 'View only' : 'Welcome aboard'}</div>
                  <div className="hero-amount settled">{readOnly ? 'Just looking' : 'Who are you?'}</div>
                </>
              )}
            </div>
            <div className="hero-actions">
              <button className="hero-chip me-chip" onClick={() => setPicking(true)}>
                {meValid ? (
                  <>
                    <Avatar person={byId[meValid]} size={28} />
                    <span><span className="you-are">You are </span>{byId[meValid].name}</span>
                    <ChevronDown size={16} />
                  </>
                ) : (
                  <span style={{ paddingLeft: 8 }}>{readOnly ? 'In this trip? Pick your name' : 'Choose who you are'}</span>
                )}
              </button>
              {meValid && !settled && (
                <button className="hero-chip solid" onClick={() => switchTab('balances')}>
                  Settle up <ArrowRight size={16} />
                </button>
              )}
            </div>
          </section>
        )}

        <main className="tab-panel" key={tab}>
          {tab === 'expenses' && (
            <div className="exp-layout">
              <div className="exp-side">
                <PeopleStrip people={people} count={allPeople.length} units={units} me={myUnit} self={self} balances={unitStats.balances} code={code} currency={cur} readOnly={readOnly} />
              </div>
              <div className="exp-main">
                <ExpenseList
                  entries={entries}
                  byId={byId}
                  activeCount={people.length}
                  me={meValid}
                  mine={people.filter((p) => unitOf(p.id) === myUnit).map((p) => p.id)}
                  currency={cur}
                  marks={news.marks}
                  onOpen={openEntry}
                  onMove={readOnly ? undefined : sortEntry}
                  repeats={repeats}
                  onAdd={addExpense}
                  people={filterPeople}
                  categories={categories}
                  filter={filter}
                  onFilter={setFilter}
                  filterOpen={filterOpen}
                  onFilterOpen={setFilterOpen}
                  hasPeople={people.length > 0}
                  readOnly={readOnly}
                />
                {(total > 0 || deleted.length > 0) && (
                  <p className="center deleted-link">
                    {total > 0 && <button className="link-btn small" onClick={() => setEditing({ kind: 'share' })}>Export or share</button>}
                    {deleted.length > 0 && <button className="link-btn small" onClick={() => setEditing({ kind: 'deleted' })}>
                      Recently deleted ({deleted.length})
                    </button>}
                  </p>
                )}
              </div>
            </div>
          )}
          {tab === 'balances' && (
            <Balances
              people={units}
              byId={unitById}
              stats={unitStats}
              settlements={settlements}
              simplify={simplify}
              me={myUnit}
              person={meValid}
              self={self}
              currency={cur}
              code={code}
              flash={flash}
              onShare={total > 0 ? () => setEditing({ kind: 'share' }) : null}
              onRecord={(s) => {
                const person = (id) => (id === myUnit ? meValid : id); // a payment is between two people
                setEditing({ kind: 'payment', preset: s && { ...s, from: person(s.from), to: person(s.to) } });
              }}
              onPickMe={() => setPicking(true)}
              readOnly={readOnly}
              pot={pot}
              everyone={people}
              personById={byId}
            />
          )}
          {tab === 'people' && (
            <People
              trip={trip}
              code={code}
              people={people}
              units={units}
              allPeople={allPeople}
              entries={entries}
              me={meValid}
              stats={stats}
              flash={flash}
              onPickMe={() => setPicking(true)}
              readOnly={readOnly}
              viewLink={viewLink}
              repeating={repeatList}
              onOpen={openEntry}
              categories={categories}
              onCategory={(category) => {
                setFilter({ ...NO_FILTER, category });
                setFilterOpen(false);
                switchTab('expenses');
              }}
            />
          )}
        </main>
      </div>

      {picking && (
        <WhoAreYou
          count={allPeople.length}
          people={people}
          code={code}
          current={meValid}
          onPick={setMe}
          onClose={() => setPicking(false)}
          flash={flash}
          readOnly={readOnly}
        />
      )}
      {editing?.kind === 'details' && (
        <EntryDetails entry={editing.entry} byId={byId} me={meValid} currency={cur} onClose={() => setEditing(null)} />
      )}
      {editing?.kind === 'expense' && (
        <ExpenseForm
          pot={pot}
          repeats={repeats}
          entries={entries}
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
          pot={pot}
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
      {editing?.kind === 'invite' && (
        <InviteSheet
          code={code}
          editUrl={shareUrl}
          onViewUrl={viewUrl}
          onEdit={async () => { if (await share()) setEditing(null); }}
          onView={async () => { if (await shareView()) setEditing(null); }}
          onClose={() => setEditing(null)}
        />
      )}
      {editing?.kind === 'share' && (
        <ShareSheet
          data={{ name: trip.name, currency: cur, people, entries, settlements, byId, units, unitById, budget: trip.budget }}
          onMessage={async () => { if (await shareSummary()) setEditing(null); }}
          onViewLink={async () => { if (await shareView()) setEditing(null); }}
          onClose={() => setEditing(null)}
          flash={flash}
        />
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
      <Toast toast={toast} />
    </div>
  );
}
