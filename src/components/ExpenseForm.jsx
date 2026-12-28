import { useEffect, useMemo, useState } from 'react';
import { addEntry, newEntryId, setRepeat, updateEntry } from '../api.js';
import { EVERY, everyLabel, latestOf, newRepeat, nextDate, repeatOf, rootOf } from '../repeat.js';
import { deleteWithUndo } from '../settle.jsx';
import { parseAmount, toInput, formatMoney, expenseShares, expensePayers, payerFields, validateExpense } from '../logic.js';
import { planSplit, seedManual, splitProblem, paidProblem } from '../split.js';
import { itemsTotal, newItem, planBill, seedItems } from '../bill.js';
import { CATEGORIES, categoryFor, categoryLabel } from '../category.js';
import { ChevronDown, Trash2 } from 'lucide-react';
import { Modal, CategoryTile, askConfirm } from './ui.jsx';
import { AmountHero } from './AmountInput.jsx';
import { shortDay } from './Repeating.jsx';
import SplitEditor from './SplitEditor.jsx';
import PayerPicker from './PayerPicker.jsx';
import { Collapse } from './motion.jsx';
import History from './History.jsx';
import { POT, POT_ID } from '../pot.js';
import { sameContent } from '../history.js';
import { balanceUnits } from '../shared.js';

const today = () => new Date().toLocaleDateString('en-CA'); // yyyy-mm-dd in local time

export default function ExpenseForm({ code, people, allPeople, me, currency, entry, onClose, flash, pot, repeats, entries }) {
  const isEdit = Boolean(entry);
  const payable = useMemo(() => (pot ? [POT, ...people] : people), [pot, people]); // who can pay; the pot never shares a cost
  const initParts = entry?.split?.parts || {};
  const [title, setTitle] = useState(entry?.title || '');
  const [amountStr, setAmountStr] = useState(entry && entry.amount !== itemsTotal(entry.split) ? toInput(entry.amount) : '');
  // Who paid: one person, or several with an amount each (typed amounts stay, the others fill the rest)
  const [several, setSeveral] = useState(() => Boolean(entry) && Object.keys(expensePayers(entry)).length > 1);
  const [payers, setPayers] = useState(() => (entry ? Object.keys(expensePayers(entry)) : [me || people[0]?.id].filter(Boolean)));
  const [paidTyped, setPaidTyped] = useState(() =>
    (several ? seedManual({ mode: 'exact', parts: expensePayers(entry) }, entry.amount).exact : {}));
  const [date, setDate] = useState(entry?.date || today());
  const [mode, setMode] = useState(entry?.split?.items ? 'items' : entry?.split?.mode || 'equal');
  // By item (bill.js): a blank amount then means "just the items"
  const [items, setItems] = useState(() => (entry?.split?.items ? seedItems(entry.split) : [newItem()]));
  const [typingAmount, setTypingAmount] = useState(false);
  // A saved part of 0 still means "included" (someone fixed the others to the whole total)
  const [included, setIncluded] = useState(() =>
    Object.fromEntries(people.map((p) => [p.id, entry ? p.id in initParts : true])),
  );
  // Typed values, kept separately per mode; people not in here adjust automatically (split.js)
  const [seed] = useState(() => seedManual(entry?.split, entry?.amount || 0));
  const [manual, setManual] = useState({ exact: seed.exact, shares: seed.shares });
  // Picked by hand; null = go by the title
  const [category, setCategory] = useState(entry?.category || null);
  const [picking, setPicking] = useState(false);
  // Repeating (repeat.js) belongs to the trip, not to this expense: undefined = left as it is, null = never
  const repeat = entry ? repeatOf(repeats, entry.id) : null;
  const [every, setEvery] = useState(undefined);
  const [pickingRepeat, setPickingRepeat] = useState(false);
  const schedule = every === undefined ? repeat : every && newRepeat(every, date || today(), today());
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const parsed = parseAmount(amountStr);
  const typedAmount = Number.isNaN(parsed) ? 0 : parsed;
  const bill = useMemo(
    () => (mode === 'items' ? planBill({ amount: typedAmount, ids: people.filter((p) => included[p.id]).map((p) => p.id), items }) : null),
    [mode, typedAmount, people, included, items],
  );
  const followsItems = Boolean(bill) && !amountStr.trim();
  const amount = followsItems ? bill.sum : typedAmount;
  const switchMode = (next) => {
    if (followsItems && next !== 'items' && bill.sum) setAmountStr(toInput(bill.sum)); // keep the total
    setMode(next);
  };

  const paidPlan = useMemo(
    () => planSplit({ mode: 'exact', amount, ids: payable.filter((p) => payers.includes(p.id)).map((p) => p.id), manual: paidTyped }),
    [payable, payers, amount, paidTyped],
  );

  const { plan, draft } = useMemo(() => {
    const ids = people.filter((p) => included[p.id]).map((p) => p.id);
    const p = mode === 'equal' || bill ? null : planSplit({ mode, amount, ids, manual: manual[mode], precise: seed.precise });
    const split = bill ? { mode: 'exact', parts: bill.parts, items: bill.items } : p
      ? { mode, parts: p.parts, manual: p.manual }
      : { mode, parts: Object.fromEntries(ids.map((id) => [id, 1])) };
    // null (not left out) when editing, so a category picked earlier is really cleared
    const cat = category || entry?.category ? { category } : {};
    // Same for payers: null clears them when it's back to one person
    const paid = several ? payerFields(paidPlan.parts) : { paidBy: payers[0] || '', payers: null };
    if (!paid.payers && !entry?.payers) delete paid.payers;
    return { plan: p, draft: { type: 'expense', title: title.trim(), amount, ...paid, date, split, ...cat } };
  }, [category, entry, people, included, bill, mode, manual, seed, title, amount, several, payers, paidPlan, date]);

  // Clear the message when the person changes something, not when fresh trip data re-creates the draft
  useEffect(() => setError(''), [title, amountStr, several, payers, paidTyped, date, mode, included, manual, items]);

  // What the pot holds without this expense, and what this one takes from it
  const potHas = pot ? pot.left + (entry ? expensePayers(entry)[POT_ID] || 0 : 0) : 0;
  const potPays = draft.payers ? draft.payers[POT_ID] || 0 : draft.paidBy === POT_ID ? amount : 0;

  const current = categoryFor(title, category).id;
  const money = useMemo(() => (draft.amount > 0 ? expenseShares(draft) : {}), [draft]);

  const type = (id, text) => setManual((m) => ({ ...m, [mode]: { ...m[mode], [id]: text } }));
  const without = (map, id) => Object.fromEntries(Object.entries(map).filter(([k]) => k !== id));
  const release = (id) => setManual((m) => ({ ...m, [mode]: without(m[mode], id) }));
  const togglePayer = (id) => {
    if (!several) return setPayers([id]);
    if (payers.includes(id)) setPaidTyped((m) => without(m, id));
    return setPayers(payers.includes(id) ? payers.filter((x) => x !== id) : [...payers, id]);
  };
  const switchSeveral = (on) => {
    setSeveral(on);
    setPaidTyped({});
    if (!on) setPayers(draft.paidBy ? [draft.paidBy] : payers.slice(0, 1)); // whoever paid the most
  };
  const include = (id, on) => {
    setIncluded((inc) => ({ ...inc, [id]: on }));
    // Leaving the expense forgets what was typed for them; they come back as automatic
    if (!on) setManual((m) => ({ exact: without(m.exact, id), shares: without(m.shares, id) }));
  };
  const includeAll = (on) => {
    setIncluded(Object.fromEntries(people.map((p) => [p.id, on])));
    if (!on) setManual({ exact: {}, shares: {} });
  };

  const includeOnly = (ids) => {
    const keep = (map) => Object.fromEntries(Object.entries(map).filter(([k]) => ids.includes(k)));
    setIncluded(Object.fromEntries(people.map((p) => [p.id, ids.includes(p.id)])));
    setManual((m) => ({ exact: keep(m.exact), shares: keep(m.shares) }));
  };

  async function save(e) {
    e.preventDefault();
    // The split gets its own message; check the rest as if it were equal
    const equalParts = Object.fromEntries(Object.keys(draft.split.parts).map((id) => [id, 1]));
    const nameOf = (id) => payable.find((p) => p.id === id)?.name || 'someone';
    const err = (bill && title.trim() && bill.problem) || validateExpense({ ...draft, split: { mode: 'equal', parts: equalParts } })
      || (several && paidProblem(paidPlan, currency, nameOf))
      || (plan && splitProblem(plan, mode, currency, nameOf));
    if (err) return setError(err);
    const id = entry?.id || newEntryId(code);
    if (every !== undefined && (schedule || repeat)) {
      setRepeat(code, rootOf(id), schedule).catch((er) => flash(`Failed to save: ${er.message}`));
    }
    if (isEdit && sameContent('expense', entry, draft)) { // nothing else to save or record
      if (every !== undefined && (schedule || repeat)) flash(schedule ? 'It repeats now' : 'It no longer repeats');
      return onClose();
    }
    setBusy(true);
    try {
      if (isEdit) {
        // Like adding: don't wait for the server (offline edits sync later)
        updateEntry(code, entry, draft, me).catch((er) => flash(`Failed to save: ${er.message}`));
      } else {
        // Don't block the UI on the server round-trip; Firestore applies it locally right away.
        addEntry(code, { ...draft, createdBy: me || null }, id).catch((er) => flash(`Failed to save: ${er.message}`));
      }
      flash(isEdit ? 'Expense updated' : 'Expense added');
      onClose();
    } catch (er) {
      setError(er.message);
      setBusy(false);
    }
  }

  async function remove() {
    const ok = await askConfirm({
      title: 'Delete this expense?',
      body: `"${entry.title}" will move to Recently deleted, where anyone in the trip can restore it.${
        repeat && latestOf(rootOf(entry.id), entries.filter((x) => x.id !== entry.id)) ? ' The next ones will still be added. To stop that, set Repeat to Never instead.' : ''}`,
      confirmLabel: 'Delete',
      tone: 'danger',
    });
    if (!ok) return;
    deleteWithUndo({ code, entry, me, flash });
    onClose();
  }

  const footer = (
    <>
      {isEdit && <button type="button" className="btn danger" onClick={remove}><Trash2 size={16} /> Delete</button>}
      <span className="grow" />
      <button type="button" className="btn" onClick={onClose}>Cancel</button>
      <button type="submit" form="expense-form" className="btn primary" disabled={busy}>{isEdit ? 'Save' : 'Add'}</button>
    </>
  );

  return (
    <Modal title={isEdit ? 'Edit expense' : 'Add expense'} onClose={onClose} footer={footer}>
      <form id="expense-form" onSubmit={save}>
        <AmountHero
          value={followsItems && !typingAmount && bill.sum ? toInput(bill.sum) : amountStr}
          onChange={setAmountStr}
          onFocus={() => setTypingAmount(true)}
          onBlur={() => setTypingAmount(false)}
          currency={currency}
          autoFocus={!isEdit}
        />
        <div className="field">
          <div className="field-head">
            <label htmlFor="exp-title">What was it for?</label>
            <button
              type="button"
              className={`cat-btn ${picking ? 'open' : ''}`}
              aria-expanded={picking}
              aria-label={`Category: ${categoryLabel(current)}. Change`}
              onClick={() => setPicking(!picking)}
            >
              {title.trim() || category ? categoryLabel(current) : 'Category'} <ChevronDown size={15} aria-hidden="true" />
            </button>
          </div>
          <div>
            <div className="input-with-tile">
              <CategoryTile title={title} category={category} size={34} />
              <input id="exp-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Dinner, taxi, hotel…" maxLength={100} />
            </div>
            <Collapse>
              {picking && (
                <div className="chip-row chip-wrap cat-chips" role="radiogroup" aria-label="Category">
                  {CATEGORIES.map((c) => (
                    <button
                      type="button"
                      key={c.id}
                      role="radio"
                      aria-checked={current === c.id}
                      className={`person-chip cat-chip ${current === c.id ? 'active' : ''}`}
                      onClick={() => {
                        // Same as the title suggests: keep following the title
                        setCategory(c.id === categoryFor(title).id ? null : c.id);
                        setPicking(false);
                      }}
                    >
                      <CategoryTile category={c.id} size={26} /> {c.label}
                    </button>
                  ))}
                </div>
              )}
            </Collapse>
          </div>
        </div>
        <PayerPicker
          people={payable}
          me={me}
          several={several}
          onSeveral={switchSeveral}
          payers={payers}
          onToggle={togglePayer}
          plan={paidPlan}
          amount={amount}
          currency={currency}
          onType={(id, text) => setPaidTyped((m) => ({ ...m, [id]: text }))}
          onRelease={(id) => setPaidTyped((m) => without(m, id))}
          note={payers.includes(POT_ID) && (potPays > potHas
            ? <p className="neg small pot-note">The pot only has {formatMoney(Math.max(0, potHas), currency)}.{!several && ' Tap "Several people" to add who covered the rest.'}</p>
            : <p className="muted small pot-note">{formatMoney(potHas - potPays, currency)} left in the pot{potPays > 0 && ' after this'}</p>)}
        />
        <label className="field">
          <span>Date</span>
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
        <div className="field repeat-field">
          <div className="field-head">
            <span>Repeat</span>
            <button type="button" className={`cat-btn repeat-btn ${pickingRepeat ? 'open' : ''}`} aria-expanded={pickingRepeat} onClick={() => setPickingRepeat(!pickingRepeat)}>
              {schedule ? everyLabel(schedule.every) : 'Never'} <ChevronDown size={15} aria-hidden="true" />
            </button>
          </div>
          <div>
            <Collapse>
              {pickingRepeat && (
                <div className="chip-row chip-wrap repeat-chips" role="radiogroup" aria-label="Repeat">
                  {[[null, 'Never'], ...EVERY].map(([v, label]) => (
                    <button type="button" key={label} role="radio" aria-checked={(schedule?.every ?? null) === v} className={`person-chip ${(schedule?.every ?? null) === v ? 'active' : ''}`}
                      onClick={() => { setEvery(v); setPickingRepeat(false); }}>{label}</button>
                  ))}
                </div>
              )}
            </Collapse>
            <Collapse>
              {schedule && <p className="muted small repeat-note">Added for you, copying the latest one. Next: {shortDay(nextDate(schedule, today()))}.</p>}
            </Collapse>
          </div>
        </div>

        <SplitEditor
          people={people}
          mode={mode}
          onMode={switchMode}
          bill={bill}
          items={items}
          onItems={setItems}
          included={included}
          onInclude={include}
          onIncludeAll={includeAll}
          onIncludeOnly={includeOnly}
          shared={balanceUnits(people).units.filter((u) => u.members)}
          plan={plan}
          money={money}
          amount={amount}
          currency={currency}
          onType={type}
          onRelease={release}
          onReset={() => setManual((m) => ({ ...m, [mode]: {} }))}
        />
        <Collapse>{error && <p className="error">{error}</p>}</Collapse>
        {isEdit && (
          <History code={code} entry={entry} people={people} allPeople={allPeople} me={me} currency={currency} onClose={onClose} flash={flash} />
        )}
      </form>
    </Modal>
  );
}
