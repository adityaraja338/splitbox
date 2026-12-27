import { formatMoney } from '../logic.js';
import { Avatar } from './ui.jsx';
import { PartInput } from './SplitEditor.jsx';
import { Collapse } from './motion.jsx';

/**
 * "Paid by". One person by default: tap a chip. With `several`, chips switch people on and off and
 * each gets an amount; like an Exact split, typed amounts stay and the others fill the rest.
 */
export default function PayerPicker({ people, me, several, onSeveral, payers, onToggle, plan, amount, currency, onType, onRelease, note }) {
  const chosen = people.filter((p) => payers.includes(p.id));
  return (
    <div className="field">
      <div className="field-head">
        <span id="paid-by">Paid by</span>
        <button type="button" className="link-btn small several-btn" onClick={() => onSeveral(!several)}>
          {several ? 'Just one person' : 'Several people'}
        </button>
      </div>
      <div>
        <div className="chip-row payer-chips" role={several ? 'group' : 'radiogroup'} aria-labelledby="paid-by">
          {people.map((p) => (
            <button
              type="button"
              key={p.id}
              role={several ? 'checkbox' : 'radio'}
              aria-checked={payers.includes(p.id)}
              data-name={p.name}
              className={`person-chip payer-chip ${payers.includes(p.id) ? 'active' : ''}`}
              onClick={() => onToggle(p.id)}
            >
              <Avatar person={p} size={28} />
              <span>{p.name}{p.id === me && <span className="you"> (you)</span>}</span>
            </button>
          ))}
        </div>
        <Collapse>{note}</Collapse>
        <Collapse>
          {several && (
            <div className="payer-amounts">
              {chosen.length < 2 ? (
                <p className="muted small">Tap everyone who paid part of it.</p>
              ) : (
                <>
                  <ul className="split-list custom">
                    {chosen.map((p) => (
                      <li key={p.id}>
                        <span className="check">
                          <Avatar person={p} size={26} />
                          <span className="grow split-name"><span className="ellipsis block" title={p.name}>{p.name}</span></span>
                        </span>
                        <PartInput
                          name={p.name}
                          label={`${p.name} paid`}
                          text={plan.text[p.id]}
                          locked={plan.manual.includes(p.id)}
                          currency={currency}
                          onType={(v) => onType(p.id, v)}
                          onRelease={() => onRelease(p.id)}
                        />
                      </li>
                    ))}
                  </ul>
                  <Collapse>
                    {amount > 0 && plan.left !== 0 && (
                      <p className="neg small payer-left">
                        {formatMoney(Math.abs(plan.left), currency)} {plan.left > 0 ? 'still to assign' : 'more than the total'}
                      </p>
                    )}
                  </Collapse>
                </>
              )}
            </div>
          )}
        </Collapse>
      </div>
    </div>
  );
}
