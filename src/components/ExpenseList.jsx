import { useMemo, useRef } from 'react';
import { ArrowRight, ReceiptText, Repeat, SearchX, Sparkles } from 'lucide-react';
import { expensePayers, expenseShares, formatMoney, payerLabel } from '../logic.js';
import { POT_ID } from '../pot.js';
import { filterEntries, isFiltering, NO_FILTER } from '../filter.js';
import { everyLabel, repeatOf } from '../repeat.js';
import { categoryOf } from '../category.js';
import { CategoryTile } from './ui.jsx';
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
  return dt.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: dt.getFullYear() === today.getFullYear() ? undefined : 'numeric' });
}

// Split equally, except that someone else got the odd paisa (imported, splitwise.js)
const oddPaisa = (split) => split?.mode === 'exact' && !split.items && split.manual?.length === 0;

export default function ExpenseList({ entries, byId, activeCount, me, mine: together, currency, marks, onOpen, onAdd, repeats, hasPeople, readOnly, people, categories, filter, onFilter, filterOpen, onFilterOpen }) {
  const on = isFiltering(filter);
  const shown = useMemo(
    () => (on ? filterEntries(entries, filter, (id) => byId[id]?.name || '', categoryOf) : entries),
    [entries, filter, on, byId],
  );
  // Picking another filter fades the new list in (typing doesn't, nor does the first load)
  const picked = [filter.type, filter.person, filter.role, filter.category].join();
  const swap = useRef({ picked, on: false });
  if (swap.current.picked !== picked) swap.current = { picked, on: true };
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
  const sorted = [...shown].sort((a, b) =>
    (b.date || '').localeCompare(a.date || '') || (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0),
  );
  const groups = [];
  for (const e of sorted) {
    const last = groups[groups.length - 1];
    if (last && last.date === e.date) last.items.push(e);
    else groups.push({ date: e.date, items: [e] });
  }
  const dot = (e) => marks?.has(e.id) && <span className="new-dot" role="img" aria-label={marks.get(e.id)} title={marks.get(e.id)} />;
  const name = (id) => (id === me ? 'You' : byId[id]?.name || 'Someone');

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
      <div key={picked} className={swap.current.on ? 'list-swap' : ''}>
      {on && !shown.length && (
        <div className="empty no-match">
          <div className="empty-art"><SearchX size={34} /></div>
          <h3>Nothing matches</h3>
          <button className="btn" onClick={() => onFilter(NO_FILTER)}>Show everything</button>
        </div>
      )}
      {groups.map((g) => {
        const dayTotal = g.items.filter((e) => e.type !== 'payment').reduce((a, e) => a + e.amount, 0);
        return (
          <section key={g.date || 'none'}>
            <div className="date-head">
              <h4>{dateLabel(g.date)}</h4>
              {dayTotal > 0 && <span className="day-total">{formatMoney(dayTotal, currency)}</span>}
            </div>
            <ul className="list card flush">
              {g.items.map((e) => {
                if (e.type === 'payment') {
                  return (
                    <li key={e.id} className="list-item clickable payment" onClick={() => onOpen(e)}>
                      <span className="tile-wrap">
                        <span className="tile t-payment" style={{ width: 40, height: 40 }} aria-hidden="true">
                          <ArrowRight size={19} />
                        </span>
                        {dot(e)}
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
                  <li key={e.id} className="list-item clickable expense-row" onClick={() => onOpen(e)}>
                    <span className="tile-wrap"><CategoryTile title={e.title} category={e.category} />{dot(e)}</span>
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
              })}
            </ul>
          </section>
        );
      })}
      </div>
    </div>
  );
}
