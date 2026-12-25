import { useState } from 'react';
import { Check, Lock, RotateCcw } from 'lucide-react';
import { formatMoney } from '../logic.js';
import { leftLabel } from '../split.js';
import { Avatar } from './ui.jsx';
import { Collapse } from './motion.jsx';

const MODES = [
  ['equal', 'Equal'],
  ['exact', 'Exact'],
  ['shares', 'Shares'],
];

/**
 * Tabs + people list for splitting an expense. In Exact and Shares, a typed value is locked and
 * everyone else adjusts to fill the rest (see split.js). Emptying a field or tapping its lock
 * makes that person automatic again.
 */
export default function SplitEditor({
  people, mode, onMode, included, onInclude, onIncludeAll, plan, money, amount, currency, onType, onRelease, onReset,
}) {
  // While a field is focused it may be empty; it only goes back to automatic on blur
  const [focused, setFocused] = useState(null);
  const allIncluded = people.every((p) => included[p.id]);
  const custom = mode !== 'equal';
  const locked = custom ? plan.manual : [];
  const showStatus = custom && (mode === 'shares' || amount > 0) && people.some((p) => included[p.id]);

  return (
    <>
      <div className="field">
        <span>Split</span>
        <div className="segmented">
          {MODES.map(([id, label]) => (
            <button type="button" key={id} className={mode === id ? 'active' : ''} onClick={() => onMode(id)}>{label}</button>
          ))}
        </div>
      </div>

      <div className="split-head">
        <button type="button" className="link-btn" onClick={() => onIncludeAll(!allIncluded)}>
          {allIncluded ? 'Select none' : 'Select all'}
        </button>
        {showStatus && (
          <span className={`adds-up ${plan.left === 0 ? 'pos' : 'neg'}`}>
            {plan.left === 0
              ? <><Check size={13} style={{ verticalAlign: -2 }} /> Adds up</>
              : leftLabel(plan.left, mode, currency)}
          </span>
        )}
      </div>

      <ul className={`split-list ${custom ? 'custom' : ''}`}>
        {people.map((p) => {
          const on = included[p.id];
          const isLocked = locked.includes(p.id);
          const typing = focused?.id === p.id && focused.empty;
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
              {mode === 'equal' && on && (
                <span className="muted small share-amt">{money[p.id] ? formatMoney(money[p.id], currency) : '–'}</span>
              )}
              {custom && on && (
                  <div className={`money-input small-input ${mode === 'shares' ? 'pct-input' : ''} ${isLocked ? 'locked' : 'auto'}`}>
                    {isLocked && (
                      <button
                        type="button"
                        className="lock-btn"
                        onClick={() => onRelease(p.id)}
                        aria-label={`Unlock ${p.name}, adjust automatically`}
                        title="Fixed. Tap to adjust automatically"
                      >
                        <Lock size={13} />
                      </button>
                    )}
                    {mode === 'exact' && currency && !isLocked && <span className="prefix">{currency}</span>}
                    <input
                      value={typing ? '' : plan.text[p.id] ?? ''}
                      onFocus={(e) => e.target.select()}
                      onChange={(e) => {
                        setFocused({ id: p.id, empty: e.target.value === '' });
                        onType(p.id, e.target.value);
                      }}
                      onBlur={() => setFocused(null)}
                      inputMode="decimal"
                      placeholder={plan.text[p.id] || '0'}
                      aria-label={`${p.name}'s ${mode === 'exact' ? 'amount' : 'percentage'}`}
                    />
                    {mode === 'shares' && <span className="suffix">%</span>}
                  </div>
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
