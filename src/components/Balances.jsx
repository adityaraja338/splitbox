import { useMemo, useState } from 'react';
import { updateTrip } from '../api.js';
import { ArrowRight, ChevronRight, Lightbulb, Pencil, Plus, Info, PartyPopper, Share2 } from 'lucide-react';
import { formatMoney, suggestSettlements, isSettled } from '../logic.js';
import { markPaid } from '../settle.jsx';
import { Avatar } from './ui.jsx';
import { Collapse } from './motion.jsx';
import MySummary from './MySummary.jsx';
import PotCard from './PotCard.jsx';
import { POT_ID } from '../pot.js';

const PREVIEW = 5; // rows shown in "Everyone" before "Show all"

/**
 * `people` here are units (shared.js): single people, or a couple/family with one balance. `me` is
 * your unit, `person` is you, `self` is what to call you ("You", "You & Ravi").
 */
export default function Balances({ people, byId, stats, settlements, simplify, me, person, self, currency, code, flash, onShare, onRecord, onPickMe, readOnly, pot, everyone, personById }) {
  const [busyKey, setBusyKey] = useState(null);
  const [showAll, setShowAll] = useState(false);
  const [open, setOpen] = useState(null); // expanded person id in "Per person"
  const [why, setWhy] = useState(false); // simplify explanation shown
  const { balances, paid, spent } = stats;
  const name = (id) => byId[id]?.name || 'Someone';
  const who = (id, cap) => (id === POT_ID ? (cap ? 'The pot' : 'the pot') : id === me ? (cap ? self : self.replace('You', 'you')) : name(id));

  // How many payments simplifying would need, to nudge big groups toward it
  const simplifiedCount = useMemo(() => suggestSettlements(balances).length, [balances]);

  // Per-person list: you first, then biggest balances (owed or owing) first
  const ordered = useMemo(
    () => [...people].sort((a, b) => (b.id === me) - (a.id === me) || Math.abs(balances[b.id] || 0) - Math.abs(balances[a.id] || 0)),
    [people, balances, me],
  );

  async function settle(s) {
    setBusyKey(`${s.from}-${s.to}`);
    await markPaid({ code, s, me, person, byId, currency, flash });
    setBusyKey(null);
  }

  async function toggleSimplify() {
    try {
      await updateTrip(code, { simplify: !simplify });
    } catch (e) {
      flash(`Failed: ${e.message}`);
    }
  }

  if (!people.length) return <div className="empty"><p>Add people to see balances.</p></div>;

  const debtRow = (s) => (
      <li key={`${s.from}-${s.to}`} className="list-item settle">
        <span className="pair" aria-hidden="true">
          <Avatar person={byId[s.from]} size={32} />
          <span className="pair-arrow"><ArrowRight size={14} /></span>
          <Avatar person={byId[s.to]} size={32} />
        </span>
        <div className="grow">
          <div className="who-line">
            <strong>{who(s.from, true)}</strong> {s.from === me || byId[s.from]?.members ? 'owe' : 'owes'} <strong>{who(s.to)}</strong>
          </div>
          <span className={`amount ${s.to === me ? 'pos' : s.from === me ? 'neg' : ''}`}>{formatMoney(s.amount, currency)}</span>
        </div>
        {!readOnly && <div className="row-actions">
          <button className="btn small-btn" disabled={busyKey === `${s.from}-${s.to}`} onClick={() => settle(s)}>
            Mark paid
          </button>
          <button className="icon-btn" title="Record a different amount" aria-label="Record a different amount" onClick={() => onRecord(s)}>
            <Pencil size={16} />
          </button>
        </div>}
      </li>
  );
  const hasDust = people.some((p) => {
    const b = balances[p.id] || 0;
    return b !== 0 && isSettled(b);
  });

  return (
    <div className="balances-grid">
      <div className="col">
        <MySummary
          me={me}
          person={person}
          self={self}
          byId={byId}
          settlements={settlements}
          currency={currency}
          code={code}
          flash={flash}
          onPickMe={onPickMe}
          onEdit={onRecord}
          readOnly={readOnly}
          potHolder={personById[pot?.holder]}
        />
        <PotCard code={code} pot={pot} people={everyone} byId={personById} me={person} currency={currency} flash={flash} readOnly={readOnly} />

        <section className="card">
          <div className="summary-head">
            <div>
              <h2>Everyone · who owes whom</h2>
              {settlements.length > 0 && <span className="muted small nowrap">{settlements.length} {settlements.length === 1 ? 'payment' : 'payments'}</span>}
            </div>
            {onShare && (
              <button className="btn soft small-btn share-summary" onClick={onShare} aria-label="Share trip" title="Message, PDF or Excel">
                <Share2 size={15} /> Share
              </button>
            )}
          </div>
          {!readOnly && !simplify && settlements.length - simplifiedCount >= 3 && (
            <button className="hint" onClick={toggleSimplify}>
              <Lightbulb size={17} />
              <span>Turn on <strong>Simplify debts</strong> to settle with {simplifiedCount} payments instead of {settlements.length}.</span>
            </button>
          )}
          {settlements.length === 0 ? (
            <div className="all-good top-gap">
              <span className="badge-icon"><PartyPopper size={22} /></span>
              <div className="strong">Everyone is settled up</div>
            </div>
          ) : (
            <>
              <ul className="list top-gap">
                {settlements.slice(0, PREVIEW).map(debtRow)}
              </ul>
              <Collapse>
                {showAll && settlements.length > PREVIEW && <ul className="list list-more">{settlements.slice(PREVIEW).map(debtRow)}</ul>}
              </Collapse>
              {settlements.length > PREVIEW && (
                <button className="btn block top-gap" onClick={() => setShowAll(!showAll)}>
                  {showAll ? 'Show less' : `Show all ${settlements.length}`}
                </button>
              )}
            </>
          )}
          {hasDust && (
            <p className="dust-note"><Info size={14} /> Differences under {currency.trim() || ''}1 from rounding count as settled.</p>
          )}
          {!readOnly && <div className="card-foot">
            <button className="link-btn" onClick={() => onRecord(null)}><Plus size={15} /> Record a payment</button>
            <span className="simplify-ctl">
              <button type="button" className="why-btn" onClick={() => setWhy(!why)} aria-expanded={why} aria-label="What does Simplify debts do?">
                <Info size={14} />
              </button>
              <label className="switch mini">
                <span>Simplify</span>
                <input type="checkbox" checked={simplify} onChange={toggleSimplify} aria-label="Simplify debts" />
              </label>
            </span>
          </div>}
          <Collapse>
            {why && (
              <p className="why-text muted small">
                {simplify
                  ? 'Simplify (on): the fewest payments to settle everyone. You might pay someone other than the person who paid for you; everyone still ends up even.'
                  : 'Simplify (off): each person pays back exactly whoever paid for them. More payments, but easier to follow.'}
              </p>
            )}
          </Collapse>
        </section>
      </div>

      <section className="card col">
        <h2>Per person</h2>
        <p className="muted small" style={{ marginTop: -4 }}>Tap a person to see whom they owe and who owes them.</p>
        <ul className="list">
          {ordered.map((p) => {
            const b = balances[p.id] || 0;
            const owes = settlements.filter((s) => s.from === p.id);
            const gets = settlements.filter((s) => s.to === p.id);
            const isOpen = open === p.id;
            return (
              <li key={p.id} className={`person-row ${isOpen ? 'open' : ''}`}>
                <button
                  className="person-head"
                  onClick={() => setOpen(isOpen ? null : p.id)}
                  aria-expanded={isOpen}
                >
                  <Avatar person={p} size={34} />
                  <span className="grow">
                    <span className="strong ellipsis block">
                      {p.name}{p.id === me && <span className="muted small"> (you)</span>}
                    </span>
                    <span className="muted small block">
                      {owes.length + gets.length === 0
                        ? 'settled up'
                        : [owes.length && `owes ${owes.length}`, gets.length && `gets from ${gets.length}`].filter(Boolean).join(' · ')}
                    </span>
                  </span>
                  <span className="right">
                    {isSettled(b) ? (
                      <span className="bal-pill muted">settled</span>
                    ) : (
                      <>
                        <span className={`amount block ${b > 0 ? 'pos' : 'neg'}`}>
                          {b > 0 ? '+' : '−'}{formatMoney(Math.abs(b), currency)}
                        </span>
                        <span className="muted small block">{b > 0 ? 'gets back' : 'owes'}</span>
                      </>
                    )}
                  </span>
                  <span className="chevron" aria-hidden="true"><ChevronRight size={18} /></span>
                </button>
                <Collapse>
                  {isOpen && (
                    <div className="person-detail">
                      <div className="detail-stats">
                        <div><span className="muted small block">Paid for group</span><strong>{formatMoney(paid[p.id] || 0, currency)}</strong></div>
                        <div><span className="muted small block">Their share</span><strong>{formatMoney(spent[p.id] || 0, currency)}</strong></div>
                      </div>
                      {owes.length > 0 && (
                        <>
                          <div className="group-label neg">Owes · {formatMoney(owes.reduce((a, s) => a + s.amount, 0), currency)}</div>
                          <ul className="mini-table">
                            {owes.map((s) => (
                              <li key={s.to}><span className="ellipsis">{who(s.to, true)}</span><span className="neg">{formatMoney(s.amount, currency)}</span></li>
                            ))}
                          </ul>
                        </>
                      )}
                      {gets.length > 0 && (
                        <>
                          <div className="group-label pos">Gets back · {formatMoney(gets.reduce((a, s) => a + s.amount, 0), currency)}</div>
                          <ul className="mini-table">
                            {gets.map((s) => (
                              <li key={s.from}><span className="ellipsis">{who(s.from, true)}</span><span className="pos">{formatMoney(s.amount, currency)}</span></li>
                            ))}
                          </ul>
                        </>
                      )}
                      {!owes.length && !gets.length && <p className="muted small">Nothing to settle 🎉</p>}
                    </div>
                  )}
                </Collapse>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
