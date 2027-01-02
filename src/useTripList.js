import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { prepareTrip } from './api.js';
import { cameFrom, navigate } from './router.js';
import { getRecent, setRecent as saveRecent } from './storage.js';

/** What "Your trips" does on phones (TripPhone.jsx) and computers (TripWall.jsx) alike: open a trip, or take it off the list. */
export function useTripList(recent, show) {
  const here = useRef(true);
  useEffect(() => { here.current = true; return () => { here.current = false; }; }, []);
  const [editing, setEditing] = useState(false);
  const [leaving, setLeaving] = useState([]); // codes of the ones on their way out
  // Only once they're off the list: with the last one, the page changes a moment later and it would flash back
  useEffect(() => setLeaving((l) => (l.length ? l.filter((c) => recent.some((t) => t.code === c)) : l)), [recent]);
  const [opened, setOpened] = useState(cameFrom); // this bill turns into the trip's balance card, and back
  const opening = useRef(false);

  const ready = (t) => prepareTrip(t.code, { view: Boolean(t.view) });
  const open = async (t) => {
    if (opening.current) return; // tapped twice
    opening.current = true;
    await ready(t);
    if (!here.current) return; // left in the meantime
    flushSync(() => setOpened(t.code));
    navigate(`/${t.view ? 'v' : 't'}/${t.code}`);
  };
  const remove = (t) => {
    setLeaving((l) => [...l, t.code]);
    setTimeout(() => {
      const list = getRecent(); // not `recent`: another one may have gone meanwhile
      const next = list.filter((x) => x.code !== t.code);
      saveRecent(next);
      show(next, { list, code: t.code });
    }, 240);
  };
  return { editing, setEditing, leaving, opened, ready, open, remove };
}
