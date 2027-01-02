import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ChevronLeft, CircleAlert, Wifi, WifiOff, X } from 'lucide-react';
import { createTrip, prepareTrip } from '../api.js';
import { forgetScroll, navigate } from '../router.js';
import { getMet, rememberTrip, setMe, setMet, setSeen } from '../storage.js';
import { namesOf, removeRow, startRows, tidyRows, twice } from '../names.js';
import { CURRENCIES, Toast, colorAt } from './ui.jsx';
import { Collapse } from './motion.jsx';
import { Halves, useHalves } from './Halves.jsx';
import World from './World.jsx';
import { Brand, useStatusBar } from './HomeParts.jsx';
import ImportSheet from './ImportSheet.jsx';
import JoinField from './JoinField.jsx';
import { InstallCard } from './Pwa.jsx';
import { AccountButton } from './Account.jsx';
import { HowLink, PrivacyLink } from './HowItWorks.jsx';
import { liftOff, loadPlane } from '../takeoff.js';
import { generateCode, newId, unreachable } from '../logic.js';
import { HEADLINE, HOW_PATH, SUB } from '../about.js';

const SLOW = 3000; // say that it's still trying
const HINTS = ['Your name', 'Who’s with you?', 'Anyone else?'];
const TROUBLE = {
  offline: [WifiOff, 'You’re offline'],
  silent: [WifiOff, 'Can’t connect'],
  refused: [CircleAlert, 'That didn’t work'],
};
// What was typed, while reading How it works or the privacy page
let draft = null;
const WIDE = '(min-width: 840px) and (min-height: 560px), (min-width: 600px) and (max-height: 559px)'; // headline beside the bill; otherwise it's above it, and scrolls into the bar

/** The bill that starts a trip: its name, who's in and the currency, all there from the start. An ordinary page: it's only as tall as what's on it. */
export default function FirstBill({ back, fresh, onAccount }) {
  const root = useRef(null);
  const [opening] = useState(() => fresh && !back && !getMet());
  const halves = useHalves(root, opening);
  useStatusBar();
  useEffect(() => {
    setMet();
    return () => forgetScroll('/'); // your trips come next: at the top, where the new trip is
  }, []);

  const [name, setName] = useState(draft?.name ?? '');
  const [currency, setCurrency] = useState(draft?.currency ?? '₹');
  const [rows, setRows] = useState(() => draft?.rows ?? startRows());
  const typed = useRef(null);
  typed.current = { name, currency, rows: rows.filter((r) => !r.gone).map((r) => ({ ...r, added: false })) };
  useEffect(() => {
    draft = null;
    return () => { if ([HOW_PATH, '/privacy'].includes(location.pathname)) draft = typed.current; };
  }, []);
  const [missing, setMissing] = useState(false);
  const [error, setError] = useState(null); // { at: 'name' or a line's id, text }: shown at that field
  const [trouble, setTrouble] = useState(null); // 'offline' | 'silent' | 'refused': not about what was typed, so a toast
  const [busy, setBusy] = useState(false);
  const [importing, setImporting] = useState(false);
  const live = rows.filter((r) => !r.gone);

  // Rows that were closed go for good once they have folded up
  useEffect(() => {
    const gone = rows.filter((r) => r.gone).map((r) => r.id);
    if (!gone.length) return undefined;
    const t = setTimeout(() => setRows((now) => now.filter((r) => !gone.includes(r.id))), 240);
    return () => clearTimeout(t);
  }, [rows]);

  const $ = (s) => root.current.querySelector(s);
  const inputs = () => [...root.current.querySelectorAll('.people-rows li:not(.closing) .pn')];
  const focused = () => document.activeElement?.closest?.('.people-rows li')?.dataset.id;

  // Scrolling: the headline fades while the pair rides up on the bill. Only transforms and opacity
  const bar = useRef(null);
  useLayoutEffect(() => {
    const go = () => {
      const L = Math.max(1, $('.h-right').offsetTop - bar.current.offsetHeight);
      const k = Math.min(1, Math.max(0, window.scrollY / L));
      const e = k * k * (3 - 2 * k);
      const [h1, sub, pair] = [$('.h-left h1'), $('.h-left .h-sub'), $('.h-cap .halves')];
      const small = 60 / pair.offsetHeight; // fits the bar; read before anything is written
      const stacked = !window.matchMedia(WIDE).matches;
      h1.style.opacity = stacked ? Math.min(1, Math.max(0, 1.5 - k * 2)) : '';
      h1.style.transform = stacked ? `scale(${1 - 0.25 * e})` : '';
      sub.style.opacity = stacked ? Math.min(1, Math.max(0, 1.4 - k * 2.4)) : '';
      pair.style.transform = stacked ? `scale(${1 - (1 - small) * e})` : '';
      const tools = $('.h-tools'); // the pair comes to sit there
      const room = (L - window.scrollY - 40) / 50; // only fades just before the pair gets there
      tools.style.opacity = stacked ? Math.min(1, Math.max(0, room)) : '';
      tools.style.visibility = stacked && room <= 0 ? 'hidden' : '';
      root.current.toggleAttribute('data-past', stacked && window.scrollY > L + 76 && !!$('.name').value.trim());
    };
    go();
    window.addEventListener('scroll', go, { passive: true });
    window.addEventListener('resize', go);
    return () => { window.removeEventListener('scroll', go); window.removeEventListener('resize', go); };
  }, []);

  const type = (id, value) => {
    setError(null);
    setTrouble(null);
    setRows((now) => tidyRows(now.map((r) => (r.id === id ? { ...r, name: value } : r)), id));
  };
  const leave = () => setTimeout(() => setRows((now) => tidyRows(now, focused())), 120);

  function remove(e, row, i) {
    const list = inputs();
    const next = list[i + 1] || list[i - 1];
    const was = document.activeElement;
    setError(null);
    setTrouble(null);
    if (i === 0) {
      if (was === e.currentTarget) list[0].focus({ preventScroll: true });
    } else if (was === list[i]) next.focus({ preventScroll: true }); // typing goes on, the keyboard stays open
    else if (was === e.currentTarget) {
      const x = (el) => el?.closest('li').querySelector('.pn-x:not([tabindex="-1"])');
      (x(list[i + 1]) || x(list[i - 1]) || next).focus({ preventScroll: true });
    }
    setRows((now) => tidyRows(removeRow(now, row.id), focused()));
  }

  function enter(e) {
    if (e.key !== 'Enter') return;
    e.preventDefault(); // goes to the next line instead of starting the trip
    const all = [$('.name'), ...inputs()];
    const after = all[all.indexOf(e.target) + 1];
    if (!after) return $('.h-start').focus();
    after.focus();
    return undefined;
  }

  const [plane, setPlane] = useState(null); // its picture
  const named = Boolean(name.trim());
  useEffect(() => { if (named && !plane) loadPlane().then(setPlane); }, [named]);

  const here = useRef(true);
  useEffect(() => { here.current = true; return () => { here.current = false; }; }, []);
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!busy) return undefined;
    const t = setTimeout(() => { setLift(overStart()); setSlow(true); }, SLOW);
    return () => { clearTimeout(t); setSlow(false); };
  }, [busy]);
  // The toast is at the bottom, like all others. On a short screen the Start button is there: then it's right above it
  const [lift, setLift] = useState(0);
  const overStart = () => {
    const { top, bottom } = $('.h-start').getBoundingClientRect();
    return bottom > innerHeight - 84 && top < innerHeight ? innerHeight - top + 10 : 0;
  };
  const fail = (what) => { setLift(overStart()); setTrouble(what); };
  useEffect(() => {
    if (!trouble) return undefined;
    const t = setTimeout(() => setTrouble(null), 7000); // as long as Undo
    return () => clearTimeout(t);
  }, [trouble]);
  // Connected again, or they change something: what it said is old news
  useEffect(() => {
    const clear = () => setTrouble(null);
    window.addEventListener('online', clear);
    return () => window.removeEventListener('online', clear);
  }, []);
  const tried = useRef({}); // the last try: the same trip again keeps its code, in case that one got through after all

  async function start(e) {
    e?.preventDefault();
    setError(null);
    setTrouble(null);
    const title = $('.name');
    if (!name.trim()) {
      setMissing(true);
      setError({ at: 'name', text: 'Give the trip a name first.' });
      title.focus();
      return undefined;
    }
    const people = namesOf(rows);
    const same = twice(people);
    if (same) {
      const { id } = live.filter((r) => r.name.trim().toLowerCase() === same.toLowerCase())[1];
      setError({ at: id, text: `Two people are called ${same}. Add an initial.` });
      return $(`[data-id="${id}"] .pn`).focus();
    }
    document.activeElement?.blur?.(); // closes the keyboard, which would hide the plane and what's said at the bottom
    if (!navigator.onLine) return fail('offline');
    setBusy(true);
    const since = Date.now();
    halves.hop();
    try {
      const trip = JSON.stringify([name.trim(), currency, people]);
      if (tried.current.trip !== trip) tried.current = { trip, code: generateCode(), list: people.map((n) => ({ id: newId(), name: n })) };
      const { list } = tried.current;
      const code = await createTrip({ name, currency, people: list, code: tried.current.code });
      setSeen(code, 0); // a trip made here: whatever others add is new
      rememberTrip(code, name.trim(), { people }); // its name shows while it loads
      // The first line is "Your name", so there's nothing to ask. Left empty: the trip asks who they are
      if (rows.find((r) => !r.gone).name.trim()) setMe(code, list[0].id);
      await prepareTrip(code, { fresh: true });
      await liftOff(root.current?.querySelector('.h-plane'), since);
      if (!here.current) return undefined; // they went elsewhere meanwhile: it's in their list
      title.classList.add('trip-name'); // glides to the top of the trip
      navigate(`/t/${code}`, { replace: back }); // going back then skips the empty bill
    } catch (err) {
      fail(!unreachable(err) ? 'refused' : navigator.onLine ? 'silent' : 'offline');
      setBusy(false);
    }
    return undefined;
  }

  return (
    <>
    <World opening={opening} gather={busy} onPaid={halves.hop} />
    <div className="home bill-page" ref={root}>
      <div className="h-cover" />
      <div className="h-bar" ref={bar}>
        {back
          ? <button className="h-brand h-back" onClick={() => navigate('/')} aria-label="Back to your trips"><ChevronLeft size={24} aria-hidden="true" /><Brand /></button>
          : <div className="h-brand"><Brand /></div>}
        <b className="h-title" aria-hidden="true">{name}</b>
        <div className="h-tools"><HowLink /><AccountButton onClick={onAccount} /></div>
      </div>

      <div className="h-wide">
        <div className="h-left">
          <h1>{HEADLINE}</h1>
          <p className="h-sub">{SUB}</p>
        </div>

        <div className="h-right">
          <div className="h-cap"><Halves /></div>
          <form className="bill-form" onSubmit={start} noValidate>
            <input
              className="name"
              value={name}
              onChange={(e) => { setName(e.target.value); setTrouble(null); if (missing && e.target.value.trim()) { setMissing(false); setError(null); } }}
              onKeyDown={enter}
              placeholder="Name your trip"
              aria-label="Trip name"
              aria-invalid={missing}
              autoComplete="off"
              enterKeyHint="next"
              maxLength={80}
            />
            <Collapse>{error?.at === 'name' && <p className="bill-error" role="alert">{error.text}</p>}</Collapse>
            <hr className="cut" />
            <ul className="people-rows" aria-label="Who’s in?">
              {rows.map((r) => {
                const i = live.indexOf(r);
                const typed = r.name.trim();
                return (
                  <li key={r.id} data-id={r.id} className={`collapse ${r.added ? 'animate' : ''} ${r.gone ? 'closing' : ''} ${typed ? 'has' : ''}`} inert={r.gone}>
                    <div className="collapse-in">
                      <div className="bill-row">
                        <span className="dot" aria-hidden="true"><b style={{ backgroundColor: colorAt(Math.max(i, 0)) }}>{[...typed][0]?.toUpperCase()}</b></span>
                        <input
                          className="pn"
                          value={r.name}
                          onChange={(e) => type(r.id, e.target.value)}
                          onKeyDown={enter}
                          onBlur={leave}
                          placeholder={HINTS[Math.min(Math.max(i, 0), 2)]}
                          aria-label={i > 0 ? `Person ${i + 1}` : 'Your name'}
                          aria-invalid={error?.at === r.id || undefined}
                          autoComplete="off"
                          enterKeyHint="next"
                          maxLength={40}
                        />
                        <span className="pn-end">
                          <button
                            type="button"
                            className="pn-x"
                            tabIndex={typed ? 0 : -1}
                            aria-label={`${i > 0 ? 'Remove' : 'Clear'} ${typed}`}
                            // Don't take the focus from the field being typed in: the keyboard would close
                            onMouseDown={(e) => document.activeElement?.matches('.pn') && e.preventDefault()}
                            onClick={(e) => remove(e, r, i)}
                          >
                            <X size={20} />
                          </button>
                        </span>
                      </div>
                      <Collapse>{error?.at === r.id && <p className="bill-error" role="alert">{error.text}</p>}</Collapse>
                    </div>
                  </li>
                );
              })}
            </ul>
            <div className="h-end">
              <hr className="cut" />
              <label className="bill-currency">
                <span>Currency</span>
                <select value={currency} onChange={(e) => { setCurrency(e.target.value); setTrouble(null); }}>
                  {CURRENCIES.map(([sym, label]) => <option key={label} value={sym}>{label}</option>)}
                </select>
              </label>
              <button className="h-go h-start" disabled={busy}>{plane && <img className="h-plane" src={plane} alt="" />}{busy ? 'Starting…' : 'Start the trip'}</button>
            </div>
          </form>

        </div>

        {/* For a trip that's already there */}
        <div className="h-more">
          <section aria-label="Open a trip"><JoinField /></section>
          <div className="h-foot">
            <button type="button" className="h-link import-link" onClick={() => setImporting(true)}>Import from Splitwise</button>
            <PrivacyLink>Privacy</PrivacyLink>
          </div>
        </div>
      </div>
      {/* Last: the browser offers installing a moment after load, which would push things down */}
      <InstallCard />
    </div>
    <Toast
      toast={trouble
        ? { id: trouble, lift, icon: TROUBLE[trouble][0], bad: true, message: TROUBLE[trouble][1], action: ['Try again', () => start()] }
        : slow && { id: 'slow', lift, icon: Wifi, message: 'Slow connection. Still trying…' }}
    />
    {importing && <ImportSheet onClose={() => setImporting(false)} />}
    </>
  );
}
