import { useEffect, useLayoutEffect, useRef } from 'react';
import { navigate } from '../router.js';
import { setRecent as saveRecent } from '../storage.js';
import { useBreeze } from '../useBreeze.js';
import { useTripList } from '../useTripList.js';
import { Toast } from './ui.jsx';
import { Halves, useHalves } from './Halves.jsx';
import { AccountButton } from './Account.jsx';
import { HowLink } from './HowItWorks.jsx';
import { Brand, calm, useStatusBar } from './HomeParts.jsx';
import JoinField from './JoinField.jsx';
import PicBills from './PicBills.jsx';
import { InstallCard } from './Pwa.jsx';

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

/**
 * Phones: the trips on this device as picture bills, like the wall on a computer. Scrolling shrinks the headline into the bar.
 * Start a new trip and the code field stay at the bottom of the screen; the field makes room on the way down.
 */
export default function TripPhone({ recent, show, onAccount }) {
  const root = useRef(null);
  useHalves(root);
  useStatusBar();
  const list = useTripList(recent, show);
  const { editing, setEditing } = list;
  const rider = useRef({ hold: 0 }); // the halves stand on the first bill, so they float along with it
  useBreeze(root, { off: editing, list: recent.map((t) => t.code).join(), rider });

  useLayoutEffect(() => {
    const $ = (s) => root.current.querySelector(s);
    const [tools, bar, h1, sub, brand, pair, body, edge, pin, hero] = ['.h-tools', '.h-bar', '.h-bar h1', '.h-bar .h-sub', '.h-brand span', '.h-cap .halves', '.phone-trips', '.h-cover i', '.h-pin', '.h-hero'].map($);
    let D = 0; // how far the headline shrinks; 0 = no room for it (phone held sideways)
    let lastY = window.scrollY;
    let run = 0;
    const began = performance.now();

    rider.current.el = pair;

    const draw = () => {
      const y = window.scrollY;
      const k = !D ? 1 : Math.min(1, Math.max(0, y / D));
      const e = k * k * (3 - 2 * k);
      const set = (el, transform, opacity) => { el.style.transform = transform; el.style.opacity = opacity; };
      set(h1, `translate(${46 * e}px, ${-58 * e}px) scale(${1 - 0.625 * e})`, 1);
      set(sub, `translateY(${-26 * k}px)`, Math.max(0, 1 - k * 2.6));
      set(brand, '', Math.max(0, 1 - k * 2.2));
      set(tools, '', Math.max(0, 1 - k * 2.2)); // the pair comes to sit there
      tools.style.visibility = k > 0.46 ? 'hidden' : '';
      set(pair, `scale(${1 - 0.46 * e})`, 1);
      rider.current.hold = Math.min(1, (1 - k) * 4); // on the bar they stand still
      edge.style.opacity = Math.max(0, k * 20 - 19); // what they stand on there, since there's room between the bills
    };
    // Scrolling down puts the code field away, the least bit up brings it back; it's there at both ends of the list
    const tuck = () => {
      const y = window.scrollY;
      const by = y - lastY;
      lastY = y;
      if (performance.now() - began < 300) return; // the page going back to where it was, not a finger
      run = Math.sign(by) === Math.sign(run) ? run + by : by;
      const end = document.documentElement.scrollHeight - window.innerHeight;
      if (y < 24 || y > end - 74 || run < -3) pin.classList.remove('tuck');
      else if (run > 10 && D && !pin.contains(document.activeElement)) pin.classList.add('tuck');
    };
    const measure = () => {
      D = hero.offsetHeight;
      // A list only a little too long gets some room, so the headline can always shrink all the way
      body.style.paddingBottom = '';
      const over = document.documentElement.scrollHeight - document.documentElement.clientHeight;
      if (over > 0 && over < D) body.style.paddingBottom = `${parseFloat(getComputedStyle(body).paddingBottom) + D - over}px`;
      draw();
    };
    const onScroll = () => { draw(); tuck(); };
    // Let go halfway: finish the move one way or the other
    const onEnd = () => {
      const y = window.scrollY;
      if (y > 2 && y < D - 2) window.scrollTo({ top: y > D / 2 ? D : 0, behavior: calm() });
    };
    const untuck = () => pin.classList.remove('tuck');
    measure();
    const sizes = new ResizeObserver(measure);
    sizes.observe(bar);
    for (const part of body.children) sizes.observe(part);
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('scrollend', onEnd);
    window.addEventListener('resize', measure);
    pin.addEventListener('focusin', untuck);
    return () => {
      sizes.disconnect();
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('scrollend', onEnd);
      window.removeEventListener('resize', measure);
      pin.removeEventListener('focusin', untuck);
    };
  }, [recent]);

  return (
    <div className="home phone-page" ref={root}>
      <div className="h-cover"><i /></div>
      <header className="h-bar">
        <div className="h-brand"><Brand /></div>
        <div className="h-tools"><HowLink /><AccountButton onClick={onAccount} /></div>
        <h1>Your trips</h1>
        <p className="h-sub">Pick one to open it.</p>
      </header>
      <div className="h-hero" />
      <div className="h-sheet">
        <div className="h-cap"><Halves /></div>
        <div className="phone-trips">
          <PicBills recent={recent} list={list} />
          <div className="wall-end">
            <button className="h-link" onClick={() => setEditing(!editing)}>{editing ? 'Done' : 'Edit this list'}</button>
            <InstallCard />
          </div>
        </div>
        <div className="h-pin">
          <button className="h-go" onClick={() => navigate('/new')}>Start a new trip</button>
          <JoinField />
        </div>
      </div>
    </div>
  );
}
