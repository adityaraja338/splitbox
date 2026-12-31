import { useEffect, useRef, useState } from 'react';
import { addPerson } from '../api.js';
import { Plus } from 'lucide-react';
import { formatMoney, isSettled } from '../logic.js';
import { Avatar } from './ui.jsx';
import { Collapse } from './motion.jsx';
import AddName from './AddName.jsx';

/** Horizontal list of trip members. Its last circle makes way for the field for adding someone, until that's left empty. */
export default function PeopleStrip({ people, count, units, me, self, balances, code, currency, readOnly }) {
  const [adding, setAdding] = useState(people.length === 0 && !readOnly);
  const strip = useRef(null);
  const [first] = useState(() => new Set(units.map((p) => p.id))); // whoever comes later pops up

  // Whoever was just added is in view, with the circle after them
  useEffect(() => {
    if (adding) strip.current.scrollTo({ left: strip.current.scrollWidth, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }, [adding, units.length]);

  function close(entered) {
    if (!people.length) return;
    setAdding(false);
    if (entered && window.matchMedia('(pointer: fine)').matches) setTimeout(() => strip.current?.querySelector('.strip-add')?.focus()); // for whoever uses the keyboard
  }

  return (
    <section className="people-strip card">
      <div className="strip-head">
        <span className="eyebrow">People · {people.length}</span>
      </div>
      <div className="strip" ref={strip}>
        {units.map((p) => {
          const raw = balances[p.id] || 0;
          const b = isSettled(raw) ? 0 : raw;
          return (
            <div key={p.id} className={`strip-person ${first.has(p.id) ? '' : 'joined'}`} title={`${p.name}: ${formatMoney(b, currency)}`}>
              <Avatar person={p} size={44} />
              <span className="strip-name">{p.id === me ? self : p.name}</span>
              <span className={`strip-bal ${b > 0 ? 'pos' : b < 0 ? 'neg' : 'muted'}`}>
                {b === 0 ? 'settled' : `${b > 0 ? '+' : ''}${formatMoney(b, currency)}`}
              </span>
            </div>
          );
        })}
        <Collapse>
          {!readOnly && people.length > 0 && !adding && (
            <button className="strip-person strip-add" onClick={() => setAdding(true)} aria-label="Add person">
              <span className="add-circle"><Plus size={20} /></span>
              <span className="strip-name">Add</span>
            </button>
          )}
        </Collapse>
      </div>
      <Collapse>
        {adding && (
          <div className="strip-form">
            <AddName add={(name) => addPerson(code, name)} people={people} count={count} placeholder="Name" autoFocus onEmpty={close} />
          </div>
        )}
      </Collapse>
    </section>
  );
}
