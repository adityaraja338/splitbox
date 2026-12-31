import { useEffect, useState } from 'react';
import { hush } from '../account.js';
import { getRecent, onTrips } from '../storage.js';
import { transition } from '../transition.js';
import { AccountSheet, AccountToast } from './Account.jsx';
import FirstBill from './FirstBill.jsx';
import TripPile from './TripPile.jsx';
import '../home.css';

/**
 * First visit: a bill to fill in, which starts the trip. With trips on this device: the pile of them,
 * and the bill is behind "Start a new trip" (`adding`, at /new).
 */
export default function Home({ adding }) {
  const [recent, setRecent] = useState(getRecent);
  const [undo, setUndo] = useState(null); // the list before the last removal
  const [account, setAccount] = useState(false); // its sheet is open
  const pile = recent.length > 0 && !adding;

  // Trips coming in from the account (just signed in, or changed on another device)
  useEffect(() => onTrips(({ byUser }) => {
    if (byUser) return;
    const next = getRecent();
    const swaps = !adding && (next.length > 0) !== pile;
    if (!swaps) setRecent(next);
    else if (!document.querySelector('.bill-form .name')?.value) transition('forward', () => setRecent(next)); // not under a bill being filled in
  }), [adding, pile]);

  const onAccount = () => { hush(); setAccount(true); };
  return (
    <>
      {pile
        ? <TripPile recent={recent} setRecent={setRecent} undo={undo} setUndo={setUndo} onAccount={onAccount} />
        : <FirstBill back={recent.length > 0} setRecent={setRecent} undo={undo} setUndo={setUndo} onAccount={onAccount} />}
      {account && <AccountSheet trips={recent.length} onClose={() => setAccount(false)} />}
      <AccountToast />
    </>
  );
}
