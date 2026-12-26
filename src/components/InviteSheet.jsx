import { ChevronRight, Eye, Pencil } from 'lucide-react';
import { Modal } from './ui.jsx';

/** Invite: which link to send. The edit link can't be taken back, so the choice is always asked. */
export default function InviteSheet({ onEdit, onView, onClose }) {
  const row = (Icon, title, sub, onClick) => (
    <li>
      <button type="button" className="share-row" onClick={onClick}>
        <span className="share-icon"><Icon size={21} /></span>
        <span className="grow">
          <span className="strong block">{title}</span>
          <span className="muted small block">{sub}</span>
        </span>
        <ChevronRight size={18} className="muted" aria-hidden="true" />
      </button>
    </li>
  );
  return (
    <Modal title="Invite people" onClose={onClose}>
      <ul className="list share-list invite-list">
        {row(Pencil, 'Can edit', 'Your group: add, change and settle expenses', onEdit)}
        {row(Eye, 'View only', 'Anyone else: see everything, change nothing', onView)}
      </ul>
    </Modal>
  );
}
