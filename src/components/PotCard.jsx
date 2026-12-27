import { useState } from 'react';
import { ChevronDown, Pencil, Plus, Trash2 } from 'lucide-react';
import { addToPot, deleteEntry, removePot, setPotHolder } from '../api.js';
import { MAX_AMOUNT, formatMoney, parseAmount } from '../logic.js';
import { POT } from '../pot.js';
import { Avatar, Modal } from './ui.jsx';
import { Collapse } from './motion.jsx';

/**
 * Balances tab: the group's common pot. `pot` = { holder?, in, spent, back, left, from, used }, or null.
 * `people` are single people (never shared balances): each puts in their own money.
 */
export default function PotCard({ code, pot, people, byId, me, currency, flash, readOnly }) {
  const [sheet, setSheet] = useState(null); // 'money' | 'holder'
  const [open, setOpen] = useState(false);
  if (!pot && readOnly) return null;
  const money = (n) => formatMoney(n, currency);
  const holder = pot?.holder && byId[pot.holder];
  const givers = pot ? Object.keys(pot.from).sort((a, b) => pot.from[b] - pot.from[a] || (a < b ? -1 : 1)) : [];
  const out = pot ? pot.spent + pot.back : 0;

  return (
    <section className="card pot-card">
      <div className="pot-head">
        <Avatar person={POT} size={40} />
        <div className="grow">
          <h2>Common pot</h2>
          <span className="muted small block">
            {!pot ? 'Everyone chips in, shared costs come out of it.' : holder ? `${holder.id === me ? 'You keep' : `${holder.name} keeps`} the money` : 'Nobody is set to keep the money'}
          </span>
        </div>
        {!pot && <button className="btn soft small-btn pot-start" aria-label="Start a common pot" onClick={() => setSheet('money')}>Start</button>}
        {pot && !readOnly && <button className="icon-btn" aria-label="Change who keeps the pot" title="Change" onClick={() => setSheet('holder')}><Pencil size={17} /></button>}
      </div>
      <Collapse>
        {pot && (
          <div className="pot-body">
            <div className="big-line">
              <span className={`amount ${pot.left < 0 ? 'neg' : ''}`}>{money(Math.abs(pot.left))}</span>
              <span className="muted small">{pot.left < 0 ? 'short' : 'left'}</span>
            </div>
            <div className={`cost-bar ${pot.left < 0 ? 'short' : ''}`} aria-hidden="true"><span style={{ width: `${pot.in ? Math.min(100, (out / pot.in) * 100) : out ? 100 : 0}%` }} /></div>
            <p className="muted small">
              {[`${money(pot.in)} put in`, `${money(pot.spent)} spent`, pot.back > 0 && `${money(pot.back)} given back`].filter(Boolean).join(' · ')}
            </p>
            {pot.left < 0 && <p className="neg small">The pot paid more than it had. Add money, or edit an expense and pick who really paid.</p>}
            {pot.left > 0 && <p className="muted small">What's left counts as owed back to the group, so it's shared out when you settle up.</p>}
            {givers.length > 0 && (
              <button type="button" className={`link-btn small history-btn pot-who-btn ${open ? 'open' : ''}`} aria-expanded={open} onClick={() => setOpen(!open)}>
                Who put in what <ChevronDown size={15} aria-hidden="true" />
              </button>
            )}
            <Collapse>
              {open && givers.length > 0 && (
                <ul className="split-list pot-who">
                  {givers.map((id) => (
                    <li key={id}>
                      <Avatar person={byId[id]} size={26} />
                      <span className="grow ellipsis">{id === me ? 'You' : byId[id]?.name || 'Someone'}</span>
                      <span className="strong num">{money(pot.from[id])}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Collapse>
            {!readOnly && <button className="btn soft block pot-add" onClick={() => setSheet('money')}><Plus size={16} /> Add money</button>}
          </div>
        )}
      </Collapse>
      {sheet === 'money' && <MoneySheet code={code} pot={pot} people={people} me={me} currency={currency} flash={flash} onClose={() => setSheet(null)} />}
      {sheet === 'holder' && <HolderSheet code={code} pot={pot} people={people} me={me} flash={flash} onClose={() => setSheet(null)} />}
    </section>
  );
}

function Chips({ people, me, isOn, onTap, role, label, kind }) {
  return (
    <div className="chip-row chip-wrap" role={role === 'radio' ? 'radiogroup' : 'group'} aria-label={label}>
      {people.map((p) => (
        <button type="button" key={p.id} role={role} aria-checked={isOn(p.id)} data-name={p.name}
          className={`person-chip ${kind} ${isOn(p.id) ? 'active' : ''}`} onClick={() => onTap(p.id)}>
          <Avatar person={p} size={28} />
          <span>{p.name}{p.id === me && <span className="you"> (you)</span>}</span>
        </button>
      ))}
    </div>
  );
}

/** Start the pot, or add to it: the same amount from everyone picked. */
function MoneySheet({ code, pot, people, me, currency, flash, onClose }) {
  const starting = !pot;
  const [holder, setHolder] = useState(me || people[0]?.id);
  const [text, setText] = useState('');
  const [picked, setPicked] = useState(people.map((p) => p.id));
  const [error, setError] = useState('');
  const amount = parseAmount(text);
  const valid = amount > 0 && amount < MAX_AMOUNT;
  const ids = people.map((p) => p.id).filter((id) => picked.includes(id));

  // Not awaited: the screen updates right away, also offline
  function save(e) {
    e.preventDefault();
    if (!valid) return setError('Enter how much each person puts in');
    if (!ids.length) return setError('Pick at least one person');
    const failed = (er) => flash(`Failed: ${er.message}`);
    const made = addToPot(code, { from: ids, amount, holder: starting ? holder : null, me }, failed);
    flash(starting ? 'Common pot started' : `${formatMoney(amount * ids.length, currency)} added to the pot`, {
      undo: () => {
        made.forEach((id) => deleteEntry(code, id, me).catch(failed));
        if (starting) removePot(code).catch(failed);
        flash('Undone');
      },
    });
    return onClose();
  }

  const footer = (
    <>
      <span className="grow" />
      <button type="button" className="btn" onClick={onClose}>Cancel</button>
      <button type="submit" form="pot-form" className="btn primary">{starting ? 'Start pot' : 'Add money'}</button>
    </>
  );
  return (
    <Modal title={starting ? 'Start a common pot' : 'Add money to the pot'} onClose={onClose} footer={footer}>
      <form id="pot-form" onSubmit={save}>
        <p className="center muted small pot-each">Each person puts in</p>
        <div className="amount-hero">
          <div className="money-input">
            {currency && <span className="prefix">{currency.trim()}</span>}
            <input value={text} onChange={(e) => { setText(e.target.value); setError(''); }} inputMode="decimal" placeholder="0" aria-label="Amount each" autoFocus />
          </div>
        </div>
        <div className="field">
          <span>Who is putting money in?</span>
          <Chips people={people} me={me} role="checkbox" kind="giver-chip" label="Who is putting money in" isOn={(id) => picked.includes(id)}
            onTap={(id) => { setError(''); setPicked((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id])); }} />
        </div>
        {starting && (
          <div className="field">
            <span>Who keeps the money?</span>
            <Chips people={people} me={me} role="radio" kind="holder-chip" label="Who keeps the money" isOn={(id) => holder === id} onTap={setHolder} />
          </div>
        )}
        <Collapse>{valid && ids.length > 0 && <p className="pot-sum">{formatMoney(amount * ids.length, currency)} from {ids.length} {ids.length === 1 ? 'person' : 'people'}</p>}</Collapse>
        <Collapse>{error && <p className="error">{error}</p>}</Collapse>
        <p className="muted small">Someone putting in a different amount? Leave them out and add theirs separately.</p>
      </form>
    </Modal>
  );
}

function HolderSheet({ code, pot, people, me, flash, onClose }) {
  const [holder, setHolder] = useState(pot.holder);
  const failed = (er) => flash(`Failed: ${er.message}`);
  const footer = (
    <>
      {!pot.used && (
        <button type="button" className="btn danger" onClick={() => { removePot(code).catch(failed); flash('Pot removed'); onClose(); }}><Trash2 size={16} /> Remove pot</button>
      )}
      <span className="grow" />
      <button type="button" className="btn" onClick={onClose}>Cancel</button>
      <button type="button" className="btn primary" disabled={!holder || holder === pot.holder}
        onClick={() => { setPotHolder(code, holder).catch(failed); flash('Saved'); onClose(); }}>Save</button>
    </>
  );
  return (
    <Modal title="Who keeps the pot?" onClose={onClose} footer={footer}>
      <Chips people={people} me={me} role="radio" kind="holder-chip" label="Who keeps the money" isOn={(id) => holder === id} onTap={setHolder} />
      <p className="muted small top-gap">
        {pot.used
          ? 'This is only a note for the group and changes no balances. To remove the pot, delete the payments and expenses that use it first.'
          : 'Nothing uses the pot, so you can remove it.'}
      </p>
    </Modal>
  );
}
