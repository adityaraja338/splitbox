import { navigate } from '../router.js';
import { INTRO, QUESTIONS, STEPS } from '../about.js';

/** How it works and common questions, under the bill on a first visit. `onStart`: back up to the bill. */
export default function About({ onStart }) {
  return (
    <section className="about" id="how">
      <div className="about-how">
        <div>
          <h2>How it works</h2>
          <p className="h-sub">{INTRO}</p>
          <ol>
            {STEPS.map(([title, text]) => <li key={title}><h3>{title}</h3><p>{text}</p></li>)}
          </ol>
        </div>
        {/* An example that adds up: 2,400 between three is 800 each */}
        <figure>
          <div className="sample">
            <b className="sample-name">Goa trip</b>
            <hr className="cut" />
            <p><span>Dinner<small>Asha paid</small></span>₹1,800</p>
            <p><span>Taxi<small>Ravi paid</small></span>₹600</p>
            <hr className="cut" />
            <p className="sample-share"><span>Each person’s share</span>₹800</p>
            <div className="sample-owes">
              <p><span>Ravi pays Asha</span>₹200</p>
              <p><span>Meera pays Asha</span>₹800</p>
            </div>
          </div>
          <figcaption>Two bills, three friends, all settled with two payments.</figcaption>
        </figure>
      </div>
      <h2>Good to know</h2>
      <dl>
        {QUESTIONS.map(([q, a]) => <div key={q}><dt>{q}</dt><dd>{a}</dd></div>)}
      </dl>
      <button type="button" className="h-go" onClick={onStart}>Start a trip</button>
      <a className="h-link privacy-link" href="/privacy" onClick={(e) => { e.preventDefault(); navigate('/privacy'); }}>What’s saved, and who can see it</a>
    </section>
  );
}
