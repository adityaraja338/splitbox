import { useEffect, useRef, useState } from 'react';
import { Plus, X } from 'lucide-react';
import { MAX_ITEMS, newItem, whoHad } from '../bill.js';
import { formatMoney, resolveSum } from '../logic.js';
import { Avatar } from './ui.jsx';
import { SumKeys } from './AmountInput.jsx';
import { Collapse } from './motion.jsx';

/** The bill, line by line (see bill.js). `people` = who was there; `plan` = planBill()'s result. */
export default function BillItems({ people, items, onItems, plan, currency }) {
  const [known] = useState(() => new Set(items.map((i) => i.key))); // there from the start: no animation or focus
  const shown = items.filter((i) => !i.gone);
  const change = (key, patch) => onItems((l) => l.map((i) => (i.key === key ? { ...i, ...patch } : i)));
  const add = () => shown.length < MAX_ITEMS && onItems((l) => [...l, newItem()]);
  const lots = plan.extra > plan.sum * 0.35;

  return (
    <div className="bill">
      <ul className="bill-items" aria-label="Items on the bill">
        {items.map((it) => (
          <Line
            key={it.key}
            item={it}
            fresh={!known.has(it.key)}
            people={people}
            currency={currency}
            onChange={(patch) => change(it.key, patch)}
            onNext={add}
            last={shown.at(-1) === it}
          />
        ))}
      </ul>
      <button type="button" className="btn soft block bill-add" onClick={add} disabled={shown.length >= MAX_ITEMS}><Plus size={16} /> Add item</button>
      <Collapse>
        {plan.sum > 0 && (
          <div className="bill-sum">
            <div><span>Items</span><span className="num">{formatMoney(plan.sum, currency)}</span></div>
            {plan.extra !== 0 && (
              <div>
                <span>{plan.extra > 0 ? 'Tax, tip & other' : 'Discount'}</span>
                <span className="num">{plan.extra < 0 && '−'}{formatMoney(Math.abs(plan.extra), currency)}</span>
              </div>
            )}
            <p className={`small ${lots ? 'neg' : 'muted'}`}>
              {plan.extra === 0 ? 'Tax or tip on top? Type the full bill as the amount above.'
                : lots ? 'That\'s a lot on top. Is an item missing?'
                  : 'Shared in proportion to what each person had.'}
            </p>
          </div>
        )}
      </Collapse>
    </div>
  );
}

function Line({ item, fresh, people, currency, onChange, onNext, last }) {
  const [open, setOpen] = useState(!fresh); // a new line unfolds
  const [typing, setTyping] = useState(false);
  const price = useRef(null);
  useEffect(() => setOpen(true), []);
  const label = item.name.trim() || 'this item';
  const had = people.filter((p) => item.people.includes(p.id)).map((p) => p.id);
  const everyone = !had.length;
  const nameOf = (id) => people.find((p) => p.id === id)?.name;
  const toggle = (id) => {
    const next = had.includes(id) ? had.filter((x) => x !== id) : [...had, id];
    onChange({ people: next.length === people.length ? [] : next });
  };
  const enter = (e, then) => {
    if (e.key !== 'Enter') return;
    e.preventDefault(); // the form isn't finished yet
    then();
  };
  return (
    <li>
      <Collapse>
        {open && !item.gone && (
          <div className="bill-item">
            <div className="bill-line">
              <input
                value={item.name}
                onChange={(e) => onChange({ name: e.target.value })}
                onKeyDown={(e) => enter(e, () => price.current?.focus())}
                placeholder="Item"
                aria-label="Item name"
                enterKeyHint="next"
                maxLength={60}
                autoFocus={fresh}
              />
              <div className="money-input small-input">
                {currency.trim() && <span className="prefix">{currency.trim()}</span>}
                <input
                  ref={price}
                  value={typing ? item.text : resolveSum(item.text)}
                  onFocus={() => setTyping(true)}
                  onBlur={() => setTyping(false)}
                  onChange={(e) => onChange({ text: e.target.value })}
                  onKeyDown={(e) => enter(e, () => (last && item.text.trim() ? onNext() : e.currentTarget.blur()))}
                  inputMode="decimal"
                  enterKeyHint="next"
                  placeholder="0"
                  aria-label={`Price of ${label}`}
                />
              </div>
              <button type="button" className="icon-btn" aria-label={`Remove ${label}`} title="Remove" onClick={() => onChange({ gone: true })}><X size={17} /></button>
            </div>
            <SumKeys field={price} text={item.text} currency={currency} />
            <div className="bill-who" role="group" aria-label={`Who had ${label}`}>
              {people.map((p) => (
                <button
                  type="button"
                  key={p.id}
                  data-name={p.name}
                  aria-label={p.name}
                  title={p.name}
                  aria-pressed={everyone || had.includes(p.id)}
                  className={`bill-face ${everyone ? '' : had.includes(p.id) ? 'on' : 'off'}`}
                  onClick={() => toggle(p.id)}
                >
                  <Avatar person={p} size={30} />
                </button>
              ))}
              <span className="muted small bill-had">{whoHad(had, people.length, nameOf)}</span>
            </div>
          </div>
        )}
      </Collapse>
    </li>
  );
}
