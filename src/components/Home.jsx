import { useEffect, useState } from 'react';
import { hush } from '../account.js';
import { getRecent, onTrips } from '../storage.js';
import { transition } from '../transition.js';
import { AccountSheet, AccountToast } from './Account.jsx';
import FirstBill from './FirstBill.jsx';
import TripPile, { RemovedToast } from './TripPile.jsx';
import TripWall from './TripWall.jsx';
import { useMedia } from '../useMedia.js';
import '../home.css';

/**
 * First visit: a bill to fill in, which starts the trip. With trips on this device: the pile of them
 * (on a computer: a wall of picture bills), and the bill is behind "Start a new trip" (`adding`, at /new).
 */
export default function Home({ adding }) {
  const [recent, setRecent] = useState(getRecent);
  const [undo, setUndo] = useState(null); // the list before the last removal
  const [account, setAccount] = useState(false); // its sheet is open
  const [empty] = useState(!recent.length); // came here without any trips
  const pile = recent.length > 0 && !adding;
  const Trips = useMedia('(min-width: 840px) and (min-height: 560px)') ? TripWall : TripPile;

  // Another list. The last trip taken off or the first one back is another page, so it changes like one
  const show = (next, removed = undo) => {
    const put = () => { setRecent(next); setUndo(removed); };
    if (adding || (next.length > 0) === pile) put();
    else transition(next.length ? 'back' : 'forward', put, 0, 'home');
  };

  // Trips coming in from the account (just signed in, or changed on another device)
  useEffect(() => onTrips(({ byUser }) => {
    if (byUser) return;
    const next = getRecent();
    const swaps = !adding && (next.length > 0) !== pile;
    if (!swaps || !document.querySelector('.bill-form .name')?.value) show(next); // not under a bill being filled in
  }));

  const onAccount = () => { hush(); setAccount(true); };
  return (
    <>
      {pile
        ? <Trips recent={recent} show={show} onAccount={onAccount} />
        : <FirstBill back={recent.length > 0} fresh={empty} onAccount={onAccount} />}
      <RemovedToast undo={undo} setUndo={setUndo} show={show} />
      {account && <AccountSheet trips={recent.length} onClose={() => setAccount(false)} />}
      <AccountToast />
    </>
  );
}
