import { everyLabel } from '../repeat.js';
import { formatMoney } from '../logic.js';
import { CategoryTile } from './ui.jsx';

export const shortDay = (d) => new Date(`${d}T00:00:00`).toLocaleDateString(undefined, {
  // The year only when it could be confusing
  day: 'numeric', month: 'short', year: new Date(d) - Date.now() < 300 * 86400000 ? undefined : 'numeric',
});

/** People tab: everything that repeats and when it's next. A tap opens the latest one, to change or stop it. */
export default function Repeating({ list, currency, onOpen }) {
  if (!list.length) return null;
  return (
    <section className="card repeat-card">
      <h2>Repeating</h2>
      <ul className="list">
        {list.map(({ entry, every, next }) => (
          <li key={entry.id}>
            <button type="button" className="cat-row" onClick={() => onOpen(entry)}>
              <CategoryTile title={entry.title} category={entry.category} size={36} />
              <span className="grow">
                <span className="strong ellipsis block">{entry.title}</span>
                <span className="muted small block">{everyLabel(every)} · next {shortDay(next)}</span>
              </span>
              <span className="amount">{formatMoney(entry.amount, currency)}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
