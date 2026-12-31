import { addPerson } from '../api.js';
import { Eye } from 'lucide-react';
import { Modal, Avatar } from './ui.jsx';
import AddName from './AddName.jsx';

export default function WhoAreYou({ people, count, code, current, onPick, onClose, flash, readOnly }) {
  const addMe = (name) => addPerson(code, name).then((id) => {
    flash(`Welcome, ${name}!`);
    onPick(id);
  });

  return (
    <Modal title="Who are you?" onClose={onClose}>
      <p className="muted small">Pick your name so we can show what you owe. This is only remembered on this device.</p>
      <div className="pick-grid">
        {people.map((p) => (
          <button key={p.id} className={`pick ${current === p.id ? 'selected' : ''}`} onClick={() => onPick(p.id)}>
            <Avatar person={p} size={46} />
            <span>{p.name}</span>
          </button>
        ))}
      </div>
      {!readOnly && <div className="top-gap"><AddName add={addMe} people={people} count={count} placeholder="Not listed? Add your name" label="Add me" /></div>}
      {current && (
        <button className="link-btn top-gap" onClick={() => onPick(null)}><Eye size={15} /> I'm just looking (don't pick anyone)</button>
      )}
    </Modal>
  );
}
