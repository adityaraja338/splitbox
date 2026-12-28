import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Eye, Pencil, QrCode } from 'lucide-react';
import { encode } from 'uqr';
import { Modal, Segmented } from './ui.jsx';
import { Collapse } from './motion.jsx';

/** Invite: which link to send, or to show as a QR code. The edit link can't be taken back, so the choice is always asked. */
export default function InviteSheet({ code, editUrl, onViewUrl, onEdit, onView, onClose }) {
  const [qr, setQr] = useState(null); // 'edit' | 'view' while the QR code shows
  const [viewUrl, setViewUrl] = useState(''); // the view-only link is only made once it's asked for
  const show = (kind) => {
    if (kind === 'view' && !viewUrl) setViewUrl(onViewUrl());
    setQr(kind);
  };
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
      <Collapse>
        {!qr && (
          <ul className="list share-list invite-list">
            {row(Pencil, 'Can edit', 'Your group: add, change and settle expenses', onEdit)}
            {row(Eye, 'View only', 'Anyone else: see everything, change nothing', onView)}
            {row(QrCode, 'QR code', 'For people next to you: they scan your screen', () => show('edit'))}
          </ul>
        )}
      </Collapse>
      <Collapse>
        {qr && (
          <div className="qr-panel">
            <Segmented label="They can" options={[['edit', 'Can edit'], ['view', 'View only']]} value={qr} onChange={show} />
            <Qr key={qr} text={qr === 'edit' ? editUrl : viewUrl} label={qr === 'edit' ? 'QR code to join this trip' : 'QR code to view this trip'} />
            <div key={`${qr}-text`} className="qr-text">
              <span className="strong block">Scan with the phone's camera</span>
              <span className="muted small block">
                {qr === 'edit' ? <>Or type the code <span className="mono">{code}</span> on splitbox.web.app</> : 'They see everything and can change nothing'}
              </span>
            </div>
            <button type="button" className="link-btn qr-back" onClick={() => setQr(null)}><ChevronLeft size={16} /> Send a link instead</button>
          </div>
        )}
      </Collapse>
    </Modal>
  );
}

/** Drawn on this phone: an online QR service would see the link, which is the key to the trip. */
function Qr({ text, label }) {
  const { size, path } = useMemo(() => {
    const { data, size: n } = encode(text, { ecc: 'M', border: 0 });
    return { size: n, path: data.flatMap((line, y) => line.map((on, x) => (on ? `M${x} ${y}h1v1h-1z` : ''))).join('') };
  }, [text]);
  return (
    // Dark on white in dark mode too, with 4 empty squares around it: many cameras need both
    <svg className="qr" viewBox={`-4 -4 ${size + 8} ${size + 8}`} role="img" aria-label={label} shapeRendering="crispEdges">
      <path d={path} />
    </svg>
  );
}
