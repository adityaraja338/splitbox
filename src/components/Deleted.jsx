import { restoreEntry } from '../api.js';
import { canRestore, entryPeople, formatMoney } from '../logic.js';
import { POT_ID } from '../pot.js';
import { RotateCcw } from 'lucide-react';
import { Modal, CategoryTile } from './ui.jsx';

function when(ts) {
  const d = ts?.toDate?.();
  return d ? d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : '';
}

/** Soft-deleted expenses and payments, with Restore. Nothing is ever permanently deleted. */
export default function Deleted({ code, entries, people, byId, me, currency, onClose, flash }) {
  const name = (id) => byId[id]?.name || 'someone';
  const active = new Set([POT_ID, ...people.map((p) => p.id)]);
  const gone = (e) => entryPeople(e).filter((id) => !active.has(id)).map(name);

  function restore(e) {
    // Not awaited: offline, the server's answer never comes, but the list updates at once
    restoreEntry(code, e.id, me).catch((er) => flash(`Couldn't restore: ${er.message}`));
    flash(e.type === 'payment' ? 'Payment restored' : 'Expense restored');
    if (entries.length === 1) onClose();
  }

  return (
    <Modal title="Recently deleted" onClose={onClose}>
      <p className="muted small">Deleted expenses and payments stay here so a mistake (or a prank) can always be undone.</p>
      <ul className="list deleted-list">
        {entries.map((e) => {
          const ok = canRestore(e, people);
          const missing = ok ? [] : [...new Set(gone(e))];
          const by = e.deletedBy && byId[e.deletedBy]?.name;
          return (
            <li key={e.id} className="list-item">
              <CategoryTile title={e.type === 'payment' ? '' : e.title} category={e.category} size={36} />
              <div className="grow">
                <div className="strong clamp-2">
                  {e.type === 'payment' ? `${name(e.from)} paid ${e.to === POT_ID ? 'into the pot' : name(e.to)}` : e.title}
                </div>
                <div className="muted small">
                  {formatMoney(e.amount, currency)} · deleted {when(e.deletedAt)}{by ? ` by ${by}` : ''}
                </div>
                {!ok && (
                  <div className="small neg">
                    {missing.join(', ')} {missing.length > 1 ? 'were' : 'was'} removed from the trip. Bring them back in People to restore this.
                  </div>
                )}
              </div>
              <button className="btn small-btn soft" disabled={!ok} onClick={() => restore(e)}><RotateCcw size={14} /> Restore</button>
            </li>
          );
        })}
      </ul>
    </Modal>
  );
}
