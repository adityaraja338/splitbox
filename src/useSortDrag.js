import { useEffect, useRef } from 'react';
import { dateOf, dayNumber, daysAbove, daysBelow, daysBetween, wheelSpeed } from './order.js';

/**
 * Hold and drag a row of the expense list to another place or day.
 *
 * React only draws the list again when the row is let go. Everything before that happens here, straight on the
 * elements and only with `transform` and `opacity`, so it never waits for React and holds 60 fps.
 *
 * What's in the list carries data-u: 'head' (a day, data-date) or 'row' (data-id). Their places are measured
 * once, at the lift; from then on it's arithmetic. The row goes to the place nearest to the middle of the
 * floating one, and what's below makes room.
 *
 * Empty days are not in the list. Only the gap the row is dragged into opens, and it closes again when the row
 * leaves: a few days as a list, more as a wheel (order.js). There's never more than one.
 */

const HOLD = 320; // ms before a finger lifts a row; moving sooner is scrolling
const SLOP = 9; // px a finger may wobble while holding
const MOUSE = 5; // px a mouse has to move
const EASE = 'cubic-bezier(0.2, 0.8, 0.2, 1)';
const SETTLE = 260;
const OPEN = 18; // px from a place next to a gap until the gap opens…
const SHUT = 10; // …and how near it closes again: less, so it can't flicker
const CALM = 450; // px a second: faster than this is on its way somewhere else, so gaps stay shut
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

/** The heading of a day. */
export function dateLabel(date) {
  if (!date) return 'Undated';
  const n = dayNumber(date);
  if (Number.isNaN(n)) return date;
  const today = dayNumber(new Date().toLocaleDateString('en-CA'));
  return n === today ? 'Today' : n === today - 1 ? 'Yesterday' : dayLabel(n);
}

/* ---- The wheel: a few labels on a turning cylinder ---- */
const FACES = 9;
const TURN = 25; // degrees between two days
const RADIUS = 78;

/** `pos` = which day is in front, counted from the newest; in between while turning. */
function drawWheel(el, pos) {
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


const element = (className, html = '') => {
  const el = document.createElement('div');
  el.className = className;
  el.innerHTML = html;
  return el;
};
const chevron = (d) => `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;

/** The empty days of one gap: { days } or { wheel }, from daysBetween(). */
function drawGap({ days, wheel }) {
  const el = element('open-gap');
  el.setAttribute('aria-hidden', 'true');
  if (days) {
    for (const date of days) {
      const slot = element('date-head empty-day', '<h4></h4>');
      slot.dataset.date = date;
      slot.firstChild.textContent = dateLabel(date);
      el.append(slot);
    }
  } else {
    const w = element('date-wheel', `${chevron('m18 15-6-6-6 6')}<div class="wheel-drum">${'<span class="wheel-day"></span>'.repeat(FACES)}</div>${chevron('m6 9 6 6 6-6')}`);
    w.dataset.from = wheel.from;
    w.dataset.count = wheel.count;
    el.append(w);
  }
  return el;
}

/**
 * version        changes when `list` is another element
 * onLift()       a row is in the air: the list must stay as it is, whatever arrives from other phones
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
    const keyOf = (el) => (el.dataset.u === 'row' ? el.dataset.id : `d${el.dataset.date}`);
    const onScreen = (r) => r.bottom > -150 && r.top < innerHeight + 150;
    /** The part of the list that's on screen. Days are in order, so a few looks find the first. */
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
    /** What's above and below the list, which moves along when the page is scrolled to keep the row in place. */
    const around = () => {
      const found = [];
      for (let el = box; el && el !== document.body && !el.matches('main'); el = el.parentElement) {
        for (const other of el.parentElement?.children || []) {
          if (other !== el && !/sticky|fixed|absolute/.test(getComputedStyle(other).position)) found.push(other);
        }
      }
      return found;
    };
    const places = () => new Map([...seen().map((el) => [keyOf(el), el]), ...around().map((el) => [el, el])].map(([k, el]) => [k, el.getBoundingClientRect().top]));
    /** Move from `by` px away to where it is now. Adds to its own transform and to earlier slides, so it can turn back halfway. */
    const slide = (el, by, ms = SETTLE) => {
      if (Math.abs(by) > 0.5 && !still()) el.animate([{ transform: `translateY(${by}px)` }, { transform: 'none' }], { duration: ms, easing: EASE, composite: 'add' });
    };
    /** Glide everything on screen from where it was to where it is now. */
    const glide = (before, skip) => {
      if (still()) return;
      const now = [...seen().filter((el) => el !== skip).map((el) => [el, keyOf(el)]), ...around().map((el) => [el, el])].map(([el, k]) => [el, k, el.getBoundingClientRect()]);
      for (const [el, k, r] of now) {
        if (!onScreen(r)) continue;
        const was = before.get(k);
        if (was === undefined && k === el) continue;
        if (was === undefined) el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: SETTLE, easing: 'ease-out' });
        else slide(el, was - r.top);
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

    /** The row is in the air at once; measuring a long list takes a moment longer, so that waits for the next frame. */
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
      act.current.onLift();
      drag.raf = requestAnimationFrame(() => { drag.raf = requestAnimationFrame(begin); });
    };

    const begin = () => {
      const { li } = drag;
      showAll(hidden, true);
      if (!li.isConnected) { giveUp(); return; }
      Object.assign(drag, measure(li), { opening: false, last: performance.now(), speed: 0, open: null, wheel: null, liY: 0 });
      drag.around = around();
      skipFar();
      box.dataset.sorting = '';
      li.dataset.lifted = '';
      goTo(drag.home);
      drag.raf = requestAnimationFrame(frame);
    };

    /** Let go (or gone) before the list was measured. */
    const giveUp = (leaving) => {
      cancelAnimationFrame(drag.raf);
      drag.ghost.remove();
      drag.gapEl?.remove();
      drag = null;
      box.style.paddingBottom = '';
      delete box.dataset.sorting;
      document.documentElement.classList.remove('is-dragging');
      if (!leaving) act.current.onDrop(null);
    };

    /**
     * Where everything is without the lifted row (page coordinates), the places it can go to, and the gaps in
     * dates. A gap is `after` place n (−1 = above all), pushes down everything from unit `from`, and starts at `top`.
     */
    const measure = (li) => {
      const at = (el) => { const r = el.getBoundingClientRect(); return { el, top: r.top + scrollY, bottom: r.bottom + scrollY }; };
      const all = units().map(at);
      const source = all.find((u) => u.el === li);
      const s = all.indexOf(source);
      const h = source.bottom - source.top;
      const others = all.filter((u) => u !== source).map((u, k) => (k >= s ? { el: u.el, top: u.top - h, bottom: u.bottom - h, below: true, y: 0 } : { ...u, y: 0 }));
      const spots = [];
      const gaps = [];
      const gap = (from, top, what) => { if (what) gaps.push({ after: spots.length - 1, from, top, ...what }); };
      let date, head, end = others.length;
      others.forEach((u, k) => {
        const d = u.el.dataset;
        if (d.u === 'head') {
          const day = dayNumber(d.date);
          if (Number.isNaN(day)) { if (date) end = Math.min(end, k); date = null; return; } // no date: can't be put there
          gap(k, date ? others[k - 1].bottom : u.top, date ? daysBetween(dayNumber(date), day) : daysAbove(day, dayNumber(new Date().toLocaleDateString('en-CA'))));
          date = d.date;
          head = u.el;
        }
        if (!date) return;
        const top = u.bottom + (d.u === 'row' ? 0 : parseFloat(getComputedStyle(u.el).marginBottom));
        spots.push({ at: k + 1, date, head, above: d.u === 'row' ? d.id : null, top, middle: top + h / 2 });
      });
      if (spots.length) gap(end, others[end - 1].bottom, daysBelow(dayNumber(spots.at(-1).date)));
      const home = Math.max(0, spots.findIndex((p) => p.at === s));
      return { h, others, spots, gaps, home, sourceTop: source.top, blocks: [...box.children].map(at) };
    };

    /* ---- Moving ---- */

    /**
     * Put everything where it belongs now, gliding there. `scrolled` = how far the page was just scrolled, which
     * would otherwise make it all jump.
     */
    const arrange = (scrolled = 0, tail = 0) => {
      const { others, h, li, open, spot, part } = drag;
      const from = open ? open.gap.from : spot.at;
      others.forEach((u, k) => {
        const y = (k >= from ? h + (open?.size || 0) : 0) - (u.below ? h : 0);
        const by = u.y - y + scrolled;
        if (y !== u.y) u.el.style.transform = y ? `translateY(${y}px)` : '';
        const now = u.top + y - scrollY;
        if (by && now + Math.max(0, by) > -100 && now + Math.min(0, by) < innerHeight + 60) slide(u.el, by, 220);
        u.y = y;
      });
      if (scrolled || tail) {
        for (const el of drag.around) slide(el, scrolled - (box.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING ? tail : 0), 220);
      }
      shape();
      // The place that's kept free
      const top = open ? open.top + (part?.top ?? open.size) : spot.top;
      const y = top - drag.sourceTop;
      if (y !== drag.liY) li.style.transform = `translateY(${y}px)`;
      slide(li, drag.liY - y + scrolled, 180);
      drag.liY = y;
      li.toggleAttribute('data-hidden', Boolean(open && !part));
      open?.parts.forEach((p, k) => {
        const room = k > open.parts.indexOf(part) ? h : 0;
        if (room === p.y) return;
        p.el.style.transform = room ? `translateY(${room}px)` : '';
        slide(p.el, p.y - room, 180);
        p.y = room;
      });
      const head = open ? part?.el : spot.head;
      if (head !== drag.head) {
        drag.head?.removeAttribute('data-target');
        head?.setAttribute('data-target', '');
        drag.head = head;
      }
    };

    /** Which rows are the first and last of their card, counting the free place. In between there's a line, no corners. */
    const shape = () => {
      const { others, li, open, spot } = drag;
      const at = open ? -1 : spot.at;
      const isRow = (k) => others[k]?.el.dataset.u === 'row';
      const set = (el, top, end) => { el.toggleAttribute('data-top', top); el.toggleAttribute('data-end', end); };
      others.forEach((u, k) => {
        if (!isRow(k)) return;
        const top = k !== at && !isRow(k - 1);
        const end = k + 1 !== at && !isRow(k + 1);
        if (u.edge !== `${top}${end}`) { u.edge = `${top}${end}`; set(u.el, top, end); }
      });
      set(li, Boolean(open) || !isRow(at - 1), Boolean(open) || !isRow(at));
    };

    const goTo = (n) => {
      drag.n = n;
      drag.spot = drag.spots[n];
      drag.part = null;
      arrange();
      label(drag.spot.date);
    };

    /** Open the gap the row was dragged into. Coming from below, what's above moves up instead of what's below down. */
    const openGap = (gap, below) => {
      const { h } = drag;
      const el = drawGap(gap);
      const r = box.getBoundingClientRect();
      el.style.cssText = `left:${r.left + scrollX}px;width:${r.width}px;top:${gap.top}px`;
      document.body.append(el);
      const size = el.offsetHeight;
      const parts = gap.days ? [...el.children].map((e) => {
        const top = e.offsetTop + e.offsetHeight + parseFloat(getComputedStyle(e).marginBottom);
        return { el: e, date: e.dataset.date, y: 0, top, middle: gap.top + top + h / 2 };
      }) : [];
      drag.gapEl = el;
      drag.open = { gap, el, size, parts, top: gap.top, below };
      if (gap.wheel) {
        // Coming from above it starts at its newest day, from below at its oldest
        const w = el.firstChild;
        drag.wheel = { el: w, ...gap.wheel, pos: below ? gap.wheel.count - 1 : 0, held: 0, way: 0, day: null };
        el.style.top = `${gap.top + h / 2}px`; // the room is shared above and below it
        drag.body.classList.add('aside');
        w.dataset.active = '';
        drawWheel(w, drag.wheel.pos);
      }
      box.style.paddingBottom = `${size}px`;
      const was = scrollY;
      if (below) window.scrollBy({ top: size, behavior: 'instant' });
      drag.part = parts.length ? parts[below ? parts.length - 1 : 0] : null;
      if (!still()) el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180, easing: 'ease-out' });
      arrange(scrollY - was, size);
      if (drag.part) label(drag.part.date);
    };

    /** The row left it for place `n`: what's there stays where it is, and the other side closes up. */
    const closeGap = (n) => {
      const { el, size, gap } = drag.open;
      drag.open = null;
      drag.wheel = null;
      drag.gapEl = null;
      drag.body.classList.remove('aside');
      const was = scrollY;
      if (n > gap.after) window.scrollBy({ top: -size, behavior: 'instant' });
      box.style.paddingBottom = '';
      const scrolled = scrollY - was;
      slide(el, scrolled, 220);
      if (still()) el.remove();
      else el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 120, fill: 'forwards' }).onfinish = () => el.remove();
      drag.n = n;
      drag.spot = drag.spots[n];
      drag.part = null;
      arrange(scrolled, -size);
      label(drag.spot.date);
    };

    const label = (date) => {
      const { badge, spots, home } = drag;
      drag.date = date;
      if (date !== spots[home].date) badge.textContent = dayLabel(dayNumber(date));
      badge.classList.toggle('on', date !== spots[home].date);
    };

    const turn = (middle, dt, now) => {
      const { wheel, open, h } = drag;
      const reach = clamp((middle - (open.top + (open.size + h) / 2)) / (open.size / 2), -1, 1);
      const way = Math.sign(wheelSpeed(reach, 0, wheel.count));
      wheel.held = way === wheel.way ? wheel.held + dt : 0;
      wheel.way = way;
      const speed = wheelSpeed(reach, wheel.held, wheel.count);
      if (speed) wheel.pos = clamp(wheel.pos + speed * dt, 0, wheel.count - 1);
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
      const { y, open, wheel, h } = drag;
      const top = 76;
      const bottom = innerHeight - 40; // the bottom bar is out of the way (styles.css), but a thumb doesn't reach the very edge
      const zone = 74;
      let by = y < top + zone ? -(top + zone - y) / zone : y > bottom - zone ? (y - bottom + zone) / zone : 0;
      if (!by) return false;
      // Hold still once the whole wheel is on screen, or it would run away while turning
      if (wheel && (by < 0 ? open.top + h / 2 - scrollY > top : open.top + open.size + h / 2 - scrollY < bottom)) return false;
      by = clamp(by, -1.4, 1.4);
      const was = scrollY;
      window.scrollBy({ top: Math.sign(by) * by * by * 850 * dt, behavior: 'instant' });
      return scrollY !== was;
    };

    const frame = (now) => {
      if (!drag) return;
      const dt = Math.min(0.05, Math.max(0.001, (now - drag.last) / 1000));
      drag.last = now;
      const scrolling = scroll(dt);
      skipFar();
      const top = drag.y - drag.grab;
      drag.speed += (Math.abs(top - drag.top) / dt - drag.speed) * 0.35;
      if (top !== drag.top) {
        drag.top = top;
        drag.ghost.style.transform = `translate3d(0,${top}px,0)`;
      }
      const middle = top + drag.h / 2 + scrollY;
      const { spots, gaps, open } = drag;
      if (open) {
        const { after } = open.gap;
        if (after >= 0 && middle < spots[after].middle + SHUT) closeGap(after);
        else if (spots[after + 1] && middle > spots[after + 1].middle + open.size - SHUT) closeGap(after + 1);
        else if (drag.wheel) turn(middle, dt, now);
        else {
          const near = open.parts.reduce((a, b) => (Math.abs(b.middle - middle) < Math.abs(a.middle - middle) ? b : a));
          if (near !== drag.part) { drag.part = near; arrange(); label(near.date); }
        }
      } else {
        let n = drag.n;
        while (n + 1 < spots.length && middle > (spots[n].middle + spots[n + 1].middle) / 2) n++;
        while (n > 0 && middle < (spots[n - 1].middle + spots[n].middle) / 2) n--;
        if (n !== drag.n) goTo(n);
        if (!scrolling && drag.speed < CALM) {
          const off = middle - spots[n].middle;
          const gap = Math.abs(off) > OPEN && gaps.find((g) => g.after === (off > 0 ? n : n - 1));
          if (gap) openGap(gap, off < 0);
        }
      }
      drag.raf = requestAnimationFrame(frame);
    };

    /* ---- Letting go ---- */

    const finish = (cancel) => {
      const d = drag;
      if (!d) return;
      if (d.opening) { giveUp(); return; }
      drag = null;
      cancelAnimationFrame(d.raf);
      const same = cancel || (!d.open && d.n === d.home);
      const home = d.spots[d.home].top;
      const before = places();
      // The empty days fade out while the list closes over them; the one it was dropped on becomes a real one
      if (d.open) {
        d.open.parts.forEach((p) => { if (!same) before.set(`d${p.date}`, p.el.getBoundingClientRect().top); });
        if (!same && d.part) d.part.el.style.visibility = 'hidden';
        const r = d.open.el.getBoundingClientRect();
        d.open.el.style.position = 'fixed';
        d.open.el.style.left = `${r.left}px`;
        d.open.el.style.top = `${r.top}px`;
      }
      let target = d.top; // on a wheel it lands where it's held
      if (cancel) target = home + (d.open && d.open.gap.after < d.home ? d.open.size : 0) - scrollY;
      else if (!d.wheel) target = d.sourceTop + d.liY - scrollY;
      delete box.dataset.sorting;
      box.dataset.settling = '';
      box.style.paddingBottom = '';
      for (const { el, y, edge } of [...d.others, { el: d.li, y: 1, edge: 1 }]) {
        if (y) el.style.transform = '';
        if (edge) { el.removeAttribute('data-top'); el.removeAttribute('data-end'); }
      }
      d.head?.removeAttribute('data-target');
      d.li.removeAttribute('data-hidden');
      const from = d.blocks.find((b) => b.el.contains(d.li));
      if (from?.off) show(from); // its size is about to change
      act.current.onDrop(same ? null : { id: d.id, date: d.date, above: d.open ? null : d.spot.above });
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
      d.open?.el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: ms * 0.6, fill: 'forwards' });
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
        d.open?.el.remove();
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
      if (drag) giveUp(true);
      tidy?.();
      showAll(hidden, true);
    };
  }, [list, version, enabled]);
}
