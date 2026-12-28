import { useEffect, useRef, useState } from 'react';
import { Divide, Minus, Plus, X } from 'lucide-react';
import { formatMoney, isSum, parseAmount } from '../logic.js';
import { useMedia } from '../useMedia.js';
import { Collapse } from './motion.jsx';

// Icons, not the characters: the font draws those below the middle of the button
const KEYS = [['+', 'Plus', Plus], ['−', 'Minus', Minus], ['×', 'Times', X], ['÷', 'Divided by', Divide]];

/** The big amount at the top of a form. Takes sums too: 450+120 (see parseAmount). */
export function AmountHero({ value, onChange, currency, label = 'Amount', ...rest }) {
  const field = useRef(null);
  const total = isSum(value) ? parseAmount(value) : NaN;
  const long = value.length > 8;
  return (
    <div className={`amount-hero ${long ? 'long' : ''}`}>
      <div className="money-input">
        {currency && <span className="prefix">{currency.trim()}</span>}
        <input
          ref={field}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          inputMode="decimal"
          placeholder="0"
          aria-label={label}
          style={long ? { width: `${Math.min(value.length, 22)}ch` } : undefined}
          {...rest}
        />
      </div>
      <Collapse>{total >= 0 && <div className="sum-total">= {formatMoney(total, currency)}</div>}</Collapse>
      <SumKeys field={field} startOpen={Boolean(rest.autoFocus)} />
    </div>
  );
}

/**
 * + − × ÷ right under an amount field while it's being typed in, since a phone's number keyboard
 * doesn't have them. Touch screens only: elsewhere people type them. `field` = the input's ref;
 * `text` (optional) = what's in it, to show the result next to the keys.
 */
export function SumKeys({ field, text = '', currency = '', startOpen = false }) {
  const touch = useMedia('(pointer: coarse)');
  const [focused, setFocused] = useState(startOpen);
  useEffect(() => {
    const el = field.current;
    const update = () => setFocused(document.activeElement === el);
    const blur = () => setFocused(false);
    update();
    el.addEventListener('focus', update);
    el.addEventListener('blur', blur);
    return () => {
      el.removeEventListener('focus', update);
      el.removeEventListener('blur', blur);
    };
  }, [field]);
  const total = isSum(text) ? parseAmount(text) : NaN;

  function press(key) {
    const el = field.current;
    const at = el.selectionStart ?? el.value.length;
    const before = el.value.slice(0, at).trimEnd();
    if (!before) return;
    const swap = /[-+*/×÷−]$/.test(before); // changed their mind: replace the last one
    el.setRangeText(key, swap ? before.length - 1 : at, el.selectionEnd ?? at, 'end');
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }

  return (
    <Collapse>
      {touch && focused && (
        <div className="sum-keys" role="toolbar" aria-label="Add up">
          {KEYS.map(([key, name, Icon]) => (
            // preventDefault: the field keeps the focus, so the phone's keyboard stays open
            <button type="button" key={key} tabIndex={-1} aria-label={name} onMouseDown={(e) => e.preventDefault()} onClick={() => press(key)}><Icon size={20} strokeWidth={2.4} aria-hidden="true" /></button>
          ))}
          {total >= 0 && <span className="sum-result">= {formatMoney(total, currency)}</span>}
        </div>
      )}
    </Collapse>
  );
}
