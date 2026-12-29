import { useEffect, useRef } from 'react';
import { dateOf, wheelSpeed } from './order.js';

/**
 * Hold and drag a row of the expense list to another place or day.
 *
 * React draws the list twice: once when a row is lifted (with the empty days in between) and once when it's
 * let go. Everything while the finger moves happens here, straight on the elements and only with `transform`
 * and `opacity`, so it never waits for React and holds 60 fps.
 *
 * What's in the list carries data-u: 'head' (a day), 'row' (data-id), 'slot' (an empty day) or 'wheel' (a long
 * gap: data-from, data-count). All positions are measured once, at the lift. From then on the row's place is
 * the gap nearest to the middle of the floating row; what's below that gap is moved down to make room.
 */

const HOLD = 320; // ms before a finger lifts a row; moving sooner is scrolling
const SLOP = 9; // px a finger may wobble while holding
const MOUSE = 5; // px a mouse has to move
const EASE = 'cubic-bezier(0.2, 0.8, 0.2, 1)';
const SETTLE = 260;
const still = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const clamp = (n, min, max) => Math.min(max, Math.max(min, n));

const full = (year) => new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short', ...(year && { year: 'numeric' }), timeZone: 'UTC' });
let short, long;
/** "Thu, 11 Dec", with the year unless it's this one. Quick enough to call on every frame. */
export function dayLabel(n) {
  short ??= full(false);
  long ??= full(true);
  const d = new Date(n * 86400000);
  return (d.getUTCFullYear() === new Date().getFullYear() ? short : long).format(d);
}

/* ---- The wheel: a few labels on a turning cylinder ---- */
export const FACES = 9;
const TURN = 25; // degrees between two days
const RADIUS = 78;

/** `pos` = which day is in front, counted from the newest; in between while turning. */
export function drawWheel(el, pos) {
  const from = Number(el.dataset.from);
  const count = Number(el.dataset.count);
  const faces = el.querySelectorAll('.wheel-day');
  const first = Math.round(pos) - (FACES - 1) / 2;
  for (let i = 0; i < FACES; i++) {
    // Each label keeps its day while that's in view, so only one changes its text per day turned
    const k = first + (((i - first) % FACES) + FACES) % FACES;
    const face = faces[i];
    const angle = (k - pos) * TURN;
    const seen = k >= 0 && k < count && Math.abs(angle) < 88;
    if (seen && face.dataset.k !== String(k)) {
      face.dataset.k = k;
      face.textContent = dayLabel(from - k);
    }
    face.style.opacity = seen ? Math.max(0, Math.cos((angle * Math.PI) / 180)) ** 2.2 : 0;
    face.style.transform = `translateZ(-${RADIUS}px) rotateX(${-angle}deg) translateZ(${RADIUS}px)`;
  }
}

/**
 * version        changes when `list` is another element
 * onLift(id)     draw the list with its empty days; must be done when it returns (flushSync)
 * onDrop(result) draw the list as it will be; { id, date, above } or null if nothing changed
 */
export function useSortDrag({ list, version, enabled, onLift, onDrop }) {
  const act = useRef();
  act.current = { onLift, onDrop };

  useEffect(() => {
    const box = list.current;
    if (!enabled || !box) return undefined;
    let press = null; // a finger or button is down, not dragging yet
    let drag = null;
    let settling = 0;

    /* ---- Lifting ---- */

    const units = (el = box) => [...el.querySelectorAll('[data-u]')];
    const keyOf = (el) => (el.dataset.u === 'row' ? el.dataset.id : el.dataset.u === 'wheel' ? `w${el.dataset.from}` : `d${el.dataset.date}`);
    const onScreen = (r) => r.bottom > -150 && r.top < innerHeight + 150;
    /** The part of the list that's on screen. Blocks (days and gaps) are in order, so a few looks find the first. */
    const seen = () => {
      const blocks = box.children;
      let a = 0, b = blocks.length;
      while (a < b) {
        const m = (a + b) >> 1;
        if (blocks[m].getBoundingClientRect().bottom > -150) b = m; else a = m + 1;
      }
      const found = [];
      for (; a < blocks.length && blocks[a].getBoundingClientRect().top < innerHeight + 300; a++) {
        found.push(...(blocks[a].dataset.u ? [blocks[a]] : units(blocks[a])));
      }
      return found;
    };
    const places = () => new Map(seen().map((el) => [keyOf(el), el.getBoundingClientRect().top]));
    /** Glide everything on screen from where it was to where it is now. */
    const glide = (before, skip) => {
      if (still()) return;
      const now = seen().filter((el) => el !== skip).map((el) => [el, el.getBoundingClientRect()]);
      for (const [el, r] of now) {
        if (!onScreen(r)) continue;
        const was = before.get(keyOf(el));
        if (was === undefined) el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: SETTLE, easing: 'ease-out' });
        // Added to its own transform, so it can start making room before it has arrived
        else if (Math.abs(was - r.top) > 0.5) el.animate([{ transform: `translateY(${was - r.top}px)` }, { transform: 'none' }], { duration: SETTLE, easing: EASE, composite: 'add' });
      }
    };

    /* What's far off screen is skipped by the browser while dragging: with hundreds of expenses, looking at all
       of them on every frame is what costs the time. They keep their exact size, so nothing moves. */
    let showing = 0;
    const show = (b) => { b.el.style.contentVisibility = ''; b.el.style.containIntrinsicBlockSize = ''; b.off = false; };
    const hide = (b) => { b.el.style.containIntrinsicBlockSize = `${b.bottom - b.top}px`; b.el.style.contentVisibility = 'hidden'; b.off = true; };
    const skipFar = () => {
      const { blocks } = drag;
      const top = scrollY - innerHeight;
      const bottom = scrollY + innerHeight * 2;
      if (drag.skipped !== undefined && Math.abs(scrollY - drag.skipped) < innerHeight / 2) return;
      drag.skipped = scrollY;
      for (const b of blocks) {
        const far = b.bottom < top || b.top > bottom;
        if (far !== Boolean(b.off)) (far ? hide : show)(b);
      }
    };
    /** Bring them back a few at a time. */
    const showAll = (blocks, now) => {
      cancelAnimationFrame(showing);
      const off = blocks.filter((b) => b.off);
      if (now) { off.forEach(show); return; }
      const some = () => {
        off.splice(0, 12).forEach(show);
        if (off.length) showing = requestAnimationFrame(some);
        else hidden = [];
      };
      hidden = off;
      some();
    };
    let hidden = []; // still to be brought back after the last drag

    const makeGhost = (li, r) => {
      const ghost = document.createElement('div');
      ghost.className = 'drag-ghost';
      ghost.setAttribute('aria-hidden', 'true');
      ghost.style.cssText = `left:${r.left}px;width:${r.width}px;height:${r.height}px;transform:translate3d(0,${r.top}px,0)`;
      const body = document.createElement('div');
      body.className = 'ghost-body';
      const ul = document.createElement('ul');
      ul.className = 'list card flush';
      ul.append(li.cloneNode(true));
      const badge = document.createElement('span');
      badge.className = 'ghost-date';
      body.append(ul, badge);
      ghost.append(body);
      document.body.append(ghost);
      return { ghost, body, badge };
    };

    /** The row is in the air at once; opening up a long list takes a moment longer, so that waits for the next frame. */
    const lift = () => {
      const { id, li, y, touch } = press;
      clearTimeout(press.timer);
      press = null;
      if (!li.isConnected) return;
      const rect = li.getBoundingClientRect();
      drag = { ...makeGhost(li, rect), id, li, touch, y, grab: y - rect.top, top: rect.top, opening: true };
      drag.ghost.getBoundingClientRect(); // drawn as it lay, so that it rises from there
      drag.body.classList.add('up');
      document.documentElement.classList.add('is-dragging');
      navigator.vibrate?.(12);
      drag.raf = requestAnimationFrame(() => { drag.raf = requestAnimationFrame(open); });
    };

    const open = () => {
      const { id, li } = drag;
      showAll(hidden, true);
      if (!li.isConnected) { giveUp(); return; }
      const rect = li.getBoundingClientRect();
      const before = places();
      act.current.onLift(id);
      // The empty days push the row away: scroll it back under the finger
      window.scrollBy({ top: li.getBoundingClientRect().top - rect.top, behavior: 'instant' });
      Object.assign(drag, measure(li, rect.height), { opening: false, last: performance.now() });
      skipFar();
      box.dataset.sorting = '';
      li.dataset.lifted = '';
      place(drag.home);
      glide(before, li);
      drag.raf = requestAnimationFrame(frame);
    };

    /** Let go (or gone) before the list had opened up. */
    const giveUp = () => {
      cancelAnimationFrame(drag.raf);
      drag.ghost.remove();
      drag = null;
      document.documentElement.classList.remove('is-dragging');
    };

    /** Where everything is without the lifted row, and the places it can go to. In page coordinates. */
    const measure = (li, h) => {
      const all = units();
      const from = all.indexOf(li);
      const flow = all.map((el) => { const r = el.getBoundingClientRect(); return { el, top: r.top + scrollY, bottom: r.bottom + scrollY }; });
      const source = flow[from];
      const others = flow.filter((_, k) => k !== from).map((u, k) => ({ ...u, below: k >= from, top: u.top - (k >= from ? h : 0), bottom: u.bottom - (k >= from ? h : 0), moved: 0 }));
      const spots = [];
      let date, head;
      others.forEach((u, k) => {
        const d = u.el.dataset;
        const at = k + 1;
        if (d.u === 'wheel') {
          spots.push({ wheel: { el: u.el, from: Number(d.from), count: Number(d.count), unit: k }, at, gap: u.bottom, lo: u.top + h / 2 + 22, hi: u.bottom + h / 2 });
          return;
        }
        if (d.u !== 'row') { date = d.date; head = u.el; }
        if (!date) return; // no date: can't be put there
        const gap = u.bottom + (d.u === 'row' ? 0 : parseFloat(getComputedStyle(u.el).marginBottom));
        spots.push({ at, date, head, above: d.u === 'row' ? d.id : null, gap, lo: gap + h / 2, hi: gap + h / 2 });
      });
      const home = Math.max(0, spots.findIndex((s) => !s.wheel && s.at === from));
      const blocks = [...box.children].map((el) => { const r = el.getBoundingClientRect(); return { el, top: r.top + scrollY, bottom: r.bottom + scrollY }; });
      return { h, blocks, others, spots, home, sourceTop: source.top, spot: -1 };
    };

    /* ---- Moving ---- */

    const place = (index) => {
      const { others, spots, h, li, sourceTop } = drag;
      const spot = spots[index];
      const old = spots[drag.spot];
      drag.spot = index;
      others.forEach((u, k) => {
        // On a wheel the room is shared above and below it, so it stays in the middle under the finger
        const room = spot.wheel && k === spot.wheel.unit ? h / 2 : k >= spot.at ? h : 0;
        const y = room - (u.below ? h : 0);
        if (y === u.moved) return;
        u.moved = y;
        u.el.style.transform = y ? `translateY(${y}px)` : '';
      });
      li.style.transform = `translateY(${spot.gap - sourceTop}px)`;
      li.toggleAttribute('data-hidden', Boolean(spot.wheel));
      if (old?.head !== spot.head) {
        old?.head?.removeAttribute('data-target');
        spot.head?.setAttribute('data-target', '');
      }
      if (old?.wheel) old.wheel.el.removeAttribute('data-active');
      drag.body.classList.toggle('aside', Boolean(spot.wheel));
      drag.wheel = null;
      if (spot.wheel) {
        const { el, count } = spot.wheel;
        el.dataset.active = '';
        // Coming from above it starts at its newest day, from below at its oldest
        const pos = old && old.at > spot.at ? count - 1 : 0;
        drag.wheel = { ...spot.wheel, pos, held: 0, way: 0, day: null };
      } else label(spot.date);
    };

    const label = (date) => {
      const { badge, spots, home } = drag;
      drag.date = date;
      if (date !== spots[home].date) badge.textContent = dayLabel(Date.parse(`${date}T00:00:00Z`) / 86400000);
      badge.classList.toggle('on', date !== spots[home].date);
    };

    const turn = (middle, dt, now) => {
      const { wheel, spots, spot } = drag;
      const { lo, hi } = spots[spot];
      const half = (hi - lo + 22) / 2;
      const reach = clamp((middle - (hi - half)) / half, -1, 1);
      const way = Math.sign(wheelSpeed(reach, 0, wheel.count));
      wheel.held = way === wheel.way ? wheel.held + dt : 0;
      wheel.way = way;
      const speed = wheelSpeed(reach, wheel.held, wheel.count);
      const max = wheel.count - 1;
      if (speed) wheel.pos = clamp(wheel.pos + speed * dt, 0, max);
      else wheel.pos += (Math.round(wheel.pos) - wheel.pos) * Math.min(1, dt * 14); // come to rest on a day
      if (wheel.pos !== wheel.drawn) {
        wheel.drawn = wheel.pos;
        drawWheel(wheel.el, wheel.pos);
      }
      const day = wheel.from - Math.round(wheel.pos);
      if (day === wheel.day) return;
      const first = wheel.day === null;
      wheel.day = day;
      label(dateOf(day));
      if (!first && now - (wheel.tick || 0) > 70) { wheel.tick = now; navigator.vibrate?.(3); }
    };

    /** Near the top or bottom of the screen the page scrolls, faster towards the edge. */
    const scroll = (dt) => {
      const { y, spots, spot, h } = drag;
      const top = 76;
      const bar = document.querySelector('.bottom-bar')?.getBoundingClientRect();
      const bottom = bar?.height ? Math.min(innerHeight, bar.top) : innerHeight;
      const zone = 74;
      let by = y < top + zone ? -(top + zone - y) / zone : y > bottom - zone ? (y - bottom + zone) / zone : 0;
      if (!by) return;
      if (spots[spot].wheel) { // hold still once the whole wheel is on screen, or it would run away while turning
        const { top: a, bottom: b } = drag.others[spots[spot].wheel.unit];
        if (by < 0 ? a + h / 2 - scrollY > top : b + h / 2 - scrollY < bottom) return;
      }
      by = clamp(by, -1.4, 1.4);
      window.scrollBy({ top: Math.sign(by) * by * by * 850 * dt, behavior: 'instant' });
    };

    const frame = (now) => {
      if (!drag) return;
      const dt = Math.min(0.05, (now - drag.last) / 1000);
      drag.last = now;
      scroll(dt);
      skipFar();
      const top = drag.y - drag.grab;
      if (top !== drag.top) {
        drag.top = top;
        drag.ghost.style.transform = `translate3d(0,${top}px,0)`;
      }
      const middle = top + drag.h / 2 + scrollY;
      const { spots } = drag;
      let i = drag.spot;
      while (i + 1 < spots.length && middle > (spots[i].hi + spots[i + 1].lo) / 2) i++;
      while (i > 0 && middle < (spots[i - 1].hi + spots[i].lo) / 2) i--;
      if (i !== drag.spot) place(i);
      if (drag.wheel) turn(middle, dt, now);
      drag.raf = requestAnimationFrame(frame);
    };

    /* ---- Letting go ---- */

    const finish = (cancel) => {
      const d = drag;
      if (!d) return;
      if (d.opening) { giveUp(); return; }
      drag = null;
      cancelAnimationFrame(d.raf);
      const spot = d.spots[cancel ? d.home : d.spot];
      const same = cancel || (!d.wheel && d.spot === d.home);
      const target = cancel ? d.spots[d.home].gap - scrollY : d.wheel ? d.top : spot.gap - scrollY;
      const before = places();
      // The empty days fade out as copies, while the list closes over them
      const leaving = document.createElement('div');
      leaving.className = 'drag-leaving expense-list';
      leaving.setAttribute('aria-hidden', 'true');
      for (const el of seen()) {
        if (el.dataset.u !== 'slot' && el.dataset.u !== 'wheel') continue;
        const r = el.getBoundingClientRect();
        if (!onScreen(r) || (el.dataset.u === 'slot' && el.dataset.date === d.date && !same)) continue;
        const copy = el.cloneNode(true);
        copy.removeAttribute('data-target');
        copy.style.cssText = `position:absolute;margin:0;left:${r.left}px;top:${r.top}px;width:${r.width}px`;
        leaving.append(copy);
      }
      document.body.append(leaving);
      const clear = (el) => { el.style.transform = ''; el.removeAttribute('data-target'); el.removeAttribute('data-active'); };
      delete box.dataset.sorting;
      box.dataset.settling = '';
      d.others.forEach((u) => u.moved && clear(u.el));
      if (spot.head) clear(spot.head);
      if (d.wheel) clear(d.wheel.el);
      clear(d.li);
      const from = d.blocks.find((b) => b.el.contains(d.li));
      if (from?.off) show(from); // its size is about to change
      d.li.removeAttribute('data-hidden');
      act.current.onDrop(same ? null : { id: d.id, date: d.date, above: d.wheel ? null : spot.above });
      const li = box.querySelector(`[data-u="row"][data-id="${d.id}"]`);
      if (li) {
        if (li !== d.li) delete d.li.dataset.lifted;
        li.dataset.lifted = '';
        window.scrollBy({ top: li.getBoundingClientRect().top - target, behavior: 'instant' });
      }
      const end = li?.getBoundingClientRect();
      glide(before, li);
      const ms = still() ? 1 : SETTLE;
      d.body.classList.remove('up', 'aside');
      d.badge.classList.remove('on');
      leaving.animate([{ opacity: 1 }, { opacity: 0 }], { duration: ms * 0.6, fill: 'forwards' });
      d.ghost.animate(
        [{ transform: `translate3d(0,${d.top}px,0)` }, end ? { transform: `translate3d(0,${end.top}px,0)` } : { transform: `translate3d(0,${d.top}px,0)`, opacity: 0 }],
        { duration: ms, easing: EASE, fill: 'forwards' },
      );
      const done = () => {
        clearTimeout(settling);
        settling = 0;
        tidy = null;
        showAll(d.blocks);
        if (li) delete li.dataset.lifted;
        delete box.dataset.settling;
        document.documentElement.classList.remove('is-dragging');
        d.ghost.remove();
        leaving.remove();
      };
      tidy = done;
      settling = setTimeout(done, ms);
    };
    let tidy = null;

    /* ---- Fingers and mouse ---- */

    const rowAt = (target) => target.closest?.('[data-u="row"]');
    const drop = () => { clearTimeout(press?.timer); press = null; };
    const down = (e, x, y, touch) => {
      const li = rowAt(e.target);
      if (!li || drag || settling || !li.dataset.id) return;
      press = { id: li.dataset.id, li, x, y, touch };
      if (touch !== undefined) press.timer = setTimeout(lift, HOLD);
    };
    const finger = (e, id) => [...e.changedTouches].find((t) => t.identifier === id);

    const touchStart = (e) => {
      if (e.touches.length > 1) { drop(); finish(true); return; }
      const t = e.touches[0];
      down(e, t.clientX, t.clientY, t.identifier);
    };
    const touchMove = (e) => {
      if (drag) {
        if (e.cancelable) e.preventDefault(); // the page must not scroll along
        const t = finger(e, drag.touch);
        if (t) drag.y = t.clientY;
      } else if (press) {
        const t = finger(e, press.touch);
        if (t && Math.hypot(t.clientX - press.x, t.clientY - press.y) > SLOP) drop();
      }
    };
    const touchEnd = (e) => {
      if (drag) {
        if (e.cancelable) e.preventDefault(); // no tap: it would open the expense
        finish(e.type === 'touchcancel');
      }
      drop();
    };
    const mouseDown = (e) => { if (e.button === 0) down(e, e.clientX, e.clientY); };
    const mouseMove = (e) => {
      if (press && press.touch === undefined && Math.hypot(e.clientX - press.x, e.clientY - press.y) > MOUSE) lift();
      if (!drag || drag.touch !== undefined) return;
      drag.y = e.clientY;
      if (!e.buttons) finish(); // let go outside the window
    };
    const mouseUp = () => {
      drop();
      if (!drag || drag.touch !== undefined) return;
      // The click that follows belongs to the drag
      const swallow = (e) => { e.stopPropagation(); e.preventDefault(); };
      window.addEventListener('click', swallow, { capture: true, once: true });
      setTimeout(() => window.removeEventListener('click', swallow, true), 60);
      finish();
    };
    const key = (e) => {
      if (e.key !== 'Escape' || !drag) return;
      e.preventDefault();
      e.stopPropagation();
      finish(true);
    };
    const away = () => { drop(); finish(true); };
    let wide = innerWidth;
    // Phones also resize when their address bar slides away, which scrolling does
    const resized = () => { if (innerWidth !== wide) { wide = innerWidth; away(); } };
    const menu = (e) => { if (drag || (press && press.touch !== undefined)) e.preventDefault(); };

    // Always there and not passive: iPhones ignore preventDefault in a listener added after the touch began
    box.addEventListener('touchmove', touchMove, { passive: false });
    box.addEventListener('touchstart', touchStart, { passive: true });
    box.addEventListener('touchend', touchEnd);
    box.addEventListener('touchcancel', touchEnd);
    box.addEventListener('mousedown', mouseDown);
    box.addEventListener('contextmenu', menu);
    window.addEventListener('mousemove', mouseMove);
    window.addEventListener('mouseup', mouseUp);
    window.addEventListener('keydown', key, true);
    window.addEventListener('blur', away);
    window.addEventListener('resize', resized);
    return () => {
      box.removeEventListener('touchmove', touchMove);
      box.removeEventListener('touchstart', touchStart);
      box.removeEventListener('touchend', touchEnd);
      box.removeEventListener('touchcancel', touchEnd);
      box.removeEventListener('mousedown', mouseDown);
      box.removeEventListener('contextmenu', menu);
      window.removeEventListener('mousemove', mouseMove);
      window.removeEventListener('mouseup', mouseUp);
      window.removeEventListener('keydown', key, true);
      window.removeEventListener('blur', away);
      window.removeEventListener('resize', resized);
      drop();
      if (drag) giveUp();
      tidy?.();
      showAll(hidden, true);
    };
  }, [list, version, enabled]);
}
