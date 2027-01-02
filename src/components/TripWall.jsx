import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Eye, Plus, X } from 'lucide-react';
import { tripOnDevice } from '../api.js';
import { formatMoney, shortMoney, splitDeleted } from '../logic.js';
import { whoLine } from '../names.js';
import { navigate } from '../router.js';
import { SCENES, hillDrop, pictureOf } from '../scene.js';
import { getSum, setSum } from '../storage.js';
import { afterTransition } from '../transition.js';
import { useBreeze } from '../useBreeze.js';
import { useTripList } from '../useTripList.js';
import { AccountButton } from './Account.jsx';
import { Brand, useStatusBar } from './HomeParts.jsx';
import { HowLink } from './HowItWorks.jsx';
import JoinField from './JoinField.jsx';
import { InstallCard } from './Pwa.jsx';
import World from './World.jsx';
import cab from '../images/things/thing-cab.webp';
import case_mint from '../images/things/thing-case_mint.webp';
import case_white from '../images/things/thing-case_white.webp';
import hotel from '../images/things/thing-hotel.webp';
import house from '../images/things/thing-house.webp';
import palm from '../images/things/thing-palm.webp';
import parasol from '../images/things/thing-parasol.webp';
import pine from '../images/things/thing-pine.webp';
import pizza from '../images/things/thing-pizza.webp';
import plane from '../images/things/thing-plane.webp';
import stand from '../images/things/thing-stand.webp';
import tower from '../images/things/thing-tower.webp';
import tree from '../images/things/thing-tree.webp';

const PICTURES = { cab, case_mint, case_white, hotel, house, palm, parasol, pine, pizza, plane, stand, tower, tree };
const HILL = 34; // how high it is in the middle; home.css has the same (--hill)
const GLIDE = { duration: 260, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' };
const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** "Your trips" on a computer: a wall of picture bills. Each has its own place on a hill (scene.js) and floats in a soft breeze (useBreeze.js). */
export default function TripWall({ recent, show, onAccount }) {
  const root = useRef(null);
  const wall = useRef(null);
  useStatusBar();
  const { editing, setEditing, leaving, opened, ready, open, remove } = useTripList(recent, show);
  const codes = recent.map((t) => t.code).join();
  useBreeze(root, { off: editing, list: codes });
  const looked = useSums(recent);

  // One comes or goes: the others glide to their new places
  const places = useRef(null);
  const measure = () => new Map([...wall.current.children].map((li) => [li.dataset.code, { x: li.offsetLeft, y: li.offsetTop, w: li.offsetWidth }]));
  useLayoutEffect(() => {
    const was = places.current;
    places.current = measure();
    if (!was || still()) return;
    for (const li of wall.current.children) {
      const a = was.get(li.dataset.code);
      const b = places.current.get(li.dataset.code);
      if (!a) li.animate([{ opacity: 0, transform: 'scale(0.9)' }, { opacity: 1, transform: 'none' }], GLIDE);
      else if (a.x !== b.x || a.y !== b.y || a.w !== b.w) li.animate([{ transform: `translate(${a.x - b.x}px, ${a.y - b.y}px)`, opacity: a.w === b.w ? 1 : 0 }, { transform: 'none', opacity: 1 }], GLIDE);
    }
  }, [codes]);
  useEffect(() => {
    const sizes = new ResizeObserver(() => { places.current = measure(); });
    sizes.observe(wall.current);
    return () => sizes.disconnect();
  }, []);

  // Pictures that aren't there yet fade in. From the browser's cache they're there at once, for the way back from a trip
  useLayoutEffect(() => {
    root.current.dataset.ready = '';
    if (still()) return;
    for (const img of root.current.querySelectorAll('.scene img')) if (!img.complete) img.addEventListener('load', () => img.animate([{ opacity: 0 }, { opacity: 1 }], 200), { once: true });
  }, []);

  return (
    <div className="wall-room">
      <div className="home wall-page" ref={root}>
        <header className="h-bar">
          <div className="h-brand"><Brand /></div>
          <div className="h-tools"><HowLink /><AccountButton onClick={onAccount} /></div>
        </header>
        <div className="wall-head">
          <h1>Your trips</h1>
          <JoinField />
          <button className="h-go" onClick={() => navigate('/new')}><Plus size={21} strokeWidth={2.6} aria-hidden="true" />Start a new trip</button>
        </div>
        <ul className={`wall ${editing ? 'editing' : ''}`} ref={wall}>
          {recent.map((t, i) => {
            const going = leaving.includes(t.code);
            const { scene, hue } = pictureOf(t);
            const mine = opened === t.code;
            return (
              <li key={t.code} data-code={t.code} className={going ? 'closing' : ''} inert={going}>
                <div className={`pic-bill hue-${hue} ${mine ? 'opened' : ''}`}>
                  <button className="pic-open" onPointerDown={() => ready(t)} onClick={() => open(t)}>
                    <Scene name={scene} big={!i} />
                    <span className="pic-paper">
                      <span className={`pic-name ${mine ? 'trip-name' : ''}`} title={t.name}>{t.name || 'Trip'}</span>
                      {t.view
                        ? <small className="view-tag"><Eye size={14} aria-hidden="true" /> View only</small>
                        : <small className={t.people?.length ? '' : 'mono'}>{t.people?.length ? whoLine(t.people) : t.code}</small>}
                      <Sum sum={getSum(t.code)} looked={looked} />
                    </span>
                  </button>
                  <button className="pic-x" tabIndex={editing ? 0 : -1} aria-hidden={!editing} aria-label={`Remove ${t.name} from this list`} onClick={() => remove(t)}><X size={20} /></button>
                </div>
              </li>
            );
          })}
        </ul>
        <div className="wall-end">
          <button className="h-link" onClick={() => setEditing(!editing)}>{editing ? 'Done' : 'Edit this list'}</button>
          <InstallCard />
        </div>
      </div>
      <World back />
    </div>
  );
}

function Scene({ name, big }) {
  const { things, more } = SCENES[name];
  const size = big ? 1.12 : 1;
  return (
    <span className="scene" aria-hidden="true">
      <span className="sky" />
      {(big ? [...things, ...more] : things).map((p) => (
        <img
          key={p.name + p.x}
          data-name={p.name}
          src={PICTURES[p.name]}
          alt=""
          decoding="sync"
          draggable="false"
          style={{ left: `${p.x}%`, height: Math.round(p.h * size), bottom: Math.round(HILL - hillDrop(p.x, HILL) - 4 + p.up * size) }}
        />
      ))}
    </span>
  );
}

/** What the trip cost in all, as this device last saw it. The full amount is on the trip's own page, and in the tooltip here. */
function Sum({ sum, looked }) {
  if (!sum) return <span className="pic-sum">{looked && <span className="late">Open it to see the total</span>}</span>;
  if (!sum.total) return <span className="pic-sum"><span>No expenses yet</span></span>;
  return <span className="pic-sum"><span>Total spent</span><b title={formatMoney(sum.total, sum.currency)}>{shortMoney(sum.total, sum.currency)}</b></span>;
}

/**
 * The trip page notes its total on this device (Trip.jsx). For trips last opened before it did that: from what this device has of
 * them, once. Never from the server: every expense read counts towards the free 50,000 a day. Returns whether it has looked.
 */
function useSums(recent) {
  const [looked, setLooked] = useState(false);
  useEffect(() => {
    let gone = false;
    const cancel = afterTransition(async () => {
      for (const t of recent) {
        if (getSum(t.code)) continue;
        const found = await tripOnDevice(t.code, { view: Boolean(t.view), ms: 1500 });
        if (gone) return;
        if (found) setSum(t.code, { total: splitDeleted(found.entries).live.reduce((a, e) => a + (e.type === 'payment' ? 0 : e.amount), 0), currency: found.trip.currency ?? '' });
      }
      setLooked(true);
    });
    return () => { gone = true; cancel(); };
  }, [recent]);
  return looked;
}
