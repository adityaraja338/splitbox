import { ChevronRight } from 'lucide-react';
import { percentOf } from '../category.js';
import { formatMoney } from '../logic.js';
import { CategoryTile } from './ui.jsx';

/** "Spending by category" on the People tab. Tapping a row shows those expenses. */
export default function Categories({ categories, total, currency, onOpen }) {
  const max = categories[0].amount;
  return (
    <section className="card">
      <h2>Spending by category</h2>
      <p className="muted small" style={{ marginTop: -4 }}>Tap one to see its expenses. To change a category, edit the expense.</p>
      <ul className="list">
        {categories.map((c) => (
          <li key={c.id}>
            <button type="button" className="cat-row" onClick={() => onOpen(c.id)}>
              <CategoryTile category={c.id} size={38} />
              <span className="cost-main">
                <span className="cat-line">
                  <span className="strong ellipsis">{c.label}</span>
                  <span className="cost-amt">{formatMoney(c.amount, currency)}</span>
                </span>
                <span className={`cost-bar tone-bar t-${c.id}`} aria-hidden="true"><span style={{ width: `${Math.round((c.amount / max) * 100)}%` }} /></span>
                <span className="cat-line muted small">
                  <span>{c.count} {c.count === 1 ? 'expense' : 'expenses'}</span>
                  <span>{percentOf(c.amount, total)}</span>
                </span>
              </span>
              <span className="chevron" aria-hidden="true"><ChevronRight size={18} /></span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
