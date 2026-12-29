import { MONTHS_FROM, monthsBetween, stripPause } from './order.js';

/**
 * A long gap in the expense list while a row is dragged through it (useSortDrag.js): one week as tiles. Sideways
 * picks the day; held at an arrow, other weeks come by, faster with time. Longer gaps also get a row of month
 * letters to jump with. It's on the far side of where the finger came in, so it isn't touched on the way to the days.
 * Up and down is for leaving, so nothing here reacts to that.
 */

const EDGE = 30; // px at both sides for the arrows (also in styles.css)
const BEYOND = 14; // px past the far side of the strip
const DAYS = 7;
const LETTERS = 12;

const format = (options) => { let f; return (n) => (f ??= new Intl.DateTimeFormat(undefined, { ...options, timeZone: 'UTC' })).format(new Date(n * 86400000)); };
const short = format({ weekday: 'short', day: 'numeric', month: 'short' });
const long = format({ weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
const weekday = format({ weekday: 'narrow' });
const letter = format({ month: 'narrow' });
const dayOfMonth = (n) => new Date(n * 86400000).getUTCDate();
const yearOf = (n) => new Date(n * 86400000).getUTCFullYear();

/** "Thu, 11 Dec", with the year unless it's this one. */
export const dayLabel = (n) => (yearOf(n) === new Date().getFullYear() ? short : long)(n);

const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
const chevron = (d) => `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`;
const line = (name, cells) => `<div class="ws-line ${name}"><i>${chevron('m15 18-6-6 6-6')}</i><div class="ws-cells">${'<span></span>'.repeat(cells)}</div><i>${chevron('m9 18 6-6-6-6')}</i></div>`;

/** `from` = day number of the newest day, `below` = the row comes from below. */
export function weekStrip({ from: last, count }, below, still) {
  const first = last - count + 1;
  const shown = Math.min(DAYS, count);
  const months = count >= MONTHS_FROM ? monthsBetween(first, last) : null;
  const letters = months ? Math.min(LETTERS, months.length) : 0;
  let start = below ? first : last - shown + 1; // the first day on a tile
  let page = below || !months ? 0 : months.length - letters; // the first month with a letter
  let day = below ? first : last;
  let side = 0, onMonths = false, held = 0, wait = 0, width = 0, height = 0, days, dates;
  let at = null, along = 0, across = 0; // where the finger was, and how fast it goes sideways and up or down

  const el = document.createElement('div');
  el.className = `week-strip ${below ? 'from-below' : ''}`;
  el.innerHTML = `<div class="ws-date"><b></b> <span></span></div>${line('ws-days', shown)}${months ? line('ws-months', letters) : ''}`;
  const [name, year] = el.querySelector('.ws-date').children;
  const rowOf = (sel) => { const row = el.querySelector(sel); return row && { row, cells: row.querySelector('.ws-cells'), arrows: row.querySelectorAll('i') }; };
  days = rowOf('.ws-days');
  dates = rowOf('.ws-months');

  const canGo = (row, way) => (row === days ? (way < 0 ? start > first : start + shown - 1 < last) : (way < 0 ? page > 0 : page + letters < months.length));
  const draw = () => {
    name.textContent = short(day);
    year.textContent = yearOf(day);
    el.dataset.day = day;
    [...days.cells.children].forEach((c, i) => {
      const n = start + i;
      if (c.dataset.n !== String(n)) { c.dataset.n = n; c.innerHTML = `<small>${weekday(n)}</small>${dayOfMonth(n)}`; }
      c.classList.toggle('on', n === day);
    });
    if (months) {
      [...dates.cells.children].forEach((c, i) => {
        const n = months[page + i];
        if (c.dataset.n !== String(n)) { c.dataset.n = n; c.textContent = letter(n); }
        c.classList.toggle('on', day >= n && day < (months[page + i + 1] ?? Infinity) && day <= last);
      });
    }
    for (const row of months ? [days, dates] : [days]) {
      row.arrows.forEach((a, i) => {
        const way = i ? 1 : -1;
        a.classList.toggle('off', !canGo(row, way));
        a.classList.toggle('on', side === way && onMonths === (row === dates));
      });
    }
  };
  /** The month of the chosen day must have a letter in view. */
  const follow = () => {
    if (!months) return;
    const m = months.findLastIndex((n) => n <= day);
    if (m < page || m >= page + letters) page = clamp(m - (m < page ? letters - 1 : 0), 0, months.length - letters);
  };
  const turn = (row, way) => {
    if (row === days) {
      start = clamp(start + way * DAYS, first, last - shown + 1);
      day = way < 0 ? start : start + shown - 1;
      follow();
    } else page = clamp(page + way * LETTERS, 0, months.length - letters);
    if (!still) row.cells.animate([{ transform: `translateX(${way * 26}px)`, opacity: 0.3 }, { transform: 'none', opacity: 1 }], { duration: 140, easing: 'ease-out' });
  };

  draw(); // filled in before anyone measures it

  return {
    el,
    get day() { return day; },
    /** Once it's on the page. `x` = where the finger is: at an arrow already, it gets a moment longer. */
    begin(x) {
      width = el.offsetWidth;
      height = el.offsetHeight;
      const top = days.row.offsetTop;
      if (dates) dates.line = below ? top - 4 : dates.row.offsetTop - 4; // the border between the two rows
      wait = 0.6;
      this.move(x, below ? height : 0, 0);
      at = null;
    },
    /** Every frame: the finger's place in the strip, and the seconds since the last one. */
    move(x, y, dt) {
      const was = `${day} ${page} ${side} ${onMonths}`;
      if (at && dt) {
        along += (Math.abs(x - at.x) / dt - along) * 0.35;
        const v = Math.abs(y - at.y) / dt;
        across = Math.max(v, across + (v - across) * 0.35); // noticed at once
      }
      at = { x, y };
      if (below ? y < -BEYOND : y > height + BEYOND) x = null; // past it: the day stays, whatever is picked by then
      const over = Boolean(dates) && (below ? y < dates.line : y > dates.line);
      const way = x === null ? 0 : x < EDGE ? -1 : x > width - EDGE ? 1 : 0;
      if (way !== side || over !== onMonths) { held = 0; if (side || over !== onMonths || !way) wait = 0.16; }
      side = way;
      onMonths = over;
      const row = over ? dates : days;
      const cell = x === null ? 0 : clamp(Math.floor(((x - EDGE) / (width - 2 * EDGE)) * (over ? letters : shown)), 0, (over ? letters : shown) - 1);
      if (x === null) held = 0;
      else if (way) {
        held += dt;
        wait -= dt;
        if (wait <= 0 && canGo(row, way)) { turn(row, way); wait = over ? 0.6 : stripPause(held); }
        else if (!over) day = way < 0 ? start : start + shown - 1;
      } else if (over && across < 40 + along * 0.35) { // not on its way to the days, over other letters
        const month = months[page + cell];
        const next = months[page + cell + 1] ?? Infinity;
        if (day < month || day >= next) {
          day = Math.max(first, month);
          start = clamp(day, first, last - shown + 1);
        }
      } else if (!over) day = start + cell;
      if (was === `${day} ${page} ${side} ${onMonths}`) return false;
      draw();
      return true;
    },
  };
}
