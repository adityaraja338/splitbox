import { ArrowRight } from 'lucide-react';
import { expensePayers, expenseShares, formatMoney } from '../logic.js';
import { whoHad } from '../bill.js';
import { categoryLabel, categoryOf } from '../category.js';
import { Avatar, Modal } from './ui.jsx';

/** One expense or payment, for reading only (view-only links). */
export default function EntryDetails({ entry, byId, me, currency, onClose }) {
  const name = (id) => (id === me ? 'You' : byId[id]?.name || 'Someone');
  const date = entry.date && new Date(`${entry.date}T00:00:00`).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' });
  const payment = entry.type === 'payment';
  const list = (label, amounts) => (
    <>
      <div className="group-label">{label}</div>
      <ul className="split-list">
        {Object.keys(amounts).sort((a, b) => amounts[b] - amounts[a] || (a < b ? -1 : 1)).map((id) => (
          <li key={id}>
            <Avatar person={byId[id]} size={26} />
            <span className="grow ellipsis">{name(id)}</span>
            <span className="strong num">{formatMoney(amounts[id], currency)}</span>
          </li>
        ))}
      </ul>
    </>
  );
  return (
    <Modal title={payment ? 'Payment' : entry.title} onClose={onClose}>
      <div className="entry-details">
        <div className="big-line"><span className="amount">{formatMoney(entry.amount, currency)}</span></div>
        <p className="muted small">{[date, payment ? entry.note : categoryLabel(categoryOf(entry))].filter(Boolean).join(' · ')}</p>
        {payment ? (
          <div className="confirm-pay">
            <Avatar person={byId[entry.from]} size={40} /> <strong>{name(entry.from)}</strong>
            <ArrowRight size={18} className="muted" aria-label="paid" />
            <Avatar person={byId[entry.to]} size={40} /> <strong>{name(entry.to)}</strong>
          </div>
        ) : (
          <>
            {list('Paid by', expensePayers(entry))}
            {list('Split', expenseShares(entry))}
            {entry.split?.items?.length > 0 && (
              <>
                <div className="group-label">Items</div>
                <ul className="split-list">
                  {entry.split.items.map((i, n) => (
                    <li key={n}>
                      <span className="grow split-name">
                        <span className="block">{i.name}</span>
                        <span className="muted small block">{whoHad(i.people, Object.keys(entry.split.parts).length, name)}</span>
                      </span>
                      <span className="strong num">{formatMoney(i.amount, currency)}</span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}
