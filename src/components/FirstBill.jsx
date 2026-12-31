import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { ChevronLeft, X } from 'lucide-react';
import { createTrip, prepareTrip } from '../api.js';
import { forgetScroll, navigate } from '../router.js';
import { getMet, rememberTrip, setMet, setSeen } from '../storage.js';
import { namesOf, removeRow, startRows, tidyRows, twice } from '../names.js';
import { CURRENCIES, colorAt } from './ui.jsx';
import { Collapse } from './motion.jsx';
import { Halves, useHalves } from './Halves.jsx';
import { Brand, calm, useStatusBar } from './HomeParts.jsx';
import { RemovedToast } from './TripPile.jsx';
import ImportSheet from './ImportSheet.jsx';
import JoinField from './JoinField.jsx';
import { InstallCard } from './Pwa.jsx';
import { AccountButton } from './Account.jsx';
import { HowLink, PrivacyLink } from './HowItWorks.jsx';
import { HEADLINE, HOW_PATH, SUB } from '../about.js';

const HINTS = ['Your name', 'Who’s with you?', 'Anyone else?'];
// What was typed, while reading How it works or the privacy page
let draft = null;
const LINE = 46; // height of one name on the bill
const WIDE = '(min-width: 840px) and (min-height: 560px), (min-width: 600px) and (max-height: 559px)'; // headline beside the bill: nothing lifts

/** The bill that starts a trip. First its name, then who's in; it then lifts up to the top bar, and pulling down brings the headline back. */
export default function FirstBill({ back, setRecent, undo, setUndo, onAccount }) {
  const root = useRef(null);
  const [opening] = useState(() => !back && !getMet());
  const halves = useHalves(root, opening);
  useStatusBar();
  useEffect(() => {
    setMet();
    return () => forgetScroll('/'); // the pile comes next: at its top, where the new trip is
  }, []);

  const [name, setName] = useState(draft?.name ?? '');
  const [currency, setCurrency] = useState(draft?.currency ?? '₹');
  const [rows, setRows] = useState(() => draft?.rows ?? startRows());
  // Two steps: the trip's name, then who's in and the currency. Only the button (or Enter) goes on, never typing
  const [open, setOpen] = useState(() => !!draft?.open);
  const typed = useRef(null);
  typed.current = { name, currency, open, rows: rows.filter((r) => !r.gone).map((r) => ({ ...r, added: false })) };
  useEffect(() => {
    draft = null;
    return () => { if ([HOW_PATH, '/privacy'].includes(location.pathname)) draft = typed.current; };
  }, []);
  const [missing, setMissing] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [importing, setImporting] = useState(false);
  const [many, setMany] = useState(false); // more names than fit: the bill can lift, Start stays in view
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
      const lifts = !window.matchMedia(WIDE).matches;
      const more = $('.h-more');
      const covered = lifts && $('.bill-form').getBoundingClientRect().bottom > more.getBoundingClientRect().top + 12;
      more.toggleAttribute('data-tuck', covered);
      h1.style.opacity = lifts ? Math.max(0, 1 - k * 1.7) : '';
      h1.style.transform = lifts ? `scale(${1 - 0.25 * e})` : '';
      sub.style.opacity = lifts ? Math.max(0, 1 - k * 2.6) : '';
      pair.style.transform = lifts ? `scale(${1 - (1 - small) * e})` : '';
      const tools = $('.h-tools'); // the pair comes to sit there
      tools.style.opacity = lifts ? Math.max(0, 1 - k * 2.2) : '';
      tools.style.visibility = lifts && k > 0.46 ? 'hidden' : '';
      root.current.toggleAttribute('data-past', lifts && window.scrollY > L + 76 && !!$('.name').value.trim());
    };
    go();
    window.addEventListener('scroll', go, { passive: true });
    window.addEventListener('resize', go);
    const grows = new ResizeObserver(go); // names were added
    grows.observe($('.bill-form'));
    return () => { grows.disconnect(); window.removeEventListener('scroll', go); window.removeEventListener('resize', go); };
  }, []);

  // A new line: once the bill no longer fits, lift it, then keep the empty line above Start or the keyboard
  const count = live.length;
  const keep = useRef(null);
  keep.current = () => {
    const seen = Math.min(window.innerHeight - $('.h-end').offsetHeight, (window.visualViewport?.height || 1e4) - 8);
    const bottom = $('.people-rows').getBoundingClientRect().top + window.scrollY + 12 + LINE * count;
    if (bottom + 6 <= seen) return;
    const top = Math.max(room(), bottom + 8 - seen);
    if (top > window.scrollY + 1) window.scrollTo({ top, behavior: calm() });
  };
  const before = useRef(count);
  useLayoutEffect(() => {
    if (count > before.current) keep.current();
    before.current = count;
  }, [count]);

  // Room for the bill to lift all the way; returns how far that is (0 beside the headline, where nothing lifts)
  const room = () => {
    if (window.matchMedia(WIDE).matches) return 0;
    const lift = $('.h-right').offsetTop - bar.current.offsetHeight;
    root.current.style.setProperty('--lift', `${lift}px`);
    root.current.classList.add('many');
    setMany(true);
    return lift;
  };

  // The keyboard opens for the trip's name: move once, then, so the button is above it and nothing moves while typing
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return undefined;
    let t;
    let tall = vv.height;
    const show = () => {
      const opens = vv.height < tall - 120;
      tall = vv.height;
      if (!opens || !document.activeElement?.matches('.bill-form .name')) return;
      const over = $('.h-start').getBoundingClientRect().bottom + 12 - vv.offsetTop - vv.height;
      if (over > 0) window.scrollTo({ top: Math.min(room(), window.scrollY + over), behavior: calm() });
    };
    const go = () => { clearTimeout(t); t = setTimeout(show, 80); };
    vv.addEventListener('resize', go);
    return () => { clearTimeout(t); vv.removeEventListener('resize', go); };
  }, []);

  // On to who's in. On phones the bill lifts right away, so it stays put while the names are typed
  function next() {
    flushSync(() => setOpen(true));
    const list = inputs();
    (list.find((el) => !el.value) || list.at(-1)).focus({ preventScroll: true });
    const lift = window.matchMedia('(pointer: coarse)').matches ? room() : 0;
    if (lift > window.scrollY) window.scrollTo({ top: lift, behavior: calm() });
    else keep.current();
  }

  const type = (id, value) => {
    setError('');
    setRows((now) => tidyRows(now.map((r) => (r.id === id ? { ...r, name: value } : r)), id));
  };
  const leave = () => setTimeout(() => setRows((now) => tidyRows(now, focused())), 120);

  function remove(e, row, i) {
    const list = inputs();
    const next = list[i + 1] || list[i - 1];
    const was = document.activeElement;
    setError('');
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
    if (!open) return $('.bill-form').requestSubmit();
    const all = [$('.name'), ...inputs()];
    const after = all[all.indexOf(e.target) + 1];
    if (!after) return $('.h-start').focus({ preventScroll: true });
    const last = after === all.at(-1);
    after.focus({ preventScroll: last });
    if (last) keep.current();
    return undefined;
  }

  async function start(e) {
    e.preventDefault();
    setError('');
    const title = $('.name');
    if (!name.trim()) {
      setMissing(true);
      setError('Give the trip a name first.');
      const lift = $('.h-right').offsetTop - bar.current.offsetHeight;
      title.focus({ preventScroll: true });
      if (window.scrollY > lift) window.scrollTo({ top: lift, behavior: calm() });
      return;
    }
    if (!open) return next();
    const people = namesOf(rows);
    const same = twice(people);
    if (same) return setError(`Two people are called ${same}. Add an initial to tell them apart.`);
    setBusy(true);
    halves.hop();
    try {
      const code = await createTrip({ name, currency, people });
      setSeen(code, 0); // a trip made here: whatever others add is new
      rememberTrip(code, name.trim(), { people }); // its name shows while it loads
      await prepareTrip(code, { fresh: true });
      title.classList.add('trip-name'); // glides to the top of the trip
      navigate(`/t/${code}`, { replace: back }); // going back then skips the empty bill
    } catch (err) {
      setError(/offline|unavailable|network/i.test(err.message || '')
        ? "Can't reach the server. Check your internet connection and try again."
        : err.message || 'Something went wrong');
      setBusy(false);
    }
    return undefined;
  }

  return (
    <>
    <div className={`home bill-page ${many ? 'many' : ''}`} ref={root}>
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
              onChange={(e) => { setName(e.target.value); if (missing && e.target.value.trim()) { setMissing(false); setError(''); } }}
              onKeyDown={enter}
              placeholder="Name your trip"
              aria-label="Trip name"
              aria-invalid={missing}
              autoComplete="off"
              enterKeyHint="next"
              maxLength={80}
            />
            <hr className="cut" />
            <Collapse>
              {open && (
                  <ul className="people-rows" aria-label="Who’s in?">
                    {rows.map((r) => {
                      const i = live.indexOf(r);
                      const typed = r.name.trim();
                      return (
                        <li key={r.id} data-id={r.id} className={`collapse ${r.added ? 'animate' : ''} ${r.gone ? 'closing' : ''} ${typed ? 'has' : ''}`} inert={r.gone}>
                          <div className="collapse-in bill-row">
                            <span className="dot" aria-hidden="true"><b style={{ backgroundColor: colorAt(Math.max(i, 0)) }}>{[...typed][0]?.toUpperCase()}</b></span>
                            <input
                              className="pn"
                              value={r.name}
                              onChange={(e) => type(r.id, e.target.value)}
                              onKeyDown={enter}
                              onBlur={leave}
                              placeholder={HINTS[Math.min(Math.max(i, 0), 2)]}
                              aria-label={i > 0 ? `Person ${i + 1}` : 'Your name'}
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
                        </li>
                      );
                    })}
                  </ul>
              )}
            </Collapse>
            <div className="h-end">
              <Collapse>
                {open && (
                  <>
                    <hr className="cut" />
                    <label className="bill-currency">
                      <span>Currency</span>
                      <select value={currency} onChange={(e) => setCurrency(e.target.value)}>
                      {CURRENCIES.map(([sym, label]) => <option key={label} value={sym}>{label}</option>)}
                    </select>
                    </label>
                  </>
                )}
              </Collapse>
              <Collapse>{error && <p className="bill-error" role="alert">{error}</p>}</Collapse>
              {/* A quick double tap on "Add people" must not start the trip too. No preventDefault on mousedown: on phones it leaves the button looking pressed */}
              <button className="h-go h-start" disabled={busy} onClick={(e) => { if (open && e.detail > 1) { e.preventDefault(); next(); } }}>
                <span key={open} className={open ? 'h-next' : undefined}>{busy ? 'Starting…' : open ? 'Start the trip' : 'Add people'}</span>
              </button>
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
    {importing && <ImportSheet onClose={() => setImporting(false)} />}
    <RemovedToast undo={undo} setUndo={setUndo} setRecent={setRecent} />
    </>
  );
}
