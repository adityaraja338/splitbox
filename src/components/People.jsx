import { useEffect, useRef, useState } from 'react';
import { addPerson, renamePerson, removePerson, restorePerson, setBudget, updateTrip } from '../api.js';
import { MAX_AMOUNT, budgetStatus, isPersonUsed, formatMoney, parseAmount, toInput } from '../logic.js';
import { Eye, Pencil, Trash2, UserPlus, Copy, RotateCcw } from 'lucide-react';
import { Avatar, CURRENCIES, askConfirm } from './ui.jsx';
import { SumKeys } from './AmountInput.jsx';
import { Collapse } from './motion.jsx';
import Categories from './Categories.jsx';
import Repeating from './Repeating.jsx';
import SharedBalances from './SharedBalances.jsx';

export default function People({ trip, code, people, units, allPeople, entries, me, stats, flash, onPickMe, categories, onCategory, readOnly, viewLink, repeating, onOpen }) {
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [editingId, setEditingId] = useState(null);
  const [editName, setEditName] = useState('');
  const [editMode, setEditMode] = useState(false);
  const [tripName, setTripName] = useState(trip.name);
  const budgetField = useRef(null);
  const [budgetText, setBudgetText] = useState(toInput(trip.budget));
  useEffect(() => setBudgetText(toInput(trip.budget)), [trip.budget]); // changed here or on another phone
  const cur = trip.currency ?? '';

  async function add(e) {
    e.preventDefault();
    if (!name.trim()) return;
    setError('');
    try {
      await addPerson(code, name);
      setName('');
    } catch (er) {
      setError(er.message);
    }
  }

  async function saveRename(id) {
    if (editName.trim()) {
      try {
        await renamePerson(code, id, editName);
      } catch (er) {
        flash(er.message);
      }
    }
    setEditingId(null);
  }

  async function remove(p) {
    if (isPersonUsed(p.id, entries)) {
      flash(`${p.name} is part of some expenses. Delete or edit those first.`);
      return;
    }
    const ok = await askConfirm({
      title: `Remove ${p.name}?`,
      body: `${p.name} will be hidden from this trip. You can bring them back any time from the Removed list.`,
      confirmLabel: 'Remove',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await removePerson(code, p.id);
    } catch (er) {
      flash(er.message);
    }
  }

  async function restore(p) {
    try {
      await restorePerson(code, p.id);
      flash(`${p.name} is back in the trip`);
    } catch (er) {
      flash(er.message);
    }
  }

  const removed = allPeople.filter((p) => p.removed);
  const totalCost = Object.values(stats.spent).reduce((a, b) => a + b, 0);
  const budget = budgetStatus(totalCost, trip.budget);
  const newBudget = budgetText.trim() ? parseAmount(budgetText) : 0; // empty = no budget
  const budgetOk = newBudget >= 0 && newBudget < MAX_AMOUNT;
  const maxCost = Math.max(1, ...people.map((p) => stats.spent[p.id] || 0));

  async function copyCode() {
    try {
      await navigator.clipboard.writeText(`${location.origin}/t/${code}`);
      flash('Trip link copied');
    } catch {
      prompt('Copy this link', `${location.origin}/t/${code}`);
    }
  }

  // Not awaited: offline, the promise only settles once the phone is back online
  function saveTrip(fields) {
    updateTrip(code, fields).catch((er) => flash(`Failed to save: ${er.message}`));
    flash('Saved');
  }

  function saveBudget(e) {
    e.preventDefault();
    const old = trip.budget || 0;
    if (!budgetOk || newBudget === old) return;
    const save = (v) => setBudget(code, v).catch((er) => flash(`Failed to save: ${er.message}`));
    save(newBudget);
    if (newBudget) flash('Budget saved');
    else flash('Budget removed', { undo: () => save(old) });
  }

  return (
    <div className="people-grid">
      <section className="card">
        <div className="summary-head">
          <h2>Cost per person</h2>
          {!readOnly && <button className="link-btn" onClick={() => { setEditMode(!editMode); setEditingId(null); }}>
            {editMode ? 'Done' : 'Edit'}
          </button>}
        </div>
        <ul className="list cost-list">
          {people.map((p) => {
            const cost = stats.spent[p.id] || 0;
            return (
              <li key={p.id} className="cost-row">
                <Avatar person={p} size={36} />
                {editingId === p.id ? (
                  <form className="row grow" onSubmit={(e) => { e.preventDefault(); saveRename(p.id); }}>
                    <input value={editName} onChange={(e) => setEditName(e.target.value)} autoFocus maxLength={40} aria-label="New name" />
                    <button className="btn small-btn">Save</button>
                  </form>
                ) : (
                  <>
                    <span className="cost-main">
                      <span className="strong ellipsis block">
                        {p.name}{p.id === me && <span className="muted small"> (you)</span>}
                      </span>
                      {!editMode && (
                        <span className="cost-bar" aria-hidden="true">
                          <span style={{ width: `${Math.round((cost / maxCost) * 100)}%` }} />
                        </span>
                      )}
                    </span>
                    {editMode ? (
                      <span className="row-actions">
                        <button className="icon-btn" aria-label={`Rename ${p.name}`} title="Rename" onClick={() => { setEditingId(p.id); setEditName(p.name); }}><Pencil size={17} /></button>
                        <button className="icon-btn" aria-label={`Remove ${p.name}`} title="Remove" onClick={() => remove(p)}><Trash2 size={17} /></button>
                      </span>
                    ) : (
                      <span className="cost-amt">{formatMoney(cost, cur)}</span>
                    )}
                  </>
                )}
              </li>
            );
          })}
        </ul>
        <Collapse>
          {!editMode && people.length > 0 && (
            <div className="cost-total">
              <span>Total</span>
              <span>{formatMoney(totalCost, cur)}</span>
            </div>
          )}
        </Collapse>
        <Collapse>
          {!editMode && budget && (
            <div className="budget-line">
              <span className="muted">Budget {formatMoney(budget.budget, cur)}</span>
              <span className={`strong ${budget.over ? 'neg' : 'pos'}`}>{formatMoney(budget.left, cur)} {budget.over ? 'over' : 'left'}</span>
            </div>
          )}
        </Collapse>
        {!readOnly && <form className="add-person-row" onSubmit={add}>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Add a person" maxLength={40} />
          <button className="btn soft" disabled={!name.trim()}><UserPlus size={16} /> Add</button>
        </form>}
        <Collapse>{error && <p className="error">{error}</p>}</Collapse>
        <Collapse>
          {removed.length > 0 && !readOnly && (
            <div className="removed-people top-gap">
              <h4 className="muted small">Removed</h4>
              <ul className="list">
                {removed.map((p) => (
                  <li key={p.id} className="list-item">
                    <Avatar person={p} size={28} />
                    <span className="grow muted ellipsis">{p.name}</span>
                    <button className="btn small-btn" onClick={() => restore(p)}><RotateCcw size={14} /> Restore</button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Collapse>
        <button className="link-btn top-gap" onClick={onPickMe}>{me ? 'Change who you are' : 'Choose who you are'}</button>
      </section>

      <div className="people-side">
        <Collapse>
          {categories.length > 0 && <Categories categories={categories} total={totalCost} currency={cur} onOpen={onCategory} />}
        </Collapse>
        <Collapse>{repeating.length > 0 && <Repeating list={repeating} currency={cur} onOpen={onOpen} />}</Collapse>
        <SharedBalances code={code} people={people} units={units} me={me} stats={stats} currency={cur} flash={flash} readOnly={readOnly} />
        {!readOnly && <section className="card">
          <h2>Trip settings</h2>
          <form className="row" onSubmit={(e) => { e.preventDefault(); if (tripName.trim()) saveTrip({ name: tripName.trim() }); }}>
            <input value={tripName} onChange={(e) => setTripName(e.target.value)} maxLength={80} aria-label="Trip name" />
            <button className="btn" disabled={!tripName.trim() || tripName.trim() === trip.name}>Rename</button>
          </form>
          <form className="field top-gap budget-form" onSubmit={saveBudget}>
            <span id="budget-label">Budget for the whole trip (optional)</span>
            <div className="row">
              <div className="money-input">
                {cur && <span className="prefix">{cur.trim()}</span>}
                <input value={budgetText} onChange={(e) => setBudgetText(e.target.value)} inputMode="decimal" ref={budgetField} placeholder="No budget" maxLength={30} aria-labelledby="budget-label" />
              </div>
              <button className="btn" disabled={!budgetOk || newBudget === (trip.budget || 0)}>
                {trip.budget && budgetOk && !newBudget ? 'Remove' : 'Save'}
              </button>
            </div>
            <SumKeys field={budgetField} text={budgetText} currency={cur} />
            <Collapse>{!budgetOk && <p className="error">Enter an amount, like 50000</p>}</Collapse>
          </form>
          <label className="field top-gap">
            <span>Currency</span>
            <select value={cur} onChange={(e) => saveTrip({ currency: e.target.value })}>
              {!CURRENCIES.some(([sym]) => sym === cur) && <option value={cur}>{cur.trim()}</option>}
              {CURRENCIES.map(([sym, label]) => <option key={label} value={sym}>{label}</option>)}
            </select>
          </label>
          <div className="code-box">
            <div>
              <div className="eyebrow">Trip code</div>
              <span className="mono">{code}</span>
            </div>
            <button type="button" className="btn small-btn soft" onClick={copyCode}><Copy size={14} /> Copy link</button>
          </div>
          <p className="muted small">Anyone with this link can view and edit the trip, so only share it with your group.</p>
          <div className="code-box view-box">
            <div className="grow">
              <div className="eyebrow"><Eye size={13} aria-hidden="true" /> View-only link</div>
              <span className="muted small">People can see everything but change nothing.</span>
            </div>
            <button type="button" className="btn small-btn soft" onClick={viewLink.on ? viewLink.copy : viewLink.create}>
              {viewLink.on ? <><Copy size={14} /> Copy link</> : 'Create link'}
            </button>
          </div>
          <Collapse>
            {viewLink.on && <button type="button" className="link-btn small view-off" onClick={viewLink.remove}>Turn off view-only link</button>}
          </Collapse>
        </section>}
      </div>
    </div>
  );
}
