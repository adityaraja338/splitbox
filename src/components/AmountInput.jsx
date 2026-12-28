import { useEffect, useState } from 'react';
import { formatMoney, isSum, parseAmount } from '../logic.js';
import { Collapse, usePresence } from './motion.jsx';

const KEYS = [['+', 'Plus'], ['−', 'Minus'], ['×', 'Times'], ['÷', 'Divided by']];

/** The big amount at the top of a form. Takes sums too: 450+120 (see parseAmount). */
export function AmountHero({ value, onChange, currency, label = 'Amount', ...rest }) {
  const total = isSum(value) ? parseAmount(value) : NaN;
  const long = value.length > 8;
  return (
    <div className={`amount-hero ${long ? 'long' : ''}`}>
      <div className="money-input">
        {currency && <span className="prefix">{currency.trim()}</span>}
        <input
          value={value}
          onChange={(e) => onChange(e.target.value)}
          inputMode="decimal"
          placeholder="0"
          aria-label={label}
          data-sum
          style={long ? { width: `${Math.min(value.length, 22)}ch` } : undefined}
          {...rest}
        />
      </div>
      <Collapse>{total >= 0 && <div className="sum-total">= {formatMoney(total, currency)}</div>}</Collapse>
    </div>
  );
}

/**
 * + − × ÷ on top of the phone's keyboard, since number keyboards don't have them. Shows while an
 * input marked data-sum has the keyboard open. Mounted once, in App.
 */
export function SumKeys() {
  const [field, setField] = useState(null);
  const [text, setText] = useState('');
  const [lift, setLift] = useState(0); // how much of the window the keyboard covers

  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return undefined;
    const measure = () => setLift(vv.scale > 1.05 ? 0 : Math.round(window.innerHeight - vv.height - vv.offsetTop));
    const focus = (e) => {
      const el = e.target.matches?.('input[data-sum]') ? e.target : null;
      setField(el);
      if (el) setText(el.value);
      measure();
    };
    const blur = () => setField(null);
    const input = (e) => e.target.matches?.('input[data-sum]') && setText(e.target.value);
    document.addEventListener('focusin', focus);
    document.addEventListener('focusout', blur);
    document.addEventListener('input', input);
    vv.addEventListener('resize', measure);
    vv.addEventListener('scroll', measure);
    return () => {
      document.removeEventListener('focusin', focus);
      document.removeEventListener('focusout', blur);
      document.removeEventListener('input', input);
      vv.removeEventListener('resize', measure);
      vv.removeEventListener('scroll', measure);
    };
  }, []);

  const total = isSum(text) ? parseAmount(text) : NaN;
  const { mounted, closing, value } = usePresence(field && lift > 120 ? { lift, result: total >= 0 ? `= ${formatMoney(total)}` : '' } : null, 160);
  if (!mounted) return null;

  function press(key) {
    if (!field) return;
    const at = field.selectionStart ?? field.value.length;
    const before = field.value.slice(0, at).trimEnd();
    if (!before) return;
    const swap = /[-+*/×÷−]$/.test(before); // changed their mind: replace the last one
    field.setRangeText(key, swap ? before.length - 1 : at, field.selectionEnd ?? at, 'end');
    field.dispatchEvent(new Event('input', { bubbles: true }));
  }

  return (
    <div className={`sum-keys ${closing ? 'closing' : ''}`} style={{ bottom: value.lift }} role="toolbar" aria-label="Add up">
      {KEYS.map(([key, name]) => (
        // Keeping the focus in the field keeps the keyboard open
        <button type="button" key={key} aria-label={name} onPointerDown={(e) => e.preventDefault()} onMouseDown={(e) => e.preventDefault()} onClick={() => press(key)}>{key}</button>
      ))}
      <span className="sum-result">{value.result}</span>
    </div>
  );
}
