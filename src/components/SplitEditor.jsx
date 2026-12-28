import { useRef, useState } from 'react';
import { Check, Lock, RotateCcw } from 'lucide-react';
import { formatMoney, resolveSum } from '../logic.js';
import { leftLabel } from '../split.js';
import { Avatar, Segmented } from './ui.jsx';
import { SumKeys } from './AmountInput.jsx';
import { Collapse } from './motion.jsx';
import BillItems from './BillItems.jsx';

const MODES = [
  ['equal', 'Equal'],
  ['exact', 'Exact'],
  ['shares', 'Shares'],
  ['items', 'Items'],
];

/**
 * One person's amount or percentage. Typing locks it; the lock (or emptying it) makes it automatic
 * again. While focused it may be empty; the automatic value only comes back on blur.
 */
export function PartInput({ name, label, percent = false, text = '', locked, currency, onType, onRelease }) {
  const field = useRef(null);
  const [empty, setEmpty] = useState(false);
  const [typing, setTyping] = useState(false); // a sum shows its result afterwards
  return (
    <>
      <div className={`money-input small-input ${percent ? 'pct-input' : ''} ${locked ? 'locked' : 'auto'}`}>
        {locked && (
          <button
            type="button"
            className="lock-btn"
            onClick={onRelease}
            aria-label={`Unlock ${name}, adjust automatically`}
            title="Fixed. Tap to adjust automatically"
          >
            <Lock size={13} />
          </button>
        )}
        {!percent && currency && !locked && <span className="prefix">{currency}</span>}
        <input
          ref={field}
          value={empty ? '' : typing ? text : resolveSum(text)}
          onFocus={(e) => { setTyping(true); e.target.select(); }}
          onChange={(e) => {
            setEmpty(e.target.value === '');
            onType(e.target.value);
          }}
          onBlur={() => { setEmpty(false); setTyping(false); }}
          inputMode="decimal"
          placeholder={text || '0'}
          aria-label={label}
        />
        {percent && <span className="suffix">%</span>}
      </div>
      {!percent && <SumKeys field={field} text={text} currency={currency} />}
    </>
  );
}

/**
 * Tabs + people list for splitting an expense. In Exact and Shares, a typed value is locked and
 * everyone else adjusts to fill the rest (see split.js). Emptying a field or tapping its lock
 * makes that person automatic again.
 */
export default function SplitEditor({
  people, shared, mode, onMode, included, onInclude, onIncludeAll, onIncludeOnly, plan, money, amount, currency, onType, onRelease, onReset, bill, items, onItems,
}) {
  const allIncluded = people.every((p) => included[p.id]);
  const custom = mode === 'exact' || mode === 'shares';
  const locked = custom ? plan.manual : [];
  const showStatus = custom && (mode === 'shares' || amount > 0) && people.some((p) => included[p.id]);

  return (
    <>
      <div className="field">
        <span>Split</span>
        <Segmented label="Split" options={MODES} value={mode} onChange={onMode} />
      </div>

      {/* By item: the lines first; the list below then says who was there and what it comes to */}
      <Collapse>
        {mode === 'items' && <BillItems people={people.filter((p) => included[p.id])} items={items} onItems={onItems} plan={bill} currency={currency} />}
      </Collapse>

      <div className="split-head">
        <button type="button" className="link-btn" onClick={() => onIncludeAll(!allIncluded)}>
          {allIncluded ? 'Select none' : 'Select all'}
        </button>
        {mode === 'items' && <span className="muted small">Who was there</span>}
        {showStatus && (
          <span className={`adds-up ${plan.left === 0 ? 'pos' : 'neg'}`}>
            {plan.left === 0
              ? <><Check size={13} style={{ verticalAlign: -2 }} /> Adds up</>
              : leftLabel(plan.left, mode, currency)}
          </span>
        )}
      </div>

      {shared.length > 0 && (
        <div className="chip-row chip-wrap only-row" role="group" aria-label="Only for">
          {shared.map((u) => {
            const on = people.every((p) => Boolean(included[p.id]) === u.members.includes(p));
            return (
              <button type="button" key={u.id} aria-pressed={on} className={`person-chip only-chip ${on ? 'active' : ''}`} onClick={() => (on ? onIncludeAll(true) : onIncludeOnly(u.members.map((m) => m.id)))}>
                <Avatar person={u} size={28} /> Only {u.name}
              </button>
            );
          })}
        </div>
      )}

      <ul className={`split-list ${custom ? 'custom' : ''}`}>
        {people.map((p) => {
          const on = included[p.id];
          const isLocked = locked.includes(p.id);
          return (
            <li key={p.id} className={on ? '' : 'off'}>
              <label className="check">
                <input type="checkbox" checked={on} onChange={(e) => onInclude(p.id, e.target.checked)} />
                <Avatar person={p} size={26} />
                <span className="grow split-name">
                  <span className="ellipsis block" title={p.name}>{p.name}</span>
                  {mode === 'shares' && on && amount > 0 && (
                    <span className="muted small block num">{formatMoney(money[p.id] || 0, currency)}</span>
                  )}
                </span>
              </label>
              {!custom && on && (
                <span className="muted small share-amt">{money[p.id] ? formatMoney(money[p.id], currency) : '–'}</span>
              )}
              {custom && on && (
                // key: fades in again between Exact and Shares
                <PartInput
                  key={mode}
                  name={p.name}
                  label={`${p.name}'s ${mode === 'exact' ? 'amount' : 'percentage'}`}
                  percent={mode === 'shares'}
                  text={plan.text[p.id]}
                  locked={isLocked}
                  currency={currency}
                  onType={(v) => onType(p.id, v)}
                  onRelease={() => onRelease(p.id)}
                />
              )}
            </li>
          );
        })}
      </ul>

      {/* Below the list, so switching tabs doesn't move the rows */}
      <Collapse>
        {custom && (
          <div className="split-help">
            <span className="muted small">
              {mode === 'exact' ? 'Amounts' : 'Percentages'} you type stay fixed. Everyone else adjusts to fill the rest.
            </span>
            {locked.length > 0 && (
              <button type="button" className="link-btn split-reset" onClick={onReset}><RotateCcw size={14} /> Reset to equal</button>
            )}
          </div>
        )}
      </Collapse>
    </>
  );
}
