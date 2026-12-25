import { Search, SlidersHorizontal, X } from 'lucide-react';
import { NO_FILTER } from '../filter.js';
import { categoryLabel } from '../category.js';
import { formatMoney } from '../logic.js';
import { Avatar, CategoryTile } from './ui.jsx';
import { Collapse } from './motion.jsx';

const TYPES = [['all', 'All'], ['expense', 'Expenses'], ['payment', 'Payments']];
const ROLES = [['involved', 'Involved'], ['paid', 'Paid']];

/** Search box plus a filter button that opens type, person and category choices. */
export default function ExpenseFilter({ filter, onChange, open, onOpen, people, categories, me, found, currency }) {
  const set = (patch) => onChange({ ...filter, ...patch });
  const chosen = (filter.type !== 'all') + Boolean(filter.person) + Boolean(filter.category);
  const sorted = [...people].sort((a, b) => (b.id === me) - (a.id === me));
  const seg = (options, value, onPick, label) => (
    <div className="segmented" role="group" aria-label={label}>
      {options.map(([id, text]) => (
        <button type="button" key={id} className={value === id ? 'active' : ''} aria-pressed={value === id} onClick={() => onPick(id)}>{text}</button>
      ))}
    </div>
  );
  return (
    <div className="exp-filter" role="search">
      <div className="search-row">
        <div className="search-box">
          <Search size={18} aria-hidden="true" />
          <input
            value={filter.text}
            onChange={(e) => set({ text: e.target.value })}
            onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
            placeholder="Search expenses"
            aria-label="Search expenses"
            enterKeyHint="search"
            autoComplete="off"
          />
          {filter.text && <button type="button" className="icon-btn" aria-label="Clear search" onClick={() => set({ text: '' })}><X size={17} /></button>}
        </div>
        <button type="button" className={`filter-btn ${open || chosen ? 'on' : ''}`} aria-expanded={open} aria-label={chosen ? `Filters, ${chosen} on` : 'Filters'} onClick={() => onOpen(!open)}>
          <SlidersHorizontal size={19} />
          {chosen > 0 && <span className="filter-count" aria-hidden="true">{chosen}</span>}
        </button>
      </div>
      <Collapse>
        {open && (
          <div className="filter-panel">
            {seg(TYPES, filter.type, (type) => set(type === 'payment' ? { type, category: null } : { type }), 'Show')}
            <div className="chip-row">
              {sorted.map((p) => (
                <button
                  type="button"
                  key={p.id}
                  className={`person-chip ${filter.person === p.id ? 'active' : ''}`}
                  aria-pressed={filter.person === p.id}
                  onClick={() => set({ person: filter.person === p.id ? null : p.id })}
                >
                  <Avatar person={p} size={26} /> {p.id === me ? 'You' : p.name}
                </button>
              ))}
            </div>
            <Collapse>{filter.person && seg(ROLES, filter.role, (role) => set({ role }), 'How they took part')}</Collapse>
            {(categories.length > 1 || filter.category) && (
              <div className="chip-row">
                {categories.map((c) => (
                  <button
                    type="button"
                    key={c.id}
                    className={`person-chip cat-chip ${filter.category === c.id ? 'active' : ''}`}
                    aria-pressed={filter.category === c.id}
                    onClick={() => set(filter.category === c.id ? { category: null } : { category: c.id, type: filter.type === 'payment' ? 'all' : filter.type })}
                  >
                    <CategoryTile category={c.id} size={26} /> {c.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </Collapse>
      <Collapse>
        {found && (
          <div className="filter-result" role="status">
            <span>{filter.category && <><strong>{categoryLabel(filter.category)}</strong> · </>}{found.count} of {found.all}{found.total > 0 && <> · <strong>{formatMoney(found.total, currency)}</strong> spent</>}</span>
            <button type="button" className="link-btn small" onClick={() => onChange(NO_FILTER)}>Clear</button>
          </div>
        )}
      </Collapse>
    </div>
  );
}
