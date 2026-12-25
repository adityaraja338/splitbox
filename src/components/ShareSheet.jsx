import { useEffect, useState } from 'react';
import { ChevronRight, Eye, FileSpreadsheet, FileText, MessageCircle } from 'lucide-react';
import { Modal } from './ui.jsx';

const load = () => import('../export/index.js');

/** Share the trip: a message for the group chat, a PDF report or an Excel file. */
export default function ShareSheet({ data, onMessage, onViewLink, onClose, flash }) {
  const [busy, setBusy] = useState(null);
  // Fetch the export code now, so the tap itself is quick (browsers only allow sharing right after a tap)
  useEffect(() => { load().catch(() => {}); }, []);

  async function run(kind) {
    setBusy(kind);
    try {
      const done = await (await load()).exportTrip(kind, data);
      if (done === 'cancelled') return setBusy(null);
      if (done === 'downloaded') flash(`${kind === 'pdf' ? 'PDF' : 'Excel file'} downloaded`);
      onClose();
    } catch (e) {
      flash(`Couldn't make the file: ${e.message}`);
      setBusy(null);
    }
    return undefined;
  }

  const row = (id, Icon, title, sub, onClick) => (
    <li>
      <button type="button" className="share-row" onClick={onClick} disabled={busy !== null}>
        <span className="share-icon"><Icon size={21} /></span>
        <span className="grow">
          <span className="strong block">{title}</span>
          <span className="muted small block">{busy === id ? 'Preparing…' : sub}</span>
        </span>
        <ChevronRight size={18} className="muted" aria-hidden="true" />
      </button>
    </li>
  );

  return (
    <Modal title="Share trip" onClose={onClose}>
      <ul className="list share-list">
        {row('text', MessageCircle, 'Message', 'Total and who pays whom, for your group chat', onMessage)}
        {row('view', Eye, 'View-only link', 'For people who should see the trip but not change it', onViewLink)}
        {row('pdf', FileText, 'PDF report', 'Balances and every expense, ready to print', () => run('pdf'))}
        {row('xlsx', FileSpreadsheet, 'Excel file', "Every expense with each person's share", () => run('xlsx'))}
      </ul>
    </Modal>
  );
}
