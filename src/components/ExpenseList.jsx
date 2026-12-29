import { Fragment, memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { ArrowRight, ChevronDown, ChevronUp, Hand, ReceiptText, Repeat, SearchX, Sparkles } from 'lucide-react';
import { expensePayers, expenseShares, formatMoney, payerLabel } from '../logic.js';
import { POT_ID } from '../pot.js';
import { filterEntries, isFiltering, NO_FILTER } from '../filter.js';
import { everyLabel, repeatOf } from '../repeat.js';
import { sameContent } from '../history.js';
import { categoryOf } from '../category.js';
import { CategoryTile } from './ui.jsx';
import { compareEntries, dayNumber, daysAbove, daysBelow, daysBetween, placeEntry } from '../order.js';
import { dayLabel, drawWheel, FACES, useSortDrag } from '../useSortDrag.js';
import { getSorted, setSorted } from '../storage.js';
import { Collapse } from './motion.jsx';
import ExpenseFilter from './ExpenseFilter.jsx';

const SEARCH_FROM = 6; // a shorter list is quicker to read than to search

function dateLabel(d) {
  if (!d) return 'Undated';
  const dt = new Date(`${d}T00:00:00`);
  const today = new Date();
  const y = new Date(); y.setDate(today.getDate() - 1);
  const same = (a, b) => a.toDateString() === b.toDateString();
  if (same(dt, today)) return 'Today';
  if (same(dt, y)) return 'Yesterday';
  const n = dayNumber(d);
  return Number.isNaN(n) ? d : dayLabel(n);
}

// Split equally, except that someone else got the odd paisa (imported, splitwise.js)
const oddPaisa = (split) => split?.mode === 'exact' && !split.items && split.manual?.length === 0;

/**
 * One expense or payment. Every change to the trip gives new objects for all of them, so it's only drawn again
 * when it was changed itself, or something they share was: with hundreds of rows that would cost several frames.
 */
const Row = memo(({ e, mark, onOpen, byId, activeCount, me, mine: together, currency, repeats }) => {
  const dot = mark && <span className="new-dot" role="img" aria-label={mark} title={mark} />;
  const name = (id) => (id === me ? 'You' : byId[id]?.name || 'Someone');
  if (e.type === 'payment') {
    return (
      <li data-u="row" data-id={e.id} className="list-item clickable payment" onClick={() => onOpen(e.id)}>
        <span className="tile-wrap">
          <span className="tile t-payment" style={{ width: 40, height: 40 }} aria-hidden="true">
            <ArrowRight size={19} />
          </span>
          {dot}
        </span>
        <div className="grow">
          <div className="title-line ellipsis">
            {e.to === POT_ID ? <><strong>{name(e.from)}</strong> put money in the pot</>
              : e.from === POT_ID ? <><strong>{name(e.to)}</strong> got money back from the pot</>
                : <><strong>{name(e.from)}</strong> paid <strong>{name(e.to)}</strong></>}
          </div>
          <div className="sub-line ellipsis">{e.note || (e.to === POT_ID ? 'Common pot' : 'Settle-up payment')}</div>
        </div>
        <div className="amount">{formatMoney(e.amount, currency)}</div>
      </li>
    );
  }
  const repeat = repeatOf(repeats, e.id);
  const shares = expenseShares(e);
  const n = Object.keys(shares).length;
  let mine = null;
  if (me) {
    // With a shared balance, what it means for both of you
    const sum = (map) => together.reduce((a, id) => a + (map[id] || 0), 0);
    const owed = sum(shares);
    const payers = expensePayers(e);
    const paid = sum(payers);
    const net = paid - owed;
    if (net > 0) mine = <div className="impact pos">you lent {formatMoney(net, currency)}</div>;
    else if (net < 0 && !payers[POT_ID]) mine = <div className="impact neg">you owe {formatMoney(-net, currency)}</div>;
    else if (owed) mine = <div className="impact muted">your share {formatMoney(owed, currency)}</div>;
    else mine = <div className="impact muted">not involved</div>;
  }
  return (
    <li data-u="row" data-id={e.id} className="list-item clickable expense-row" onClick={() => onOpen(e.id)}>
      <span className="tile-wrap"><CategoryTile title={e.title} category={e.category} />{dot}</span>
      <div className="grow">
        <div className="title-line clamp-2" title={e.title}>{e.title}</div>
        <div className="sub-line clamp-2">
          {payerLabel(e, name, me)} paid · {n === activeCount ? 'everyone' : `${n} ${n === 1 ? 'person' : 'people'}`}
          {e.split?.mode !== 'equal' && !oddPaisa(e.split) && ` · ${e.split?.items ? 'by item' : e.split?.mode === 'exact' ? 'exact amounts' : 'by percentage'}`}
          {repeat && <Repeat className="repeat-icon" size={13} role="img" aria-label={`Repeats ${everyLabel(repeat.every).toLowerCase()}`} />}
        </div>
      </div>
      <div className="right">
        <div className="amount">{formatMoney(e.amount, currency)}</div>
        {mine}
      </div>
    </li>
  );
}, ({ e: a, mine: x, ...before }, { e: b, mine: y, ...after }) =>
  a.id === b.id && String(x) === String(y) && Object.keys(after).every((k) => before[k] === after[k]) && (a === b || sameContent(b.type, a, b)));

/** The empty days between two others, only there while dragging: listed, or on a wheel if there are many. */
function EmptyDays({ gap }) {
  const wheel = useRef(null);
  useLayoutEffect(() => { if (wheel.current) drawWheel(wheel.current, 0); }, []);
  if (gap.days) {
    return gap.days.map((d) => (
      <div key={d} className="date-head empty-day" data-u="slot" data-date={d}><h4>{dateLabel(d)}</h4></div>
    ));
  }
  return (
    <div className="date-wheel" data-u="wheel" data-from={gap.wheel.from} data-count={gap.wheel.count} ref={wheel}>
      <ChevronUp size={16} />
      <div className="wheel-drum">{Array.from({ length: FACES }, (_, i) => <span key={i} className="wheel-day" />)}</div>
      <ChevronDown size={16} />
    </div>
  );
}

/** `onMove(entry, date, orders)` saves a row that was dragged (order.js) and returns a promise; without it, rows stay put. */
export default function ExpenseList({ entries: saved, onMove, byId, activeCount, me, mine: together, currency, marks, onOpen, onAdd, repeats, hasPeople, readOnly, people, categories, filter, onFilter, filterOpen, onFilterOpen }) {
  const on = isFiltering(filter);
  // What was just dragged, until it comes back from the database: the list must not jump back in between
  const [moved, setMoved] = useState(null); // { id, date, orders }
  const entries = useMemo(() => (moved
    ? saved.map((e) => (e.id === moved.id || e.id in moved.orders
      ? { ...e, ...(e.id === moved.id && { date: moved.date }), ...(e.id in moved.orders && { order: moved.orders[e.id] }) }
      : e))
    : saved), [saved, moved]);
  useEffect(() => {
    if (!moved) return undefined;
    const there = saved.every((e) => (e.id !== moved.id || e.date === moved.date) && (!(e.id in moved.orders) || e.order === moved.orders[e.id]));
    if (there) { setMoved(null); return undefined; }
    const t = setTimeout(() => setMoved(null), 5000);
    return () => clearTimeout(t);
  }, [saved, moved]);
  const shown = useMemo(
    () => (on ? filterEntries(entries, filter, (id) => byId[id]?.name || '', categoryOf) : entries),
    [entries, filter, on, byId],
  );
  // Picking another filter fades the new list in (typing doesn't, nor does the first load)
  const picked = [filter.type, filter.person, filter.role, filter.category].join();
  const swap = useRef({ picked, on: false });
  if (swap.current.picked !== picked) swap.current = { picked, on: true };
  const groups = useMemo(() => {
    const days = [];
    for (const e of [...shown].sort(compareEntries)) {
      const last = days[days.length - 1];
      if (last && last.date === e.date) last.items.push(e);
      else days.push({ date: e.date, items: [e] });
    }
    return days;
  }, [shown]);

  const latest = useRef();
  latest.current = { entries, onOpen };
  const open = useCallback((id) => latest.current.onOpen(latest.current.entries.find((e) => e.id === id)), []);

  const list = useRef(null);
  const [lifted, setLifted] = useState(null); // the days as they were when a row was lifted: nothing may move under the finger
  const [sorted, setSortedNow] = useState(getSorted);
  const canSort = Boolean(onMove) && entries.length > 0;
  useSortDrag({
    list, version: picked, enabled: canSort,
    onLift: () => flushSync(() => setLifted(groups)),
    onDrop: (to) => {
      const entry = to && entries.find((e) => e.id === to.id);
      const orders = entry && placeEntry(entries, entry, to.date, to.above);
      const change = entry && (to.date !== entry.date || Object.keys(orders).length > 0);
      flushSync(() => {
        setLifted(null);
        if (change) setMoved({ id: entry.id, date: to.date, orders });
      });
      if (!change) return;
      if (!sorted) { setSorted(); setSortedNow(true); }
      onMove(entry, to.date, orders).catch(() => setMoved(null));
    },
  });

  if (!entries.length) {
    return (
      <div className="empty">
        <div className="empty-art"><ReceiptText size={38} /></div>
        <h3>No expenses yet</h3>
        <p>{readOnly ? 'They show up here as soon as someone in the group adds them.' : hasPeople ? 'Add the first one: hotel, cab, that round of chai. Everyone sees it instantly.' : 'Add the people on this trip above to get started.'}</p>
        {hasPeople && !readOnly && (
          <button className="btn primary" onClick={onAdd}><Sparkles size={17} /> Add the first expense</button>
        )}
      </div>
    );
  }
  const days = lifted || groups;
  return (
    <div className="expense-list">
      {(entries.length >= SEARCH_FROM || on) && (
        <ExpenseFilter
          filter={filter}
          onChange={onFilter}
          open={filterOpen}
          onOpen={onFilterOpen}
          people={people}
          categories={categories}
          me={me}
          currency={currency}
          found={on ? { count: shown.length, all: entries.length, total: shown.reduce((a, e) => (e.type === 'payment' ? a : a + e.amount), 0) } : null}
        />
      )}
      <div ref={list} key={picked} className={`days ${swap.current.on ? 'list-swap' : ''} ${canSort ? 'can-sort' : ''}`}>
      {on && !shown.length && (
        <div className="empty no-match">
          <div className="empty-art"><SearchX size={34} /></div>
          <h3>Nothing matches</h3>
          <button className="btn" onClick={() => onFilter(NO_FILTER)}>Show everything</button>
        </div>
      )}
      {days.map((g, i) => {
        const day = dayNumber(g.date);
        const above = !lifted || Number.isNaN(day) ? null : i ? daysBetween(dayNumber(days[i - 1].date), day) : daysAbove(day, dayNumber(new Date().toLocaleDateString('en-CA')));
        const last = lifted && !Number.isNaN(day) && !days[i + 1]?.date;
        const dayTotal = g.items.filter((e) => e.type !== 'payment').reduce((a, e) => a + e.amount, 0);
        return (
          <Fragment key={g.date || 'none'}>
          {above && <EmptyDays gap={above} />}
          <section>
            <div className="date-head" data-u="head" data-date={g.date || ''}>
              <h4>{dateLabel(g.date)}</h4>
              {dayTotal > 0 && <span className="day-total">{formatMoney(dayTotal, currency)}</span>}
            </div>
            <ul className="list card flush">
              {g.items.map((e) => (
                <Row key={e.id} e={e} mark={marks?.get(e.id)} onOpen={open} byId={byId} activeCount={activeCount} me={me} mine={together} currency={currency} repeats={repeats} />
              ))}
            </ul>
          </section>
          {last && <EmptyDays gap={daysBelow(day)} />}
          </Fragment>
        );
      })}
      </div>
      <Collapse>
        {canSort && !sorted && entries.length > 1 && (
          <p className="sort-hint"><Hand size={15} aria-hidden="true" /> Hold and drag to change the order or date</p>
        )}
      </Collapse>
    </div>
  );
}
