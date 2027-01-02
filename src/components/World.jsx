import { useEffect, useRef } from 'react';
import { COINS, COIN_LASTS, LASTS, PLACES, RADIUS, SETTLED, STOPS, moon, moving, night, plane, slice, suitcase, sun, taxi, view } from '../story.js';
import { useMedia } from '../useMedia.js';
import cabPic from '../images/things/thing-cab.webp';
import jetPic from '../images/things/thing-jet.webp';
import whitePic from '../images/things/thing-case_white.webp';
import mintPic from '../images/things/thing-case_mint.webp';
import house from '../images/things/thing-house.webp';
import tower from '../images/things/thing-tower.webp';
import palm from '../images/things/thing-palm.webp';
import parasol from '../images/things/thing-parasol.webp';
import stand from '../images/things/thing-stand.webp';
import hotel from '../images/things/thing-hotel.webp';
import hotelLit from '../images/things/thing-hotel_lit.webp';
import tree from '../images/things/thing-tree.webp';
import pine from '../images/things/thing-pine.webp';
import cloud from '../images/things/thing-cloud.webp';
import sunPic from '../images/things/thing-sun.webp';
import moonPic from '../images/things/thing-moon.webp';
import coinPic from '../images/things/thing-coin.webp';
import pizzaPic from '../images/things/thing-pizza.webp';
import hub from '../images/things/thing-hub.webp';

const PICTURES = { house, tower, palm, parasol, stand, hotel, tree, pine, cloud };
const PAUSE = { first: 5, back: 12 }; // seconds at home between two trips; longer on "Your trips", which is seen often
const TRIPS = 3; // then they stay home until the page is opened again
const REST_AFTER = 20000; // this long after the last touch the trip ends at home and isn't started again
const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const rad = (d) => (d * Math.PI) / 180;
const clamp = (k) => Math.min(1, Math.max(0, k));

// Parts of the ground, from one angle to another
const spot = (a, r) => `${(r * Math.sin(rad(a))).toFixed(1)} ${(-r * Math.cos(rad(a))).toFixed(1)}`;
const wedge = (a, b, r = RADIUS) => `M0 0L${spot(a, r)}A${r} ${r} 0 0 1 ${spot(b, r)}Z`;
const arc = (a, b, r) => `M${spot(a, r)}A${r} ${r} 0 0 1 ${spot((a + b) / 2, r)}A${r} ${r} 0 0 1 ${spot(b, r)}`;

/**
 * Computers: a small round world that tells a trip without words (story.js says what happens when). Under the headline on a
 * first visit; `back`: on "Your trips", at the bottom in the middle, or in a short window small, behind the trip's bill. `opening`: it comes up on the very first visit.
 * `gather`: the trip is being started, so it makes way. `onPaid`: a coin has reached the bill.
 */
export default function World(props) {
  // "Your trips" in a short window: it's beside the halves, if there's room
  const wide = useMedia(props.back ? '(min-width: 840px) and (min-height: 780px), (min-width: 1150px) and (min-height: 560px)' : '(min-width: 840px) and (min-height: 640px)');
  return wide && <Trip {...props} />;
}

function Trip({ back, opening, gather, onPaid }) {
  const root = useRef(null);
  const paid = useRef(onPaid);
  paid.current = onPaid;

  useEffect(() => {
    const el = root.current;
    const one = (name) => el.querySelector(`.w-${name}`);
    const [turning, cab, jet, lit, dark, dusk, sunEl, moonEl, coin] = ['turning', 'cab', 'jet', 'lit', 'dark', 'dusk', 'sun', 'moon', 'coin'].map(one);
    const cases = [...el.querySelectorAll('.w-case')];
    const slices = [...el.querySelectorAll('.w-slice')];
    const hubs = [...el.querySelectorAll('.w-hub')];
    let size; // what's where on this screen
    const measure = () => {
      const u = parseFloat(getComputedStyle(one('top')).width) / 100;
      const top = one('top').getBoundingClientRect();
      const box = el.getBoundingClientRect();
      // On "Your trips" it's at the bottom of the page, or in a short window a small box on top of the bill (home.css)
      const bill = (!back || box.height > window.innerHeight * 0.7) && document.querySelector(back ? '.glance' : '.bill-form')?.getBoundingClientRect();
      const middle = Boolean(bill) && getComputedStyle(one('rise')).getPropertyValue('--middle') === '1';
      size = { u, middle, top: [top.left - box.left, top.top - box.top], page: box.width, high: box.height, bill: bill ? [bill.left - box.left, bill.top - box.top, bill.width, bill.height] : null };
    };
    // From the top of the world, in px: at an angle from the top, h above the ground
    const on = (at, h) => [(RADIUS + h) * Math.sin(rad(at)) * size.u, (RADIUS - (RADIUS + h) * Math.cos(rad(at))) * size.u];
    const put = (node, at, h, r = 0, sx = 1, sy = sx) => {
      const [x, y] = on(at, h);
      node.style.transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0) rotate(${(at + r).toFixed(2)}deg) scale(${sx.toFixed(3)}, ${sy.toFixed(3)})`;
    };
    // From the left to behind the bill (or the halves). In the middle of a tall window: right over the world, or they'd float far above it
    const sky = (node, k) => {
      const [far, y, arch] = size.middle ? [size.page * 1.1, size.high - 262 * size.u, 30 * size.u] : size.bill ? [size.bill[0] + size.bill[2] / 2, size.bill[1] * 0.62, size.bill[1] * 0.16] : [size.page * 1.15, size.high - 196 * size.u, 36 * size.u];
      node.style.transform = `translate3d(${(k * far).toFixed(2)}px, ${(y - Math.sin(Math.PI * clamp(k)) * arch).toFixed(2)}px, 0)`;
    };

    const draw = (t) => {
      const now = view(t);
      turning.style.transform = `rotate(${(-now).toFixed(3)}deg)`;
      const car = taxi(t);
      put(cab, car - now, 0, 0);
      const turned = (car * Math.PI * RADIUS) / 180 / 13.5 * 57.3; // 13.5: the wheel's size
      hubs.forEach((h) => { h.style.transform = `rotate(${(turned % 360).toFixed(1)}deg)`; });
      const p = plane(t);
      put(jet, p.at - now, p.h, p.r);
      const who = cases.map((node, i) => {
        const c = suitcase(i, t);
        put(node, c.at - now, c.h, c.r, c.s * (1 + 0.1 * c.squash), c.s * (1 - 0.14 * c.squash));
        return c;
      });
      slices.forEach((node, i) => {
        const { s, k } = slice(i, t);
        node.style.visibility = s > 0 ? 'visible' : 'hidden';
        if (s > 0) put(node, 233 - now + (who[i].at - 233) * k, 70 + 26 * Math.sin(Math.PI * k / 2), i ? 16 : -14, s);
      });
      const n = night(t);
      dark.style.opacity = n.toFixed(3);
      dusk.style.opacity = n.toFixed(3);
      lit.style.opacity = clamp(n * 1.6 - 0.6).toFixed(3);
      sky(sunEl, sun(t));
      sky(moonEl, moon(t));

      // The coin: up out of the one who pays, then behind the bill. Last: from one to the other
      const c = COINS.find((q) => t >= q.t && t < q.t + COIN_LASTS);
      const settle = t >= SETTLED[0] && t < SETTLED[1];
      coin.style.visibility = c || settle ? 'visible' : 'hidden';
      if (!c && !settle) return;
      const from = (i) => { const q = who[i]; const [x, y] = on(q.at - now, q.h + 74); return [x + size.top[0], y + size.top[1]]; };
      let x; let y; let s = 1;
      const k = c ? (t - c.t) / COIN_LASTS : (t - SETTLED[0]) / (SETTLED[1] - SETTLED[0]);
      if (c) {
        const [x0, y0] = c.from === 'hotel' ? (() => { const q = on(262 - now, 182); return [q[0] + size.top[0], q[1] + size.top[1]]; })() : from(c.by);
        const pop = clamp(k / 0.3);
        const go = clamp((k - 0.34) / 0.66);
        const g = go * go * (3 - 2 * go);
        const [bx, by] = size.bill ? [size.bill[0] + 50 * size.u, size.bill[1] + size.bill[3] - 34 * size.u] : [x0 + 20, size.high + 30]; // behind the bill
        [x, y] = [x0 + (bx - x0) * g, y0 - 14 * size.u * Math.sin((pop * Math.PI) / 2) + (by - y0) * g ];
        s = Math.min(1, pop * 1.4);
      } else {
        const [a, b] = [from(1), from(0)];
        [x, y] = [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k - Math.sin(Math.PI * k) * 34 * size.u + Math.max(0, k - 0.75) * 110 * size.u];
        s = Math.min(1, k * 6, (1 - k) * 6);
      }
      coin.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) rotateY(${(k * 540).toFixed(0)}deg) scale(${Math.max(0, s).toFixed(3)})`;
    };

    el.tell = draw; // for the browser checks: any second of the story
    let gone = false;
    let t = 0;
    let speed = 0;
    let last = 0;
    let frame = 0;
    let until = performance.now() + REST_AFTER;
    const typing = () => document.activeElement?.matches('input, select');
    let trips = 0;
    const stand = (at) => { t = at; speed = 0; frame = 0; draw(Math.max(0, t)); };
    const step = (time) => {
      const dt = Math.min(0.1, (time - last) / 1000 || 0.016);
      last = time;
      if (t <= 0 && (typing() || time >= until)) { stand(0); return; } // at home, and no reason to leave
      speed += (1 - speed) * Math.min(1, dt * 5);
      const was = t;
      t += dt * speed;
      if (COINS.some((c) => was < c.t + COIN_LASTS && t >= c.t + COIN_LASTS)) paid.current?.();
      // Someone types: on to the next calm moment and no further, or a suitcase would hang in the air
      const calm = typing() && STOPS.find((s) => was < s && t >= s);
      if (calm) { stand(calm); return; }
      if (t >= LASTS) {
        trips += 1;
        if (trips === TRIPS || time >= until) { stand(0); return; }
        t = -PAUSE[back ? 'back' : 'first']; // below 0: waiting at home
      }
      draw(Math.max(0, t));
      frame = document.hidden ? 0 : requestAnimationFrame(step);
    };
    const wake = () => {
      until = performance.now() + REST_AFTER;
      if (!frame && !still() && !gone && !typing() && trips < TRIPS && el.dataset.ready === '') { last = 0; frame = requestAnimationFrame(step); }
    };
    const onLeft = () => setTimeout(() => { if (!typing()) wake(); }, 0);
    const resize = () => { measure(); draw(Math.max(0, t)); };
    measure();
    draw(0);
    Promise.all([...el.querySelectorAll('img')].map((i) => i.decode().catch(() => {}))).then(() => {
      if (gone) return;
      measure();
      draw(0);
      el.dataset.ready = '';
      setTimeout(wake, opening ? 1300 : 500);
    });
    window.addEventListener('resize', resize);
    // Names make the bill longer, and the font arriving moves it
    const sizes = new ResizeObserver(resize);
    const paper = document.querySelector(back ? '.glance' : '.bill-form');
    if (paper) sizes.observe(paper);
    document.addEventListener('pointermove', wake, { passive: true });
    document.addEventListener('pointerdown', wake, { passive: true }); // a tap doesn't move
    document.addEventListener('focusout', onLeft);
    document.addEventListener('visibilitychange', wake);
    return () => {
      gone = true;
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', resize);
      sizes.disconnect();
      document.removeEventListener('pointermove', wake);
      document.removeEventListener('pointerdown', wake);
      document.removeEventListener('focusout', onLeft);
      document.removeEventListener('visibilitychange', wake);
    };
  }, [back, opening]);

  return (
    <div className={`world ${back ? 'small' : ''} ${opening ? 'rising' : ''} ${gather ? 'away' : ''}`} aria-hidden="true" ref={root}>
      <div className="w-dusk" />
      <div className="w-sky">
        <img className="w-sun" src={sunPic} alt="" />
        <img className="w-moon" src={moonPic} alt="" />
      </div>
      <div className="w-land"><div className="w-rise">
        <div className="w-top">
          <div className="w-turning">
            <svg className="w-ground" viewBox={`${-RADIUS} ${-RADIUS} ${2 * RADIUS} ${2 * RADIUS}`}>
              <circle r={RADIUS} className="g-land" />
              <path d={wedge(84, 164, RADIUS - 5)} className="g-sea" />
              <path d={wedge(163, 217)} className="g-sand" />
              <path d={arc(-52, 84, RADIUS - 9)} className="g-road" />
              <path d={arc(222, 308, RADIUS - 9)} className="g-road" />
              <path d={arc(-52, 84, RADIUS - 9)} className="g-line" />
              <path d={arc(222, 308, RADIUS - 9)} className="g-line" />
            </svg>
            {PLACES.map(({ name, at, w, h = 0 }) => (
              <div key={name + at} className="w-place" style={{ '--w': w, '--h': h, rotate: `${at}deg` }}>
                <img src={PICTURES[name]} alt="" />
                {name === 'hotel' && <img className="w-lit" src={hotelLit} alt="" />}
              </div>
            ))}
          </div>
          <div className="w-shade" />
          <div className="w-dark" />
          <div className="w-actor w-jet"><img src={jetPic} alt="" /></div>
          <div className="w-actor w-case"><img src={whitePic} alt="" /></div>
          <div className="w-actor w-case"><img src={mintPic} alt="" /></div>
          <div className="w-actor w-cab">
            <img src={cabPic} alt="" />
            <img className="w-hub" src={hub} alt="" /><img className="w-hub two" src={hub} alt="" />
          </div>
          <div className="w-actor w-slice"><img src={pizzaPic} alt="" /></div>
          <div className="w-actor w-slice"><img src={pizzaPic} alt="" /></div>
        </div>
      </div></div>
      <div className="w-coin"><img src={coinPic} alt="" /></div>
    </div>
  );
}
