import { useEffect, useRef, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { tripOnDevice, watchEntries, watchTrip, watchView } from '../api.js';
import { percentOf } from '../category.js';
import { formatMoney, payerLabel } from '../logic.js';
import { whoLine } from '../names.js';
import { POT_ID } from '../pot.js';
import { standing } from '../standing.js';
import { getMe } from '../storage.js';
import { CategoryTile } from './ui.jsx';

const LEAVE = 110; // the old trip fades out (home.css)
const STAYS = 700; // looked at this long: worth asking the server for changes

/**
 * On a computer, beside the list: where you stand in the trip that's pointed at. First what this device
 * already has, which costs no reads; then kept up to date like the trip's own page, if it stays in view.
 */
export default function TripGlance({ trip, onOpen }) {
  const [shown, setShown] = useState({ trip }); // { trip, data?, lost? }
  const [leaving, setLeaving] = useState(false);
  const first = useRef(true);
  const { code } = trip;
  const view = Boolean(trip.view);
  const latest = useRef(trip);
  latest.current = trip;

  useEffect(() => {
    let gone = false;
    let stop = [];
    const swap = !first.current;
    first.current = false;
    if (swap) setLeaving(true);
    const put = (more) => { if (!gone) setShown((s) => ({ ...(s.trip.code === code ? s : null), trip: latest.current, ...more })); };
    const read = tripOnDevice(code, { view });
    Promise.all([read, swap && new Promise((r) => { setTimeout(r, LEAVE); })]).then(([data]) => {
      if (gone) return;
      put({ data, lost: false });
      setLeaving(false);
    });
    const live = setTimeout(() => {
      const now = {};
      const both = () => { if (now.trip && now.entries) put({ data: { ...now } }); };
      const lost = () => put({ lost: true });
      if (view) {
        stop = [watchView(code, (t, entries, { fromCache }) => { if (t) put({ data: { trip: t, entries } }); else if (!fromCache) lost(); }, lost)];
      } else {
        stop = [
          watchTrip(code, (t, { fromCache }) => { if (t) { now.trip = t; both(); } else if (!fromCache) lost(); }, lost),
          // None on this device isn't proof there are none
          watchEntries(code, (list, { fromCache }) => { if (list.length || !fromCache) { now.entries = list; both(); } }, lost),
        ];
      }
    }, STAYS);
    const late = setTimeout(() => put({ lost: true }), 5000); // only shown if there's still nothing
    return () => { gone = true; clearTimeout(live); clearTimeout(late); stop.forEach((f) => f()); };
  }, [code, view]);

  const t = shown.trip;
  return (
    <aside className="glance" aria-label={`${t.name || 'Trip'} at a glance`}>
      <div className={`glance-in ${leaving ? 'leaving' : ''}`} key={t.code}>
        <h2><button type="button" onClick={onOpen}>{shown.data?.trip.name || t.name || 'Trip'}</button></h2>
        {t.people?.length > 0 && <p className="glance-who">{whoLine(t.people)}</p>}
        {shown.data ? <Sums {...shown.data} me={getMe(t.code)} /> : <p className="glance-none">{shown.lost ? 'Open it to see what’s inside.' : ''}</p>}
        <span className="glance-go" aria-hidden="true">Open trip <ArrowRight size={20} strokeWidth={2.5} /></span>
      </div>
    </aside>
  );
}

function Sums({ trip, entries, me }) {
  const { byId, total, count, latest, where, mine } = standing(trip, entries, me);
  const cur = trip.currency ?? '';
  const name = (id) => (id === me ? 'You' : byId[id]?.name || 'Someone');
  const spent = `${formatMoney(total, cur)} spent`;
  if (!latest.length) return <p className="glance-none"><i>0</i><i>0</i><i>0</i><i>0</i><span>Nothing on this bill yet. Open the trip to add the first expense.</span></p>;
  return (
    <>
      <div className="glance-mine">
        <div>
          <span>{!mine ? 'Spent together' : mine.amount ? `${mine.self} ${mine.amount > 0 ? 'get back' : 'owe'}` : 'Your balance'}</span>
          <b>{!mine ? formatMoney(total, cur) : mine.amount ? formatMoney(Math.abs(mine.amount), cur) : 'All settled'}</b>
        </div>
        <small>{mine && <>{spent}<br /></>}{count === 1 ? '1 expense' : `${count} expenses`}</small>
      </div>
      {mine?.with.length > 0 && (
        <ul className="glance-with">
          {mine.with.slice(0, 2).map((w) => (
            <li key={w.id}><span>{w.amount > 0 ? `${w.name} ${w.many ? 'owe' : 'owes'} ${mine.self.replace('You', 'you')}` : `${mine.self} owe ${w.id === POT_ID ? 'the pot' : w.name}`}</span><b>{formatMoney(Math.abs(w.amount), cur)}</b></li>
          ))}
          {mine.with.length > 2 && <li className="glance-more">and {mine.with.length - 2} more</li>}
        </ul>
      )}
      <hr className="cut" />
      <ul className="glance-latest" aria-label="Latest">
        {latest.map((e) => (
          <li key={e.id}>
            {e.type === 'payment' ? <span className="tile t-payment" aria-hidden="true"><ArrowRight size={18} /></span> : <CategoryTile title={e.title} category={e.category} size={38} />}
            <span className="glance-what">
              <span>{e.type === 'payment' ? paid(e, name) : e.title}</span>
              <small>{e.type === 'payment' ? 'Payment' : `${payerLabel(e, name, me)} paid`}</small>
            </span>
            <b>{formatMoney(e.amount, cur)}</b>
          </li>
        ))}
      </ul>
      {where.length > 1 && <Where where={where} total={total} room={latest.length < 3} />}
    </>
  );
}

/** What it went on: the biggest three, and the rest together. `room`: few expenses, so it also fits on a lower screen. */
function Where({ where, total, room }) {
  const top = where.length > 4 ? where.slice(0, 3) : where;
  const rest = total - top.reduce((a, c) => a + c.amount, 0);
  const parts = rest > 0 ? [...top, { id: 'rest', label: 'The rest', amount: rest }] : top;
  return (
    <div className={`glance-where ${room ? 'room' : ''}`}>
      <div className="where-bar" aria-hidden="true"><div>{parts.map((c, i) => <i key={c.id} className={`w-${i}`} style={{ flexGrow: c.amount }} />)}</div></div>
      <ul aria-label="Where it went">
        {parts.map((c, i) => <li key={c.id}><i className={`w-${i}`} />{c.label} <b>{percentOf(c.amount, total)}</b></li>)}
      </ul>
    </div>
  );
}

const paid = (e, name) => (e.to === POT_ID ? `${name(e.from)} put money in the pot` : e.from === POT_ID ? `${name(e.to)} got money back from the pot` : `${name(e.from)} paid ${name(e.to) === 'You' ? 'you' : name(e.to)}`);
