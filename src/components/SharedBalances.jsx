import { useState } from 'react';
import { Pencil, Split, Users } from 'lucide-react';
import { setGroup } from '../api.js';
import { formatMoney } from '../logic.js';
import { joinNames } from '../shared.js';
import { Avatar, Modal } from './ui.jsx';
import { Collapse } from './motion.jsx';

/** People tab: couples and families that owe and get paid back as one. */
export default function SharedBalances({ code, people, units, me, stats, currency, flash, readOnly }) {
  const [editing, setEditing] = useState(null); // {} = new, or the unit being changed
  const shared = units.filter((u) => u.members);
  const free = people.filter((p) => !shared.some((u) => u.members.includes(p)));
  if ((readOnly && !shared.length) || people.length < 2) return null;

  return (
    <section className="card shared-card">
      <h2>Shared balances</h2>
      <Collapse>
        {shared.length > 0 && (
          <ul className="list">
            {shared.map((u) => (
              <li key={u.id} className="list-item">
                <Avatar person={u} size={38} />
                <span className="grow">
                  <span className="strong block">{u.name}</span>
                  <span className="muted small block">Cost together {formatMoney(u.members.reduce((a, m) => a + (stats.spent[m.id] || 0), 0), currency)}</span>
                </span>
                {!readOnly && <button className="icon-btn" aria-label={`Change ${u.name}`} title="Change" onClick={() => setEditing(u)}><Pencil size={17} /></button>}
              </li>
            ))}
          </ul>
        )}
      </Collapse>
      {!readOnly && (
        <>
          <p className="muted small">For couples and families: they owe, and get paid back, as one.</p>
          {free.length > 1 && <button className="btn soft block shared-add" onClick={() => setEditing({})}><Users size={16} /> Share a balance</button>}
        </>
      )}
      {editing && (
        <GroupSheet
          code={code}
          unit={editing.members ? editing : null}
          choices={people.filter((p) => free.includes(p) || editing.members?.includes(p))}
          me={me}
          flash={flash}
          onClose={() => setEditing(null)}
        />
      )}
    </section>
  );
}

function GroupSheet({ code, unit, choices, me, flash, onClose }) {
  const before = (unit?.members || []).map((m) => m.id);
  const [picked, setPicked] = useState(before);
  const names = (ids) => joinNames(choices.filter((p) => ids.includes(p.id)).map((p) => p.name));
  const failed = (e) => flash(`Failed: ${e.message}`);
  const toggle = (id) => setPicked((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id]));

  // Not awaited: the screen updates right away, also offline
  function save(ids) {
    setGroup(code, ids, before).catch(failed);
    flash(ids.length ? `${names(ids)} now share a balance` : `${names(before)} have separate balances again`, {
      undo: () => {
        setGroup(code, before, ids).catch(failed);
        flash('Undone');
      },
    });
    onClose();
  }

  const same = picked.length === before.length && picked.every((id) => before.includes(id));
  const footer = (
    <>
      {unit && <button type="button" className="btn danger" onClick={() => save([])}><Split size={16} /> Separate</button>}
      <span className="grow" />
      <button type="button" className="btn" onClick={onClose}>Cancel</button>
      <button type="button" className="btn primary" disabled={picked.length < 2 || same} onClick={() => save(picked)}>Save</button>
    </>
  );
  return (
    <Modal title={unit ? 'Change shared balance' : 'Share a balance'} onClose={onClose} footer={footer}>
      <p className="muted small group-intro">Who owes and gets paid back together?</p>
      <div className="chip-row chip-wrap" role="group" aria-label="People sharing a balance">
        {choices.map((p) => {
          const on = picked.includes(p.id);
          return (
            <button type="button" key={p.id} aria-pressed={on} data-name={p.name} className={`person-chip group-chip ${on ? 'active' : ''}`} onClick={() => toggle(p.id)}>
              <Avatar person={p} size={28} />
              <span>{p.name}{p.id === me && <span className="you"> (you)</span>}</span>
            </button>
          );
        })}
      </div>
      <ul className="group-facts muted small">
        <li>Everyone still counts as one person when you split an expense.</li>
        <li>What they owe each other is hidden. It comes back if you separate them.</li>
      </ul>
    </Modal>
  );
}
