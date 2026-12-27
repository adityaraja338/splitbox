import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, ChevronRight, Plus, ReceiptText, Scale, Users } from 'lucide-react';
import { SlideThumb } from './ui.jsx';
import { usePresence } from './motion.jsx';
import { useMedia } from '../useMedia.js';

export const TABS = [
  ['expenses', 'Expenses', ReceiptText],
  ['balances', 'Balances', Scale],
  ['people', 'People', Users],
];

const Dot = () => <span className="new-dot" role="img" aria-label="New changes" />;

/** The three tabs: a pill at the bottom on phones, a list in the sidebar from 840px. */
export function TabBar({ tab, onTab, dot, navRef }) {
  return (
    <nav ref={navRef} className="tabs slider" role="tablist" aria-label="Trip sections">
      <SlideThumb index={TABS.findIndex(([id]) => id === tab)} count={TABS.length} />
      {TABS.map(([id, label, Icon]) => (
        <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? 'active' : ''} onClick={() => onTab?.(id)}>
          <span className="tab-icon">
            <Icon size={21} />
            {dot === id && <Dot />}
          </span>
          <span>{label}</span>
        </button>
      ))}
    </nav>
  );
}

/** True after scrolling down a little, false again after scrolling up a little or near the top. */
function useFolded(enabled, tab) {
  const [folded, setFolded] = useState(false);
  const [lastTab, setLastTab] = useState(tab);
  if (tab !== lastTab) { // a new tab starts with the full bar
    setLastTab(tab);
    setFolded(false);
  }
  useEffect(() => {
    if (!enabled) {
      setFolded(false);
      return undefined;
    }
    let from = window.scrollY;
    const on = () => {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      const y = Math.min(Math.max(window.scrollY, 0), max); // iPhones bounce past both ends
      if (y < 30) setFolded(false);
      else if (y - from > 6 && y > 60) setFolded(true);
      else if (from - y > 6) setFolded(false);
      if (Math.abs(y - from) > 6) from = y;
    };
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, [enabled]);
  return [folded, setFolded];
}

/**
 * Phones: tabs, with your balance and Add above them. Scrolling down folds it all into one row
 * (current tab · balance · Add); scrolling up or tapping the tab icon opens it.
 * Only `translate`, `scale` and `opacity` move, see "60 fps" in CLAUDE.md.
 * `balance` = { label, amount?, tone, onTap } or null; `onAdd` is missing for view-only visitors.
 */
export default function BottomBar({ tab, onTab, dot, balance, onAdd, loading }) {
  const short = useMedia('(max-height: 520px)'); // phone held sideways: one slim row, never folds
  const nav = useRef();
  const { mounted, closing, value } = usePresence(balance && { balance, onAdd }, 200);
  const [quiet] = useState(Boolean(balance)); // there from the start: no entrance
  const [folded, setFolded] = useFolded(Boolean(balance) && !short, tab);
  const [, , Icon] = TABS.find(([id]) => id === tab);
  const shown = mounted && value;

  const open = () => {
    setFolded(false);
    requestAnimationFrame(() => nav.current?.querySelector('.active')?.focus({ preventScroll: true }));
  };

  return (
    <div className={`bottom-bar ${folded ? 'folded' : ''} ${closing ? 'closing' : ''} ${quiet ? 'quiet' : ''} ${shown?.onAdd ? 'has-add' : ''}`}>
      {loading && <div className="bal"><span className="bal-wide"><span className="skeleton skel-bal" /></span></div>}
      {shown && (
        <button className={`bal ${shown.balance.tone}`} onClick={shown.balance.onTap} inert={closing}
          aria-label={[shown.balance.label, shown.balance.amount].filter(Boolean).join(' ')}>
          {/* The same words twice: the wide strip and the narrow one cross-fade while they move */}
          {['bal-wide', 'bal-slim'].map((c) => (
            <span key={c} className={c} aria-hidden="true">
              <span className="bal-label">{shown.balance.tone === 'settled' && <CheckCircle2 size={17} />}{shown.balance.label}</span>
              {shown.balance.amount ? <b>{shown.balance.amount}</b> : c === 'bal-wide' && <ChevronRight size={17} />}
            </span>
          ))}
        </button>
      )}
      <TabBar tab={tab} onTab={onTab} dot={dot} navRef={nav} />
      {shown && (
        <button className="tab-mini" onClick={open} aria-label="Show tabs" inert={closing}>
          <span className="tab-icon"><Icon size={22} />{dot && <Dot />}</span>
        </button>
      )}
      {shown?.onAdd && (
        <button className="fab" onClick={shown.onAdd} aria-label="Add expense" title="Add expense" inert={closing}>
          <Plus size={26} strokeWidth={2.4} />
        </button>
      )}
    </div>
  );
}
