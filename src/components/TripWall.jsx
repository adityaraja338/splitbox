import { useLayoutEffect, useRef } from 'react';
import { Plus } from 'lucide-react';
import { navigate } from '../router.js';
import { useBreeze } from '../useBreeze.js';
import { useTripList } from '../useTripList.js';
import { AccountButton } from './Account.jsx';
import { Brand, useStatusBar } from './HomeParts.jsx';
import { HowLink } from './HowItWorks.jsx';
import JoinField from './JoinField.jsx';
import PicBills from './PicBills.jsx';
import { InstallCard } from './Pwa.jsx';
import World from './World.jsx';

/** "Your trips" on a computer: a wall of picture bills (PicBills.jsx), floating in a soft breeze (useBreeze.js). */
export default function TripWall({ recent, show, onAccount }) {
  const root = useRef(null);
  useStatusBar();
  const list = useTripList(recent, show);
  const { editing, setEditing } = list;
  useBreeze(root, { off: editing, list: recent.map((t) => t.code).join() });
  useLayoutEffect(() => { root.current.dataset.ready = ''; }, []);

  return (
    <div className="wall-room">
      <div className="home wall-page" ref={root}>
        <header className="h-bar">
          <div className="h-brand"><Brand /></div>
          <div className="h-tools"><HowLink /><AccountButton onClick={onAccount} /></div>
        </header>
        <div className="wall-head">
          <h1>Your trips</h1>
          <JoinField />
          <button className="h-go" onClick={() => navigate('/new')}><Plus size={21} strokeWidth={2.6} aria-hidden="true" />Start a new trip</button>
        </div>
        <PicBills recent={recent} list={list} />
        <div className="wall-end">
          <button className="h-link" onClick={() => setEditing(!editing)}>{editing ? 'Done' : 'Edit this list'}</button>
          <InstallCard />
        </div>
      </div>
      <World back />
    </div>
  );
}
