import { useState } from 'react';
import { getRecent } from '../storage.js';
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
  return recent.length > 0 && !adding
    ? <TripPile recent={recent} setRecent={setRecent} undo={undo} setUndo={setUndo} />
    : <FirstBill back={recent.length > 0} setRecent={setRecent} undo={undo} setUndo={setUndo} />;
}
