import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ChevronRight, Eye, X } from 'lucide-react';
import { flushSync } from 'react-dom';
import { prepareTrip } from '../api.js';
import { cameFrom, navigate } from '../router.js';
import { getRecent, setRecent as saveRecent } from '../storage.js';
import { whoLine } from '../names.js';
import { useMedia } from '../useMedia.js';
import { Toast } from './ui.jsx';
import { Halves, useHalves } from './Halves.jsx';
import { AccountButton } from './Account.jsx';
import { HowLink } from './HowItWorks.jsx';
import { Brand, calm, useStatusBar } from './HomeParts.jsx';
import JoinField from './JoinField.jsx';
import { InstallCard } from './Pwa.jsx';
import World from './World.jsx';
import TripGlance from './TripGlance.jsx';

let listAt = 0; // on a computer the list scrolls on its own: where it was, for coming back

/** Undo for taking a trip off the list: without its code or link there's no other way back in. */
export function RemovedToast({ undo, setUndo, show }) {
  useEffect(() => {
    if (!undo) return undefined;
    const t = setTimeout(() => setUndo(null), 7000);
    return () => clearTimeout(t);
  }, [undo, setUndo]);
  const back = () => { saveRecent(undo.list); show(undo.list, null); };
  return <Toast toast={undo && { id: undo.code, message: 'Removed from this list', undo: back }} />;
}

/** The trips on this device as a pile of torn bills. Scrolling lets the pile grow and the headline shrink into the bar. */
export default function TripPile({ recent, show, onAccount }) {
  const root = useRef(null);
  const halves = useHalves(root);
  useStatusBar();
  const [editing, setEditing] = useState(false);
  const [leaving, setLeaving] = useState([]); // codes of the ones folding up
  // Only once they're off the list: with the last one, the page changes a moment later and it would flash back
  useEffect(() => setLeaving((l) => (l.length ? l.filter((c) => recent.some((t) => t.code === c)) : l)), [recent]);
  const [opened, setOpened] = useState(cameFrom); // this bill turns into the trip's balance card, and back
  const opening = useRef(false);
  // On a computer: the trip shown beside the list. The mouse has to rest on another one for a moment, so moving across the list doesn't flicker
  const wide = useMedia('(min-width: 840px) and (min-height: 560px)');
  const [pointed, setPointed] = useState(cameFrom);
  const picked = recent.find((t) => t.code === pointed) || recent[0];
  const resting = useRef();
  const [many] = useState(recent.length > 2); // smaller ones on a computer. For the whole visit, or they'd all jump when one is taken off
  // Going through the list with the keyboard scrolls it under a mouse that lies still: that isn't pointing. Until the mouse moves
  const keys = useRef(null);
  const enter = (e, t) => {
    if (e.pointerType !== 'mouse') return;
    if (keys.current) keys.current.at ??= [e.screenX, e.screenY];
    else point(t, 90);
  };
  const move = (e, t) => {
    const at = keys.current?.at;
    if (!keys.current || (at && at[0] === e.screenX && at[1] === e.screenY)) return;
    keys.current = null;
    if (e.pointerType === 'mouse') point(t, 90);
  };
  const point = (t, ms) => { clearTimeout(resting.current); if (wide) resting.current = setTimeout(() => setPointed(t.code), ms); };
  useEffect(() => () => clearTimeout(resting.current), []);

  useLayoutEffect(() => {
    const $ = (s) => root.current.querySelector(s);
    const [tools, bar, h1, sub, brand, pair, list, pin, hero] = ['.h-tools', '.h-bar', '.h-bar h1', '.h-bar .h-sub', '.h-brand span', '.h-cap .halves', '.pile', '.h-pin', '.h-hero'].map($);
    list.scrollTop = listAt;
    let D = 0; // how far the headline shrinks; 0 = no room for it (phone held sideways)
    let phone = true;
    let lastY = window.scrollY;
    let run = 0;
    const began = performance.now();

    const draw = () => {
      const y = window.scrollY;
      const k = !D ? 1 : Math.min(1, Math.max(0, y / D));
      const e = k * k * (3 - 2 * k);
      const set = (el, transform, opacity) => { el.style.transform = phone ? transform : ''; el.style.opacity = phone ? opacity : ''; };
      set(h1, `translate(${46 * e}px, ${-58 * e}px) scale(${1 - 0.625 * e})`, 1);
      set(sub, `translateY(${-26 * k}px)`, Math.max(0, 1 - k * 2.6));
      set(brand, '', Math.max(0, 1 - k * 2.2));
      set(tools, '', Math.max(0, 1 - k * 2.2)); // the pair comes to sit there
      tools.style.visibility = phone && k > 0.46 ? 'hidden' : '';
      set(pair, `scale(${1 - 0.46 * e})`, 1);
    };
    // Scrolling down puts the code field away, up brings it back; it's there at both ends of the list
    const tuck = () => {
      const y = window.scrollY;
      const by = y - lastY;
      lastY = y;
      if (performance.now() - began < 300) return; // the page going back to where it was, not a finger
      run = Math.sign(by) === Math.sign(run) ? run + by : by;
      const end = document.documentElement.scrollHeight - window.innerHeight;
      if (y < 24 || y > end - 74 || run < -14) pin.classList.remove('tuck');
      else if (run > 14 && phone && D && !pin.contains(document.activeElement)) pin.classList.add('tuck');
    };
    const measure = () => {
      phone = pair.offsetWidth > 0;
      D = hero.offsetHeight;
      // A list only a little too long gets some room, so the headline can always shrink all the way
      list.style.paddingBottom = '';
      const over = document.documentElement.scrollHeight - document.documentElement.clientHeight;
      if (phone && over > 0 && over < D) list.style.paddingBottom = `${parseFloat(getComputedStyle(list).paddingBottom) + D - over}px`;
      draw();
    };
    const onScroll = () => { draw(); tuck(); };
    // Let go halfway: finish the move one way or the other
    const onEnd = () => {
      const y = window.scrollY;
      if (phone && y > 2 && y < D - 2) window.scrollTo({ top: y > D / 2 ? D : 0, behavior: calm() });
    };
    const untuck = () => pin.classList.remove('tuck');
    const onList = () => { listAt = list.scrollTop; };
    measure();
    const sizes = new ResizeObserver(measure);
    sizes.observe(bar);
    for (const li of list.children) sizes.observe(li);
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('scrollend', onEnd);
    window.addEventListener('resize', measure);
    list.addEventListener('scroll', onList, { passive: true });
    pin.addEventListener('focusin', untuck);
    return () => {
      sizes.disconnect();
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('scrollend', onEnd);
      window.removeEventListener('resize', measure);
      list.removeEventListener('scroll', onList);
      pin.removeEventListener('focusin', untuck);
    };
  }, [recent]);

  const open = async (t) => {
    if (opening.current) return; // tapped twice
    opening.current = true;
    await prepareTrip(t.code, { view: Boolean(t.view) });
    if (!root.current) return; // left in the meantime
    flushSync(() => setOpened(t.code));
    navigate(`/${t.view ? 'v' : 't'}/${t.code}`);
  };
  const remove = (t) => {
    setLeaving((l) => [...l, t.code]);
    setTimeout(() => {
      const list = getRecent(); // not `recent`: another one may have gone meanwhile
      const next = list.filter((x) => x.code !== t.code);
      saveRecent(next);
      show(next, { list, code: t.code });
    }, 240);
  };

  return (
    <>
    <World back onPaid={halves.hop} />
    <div className="home pile-page" ref={root}>
      <div className="h-cover" />
      <header className="h-bar">
        <div className="h-brand"><Brand /></div>
        <div className="h-tools"><HowLink /><AccountButton onClick={onAccount} /></div>
        <h1>Your trips</h1>
        <p className="h-sub">Pick one to open it.</p>
        <Halves />
      </header>
      <div className="h-hero" />
      <div className="h-sheet">
        <div className="h-cap"><Halves /></div>
        <ul className={`pile ${many ? 'many' : ''} ${editing ? 'editing' : ''}`}>
          {recent.map((t, i) => (
            <li key={t.code} style={{ zIndex: recent.length - i }} className={`collapse tone-${i % 3} ${leaving.includes(t.code) ? 'closing' : ''}`} inert={leaving.includes(t.code)}>
              <div className="collapse-in">
                <div className={`stub ${opened === t.code ? 'opened' : ''} ${wide && picked === t ? 'picked' : ''}`} onPointerEnter={(e) => enter(e, t)} onPointerMove={(e) => move(e, t)} onPointerLeave={() => clearTimeout(resting.current)}>
                  <button className="stub-open" onFocus={() => { keys.current = {}; point(t, 0); }} onPointerDown={() => prepareTrip(t.code, { view: Boolean(t.view) })} onClick={() => open(t)}>
                    <span className={`stub-name ${opened === t.code ? 'trip-name' : ''}`}>{t.name || 'Trip'}</span>
                    {t.view
                      ? <small className="view-tag"><Eye size={14} aria-hidden="true" /> View only</small>
                      : <small className={t.people?.length ? '' : 'mono'}>{t.people?.length ? whoLine(t.people) : t.code}</small>}
                  </button>
                  <ChevronRight className="stub-go" size={24} strokeWidth={2.6} aria-hidden="true" />
                  {wide && <i className="stub-mark" />}
                  <button className="stub-x" tabIndex={editing ? 0 : -1} aria-hidden={!editing} aria-label={`Remove ${t.name} from this list`} onClick={() => remove(t)}><X size={22} /></button>
                </div>
              </div>
            </li>
          ))}
          <li className="pile-end">
            <button className="h-link" onClick={() => setEditing(!editing)}>{editing ? 'Done' : 'Edit this list'}</button>
            <InstallCard />
          </li>
        </ul>
        <div className="h-pin">
          <button className="h-go" onClick={() => navigate('/new')}>Start a new trip</button>
          <JoinField />
        </div>
      </div>
      {wide && <TripGlance trip={picked} onOpen={() => open(picked)} />}
    </div>
    </>
  );
}
