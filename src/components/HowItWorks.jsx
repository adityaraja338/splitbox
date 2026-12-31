import { useLayoutEffect, useRef, useState } from 'react';
import { ChevronLeft } from 'lucide-react';
import { HOW_TITLE, INTRO, QUESTIONS, STEPS } from '../about.js';
import { back, navigate } from '../router.js';
import { getRecent } from '../storage.js';
import { afterTransition } from '../transition.js';
import { colorAt } from './ui.jsx';
import { Halves, useHalves } from './Halves.jsx';
import { Brand, useStatusBar, useTitle } from './HomeParts.jsx';
import '../home.css';

// An example that adds up: 2,400 between three is 800 each. [name, what for, paid, the bill's empty line]
const PEOPLE = [['Asha', 'dinner', '₹1,800', 'Your name'], ['Ravi', 'taxi', '₹600', 'Who’s with you?'], ['Meera', '', '0', 'Anyone else?']];
const EXAMPLE = 'An example: Asha pays ₹1,800 for dinner and Ravi ₹600 for a taxi. That’s ₹800 each for three people, so Ravi pays Asha ₹200 and Meera pays Asha ₹800.';

/** Two texts in the same place: the first until `on`, then the second. */
const Turn = ({ on, from, to }) => <span className={`turn ${on ? 'on' : ''}`}><span>{from}</span><span>{to}</span></span>;

/**
 * How it works (/how-it-works). The empty bill from the first visit comes along with the two halves, stays in
 * view, and fills in as the steps scroll by: names, what people paid, who owes whom.
 */
export default function HowItWorks() {
  const root = useRef(null);
  const [step, setStep] = useState(0); // 0 = still the empty bill
  useHalves(root);
  useStatusBar();
  useTitle(HOW_TITLE);

  useLayoutEffect(() => {
    const $ = (s) => root.current.querySelector(s);
    const [h1, sub, side, pair, cta] = ['h1', '.how-head .h-sub', '.how-side', '.halves', '.how-cta'].map($);
    const heads = [...root.current.querySelectorAll('.how-steps h3')];
    const wide = window.matchMedia('(min-width: 840px) and (min-height: 560px)');
    const low = window.matchMedia('(max-height: 559px)'); // the bill can't stay in view: show it filled in
    let ready = false;
    const go = () => {
      const lifts = !wide.matches && !low.matches;
      const L = Math.max(1, side.offsetParent.offsetTop + $('.how-head').offsetHeight - 64);
      const k = lifts ? Math.min(1, Math.max(0, window.scrollY / L)) : 0;
      const e = k * k * (3 - 2 * k);
      h1.style.opacity = Math.max(0, 1 - k * 1.7);
      sub.style.opacity = Math.max(0, 1 - k * 2.6);
      pair.style.transform = `scale(${1 - 0.46 * e})`;
      root.current.toggleAttribute('data-past', lifts && k > 0.8); // its name in the bar
      cta.style.opacity = Math.max(0, 1 - k * 2.2);
      cta.style.visibility = k > 0.46 ? 'hidden' : '';
      if (!ready) return;
      const line = window.innerHeight * (wide.matches ? 0.66 : 0.8);
      const at = heads.filter((h) => h.getBoundingClientRect().top < line).length;
      setStep(low.matches ? 3 : Math.max(1, at));
    };
    go();
    // The first name appears once the bill has arrived
    let timer;
    const stop = afterTransition(() => { timer = setTimeout(() => { ready = true; go(); }, 250); });
    window.addEventListener('scroll', go, { passive: true });
    window.addEventListener('resize', go);
    return () => { stop(); clearTimeout(timer); window.removeEventListener('scroll', go); window.removeEventListener('resize', go); };
  }, []);

  const start = () => navigate(getRecent().length ? '/new' : '/');
  return (
    <div className="home how-page" ref={root}>
      <div className="h-cover" />
      <div className="h-bar">
        <button className="h-brand h-back" onClick={back} aria-label="Back"><ChevronLeft size={24} aria-hidden="true" /><Brand /></button>
        <b className="h-title" aria-hidden="true">How it works</b>
        <div className="h-tools"><button type="button" className="h-account how-cta" onClick={start}>Start a trip</button></div>
      </div>
      <main>
        <div className="how-walk">
          <header className="how-head">
            <h1>How it works</h1>
            <p className="h-sub">{INTRO}</p>
          </header>
          <div className="how-side">
            <div className="h-cap"><Halves /></div>
            <div className="how-bill" data-step={step}>
              <p className="sr-only">{EXAMPLE}</p>
              <div aria-hidden="true">
              <small className="lead">Trip name</small>
              <b className="how-name"><Turn on={step > 0} from="e.g. Goa trip" to="Goa trip" /></b>
              <hr className="cut" />
              {PEOPLE.map(([name, what, paid, empty], i) => (
                <div key={name} className={`how-row ${step > 0 ? 'has' : ''}`} style={{ '--i': i }}>
                  <span className="dot"><b style={{ backgroundColor: colorAt(i) }}>{name[0]}</b></span>
                  <Turn on={step > 0} from={empty} to={<>{name}<small className={step > 1 ? 'on' : ''}>{what}</small></>} />
                  <Turn on={step > 1} from="0" to={paid} />
                </div>
              ))}
              <hr className="cut" />
              <div className="how-total"><span>Total so far</span><Turn on={step > 1} from="0" to="₹2,400" /></div>
              </div>
              <div className={`how-owes ${step > 2 ? 'on' : ''}`}>
                <button type="button" onClick={start} inert={step > 2}>Start a trip</button>
                <div aria-hidden="true"><p><span>Ravi pays Asha</span>₹200</p><p><span>Meera pays Asha</span>₹800</p></div>
              </div>
            </div>
          </div>
          <ol className="how-steps">
            {STEPS.map(([title, text], i) => <li key={title} className={step > i ? 'on' : ''}><h3>{title}</h3><p>{text}</p></li>)}
          </ol>
        </div>
        <section className="how-more">
          <h2>Good to know</h2>
          <dl>
            {QUESTIONS.map(([q, a]) => <div key={q}><dt>{q}</dt><dd>{a}</dd></div>)}
          </dl>
          <button type="button" className="h-go" onClick={start}>Start a trip</button>
          <PrivacyLink>What’s saved, and who can see it</PrivacyLink>
        </section>
      </main>
    </div>
  );
}

const go = (path) => (e) => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); navigate(path); };
export const PrivacyLink = ({ children }) => <a className="h-link privacy-link" href="/privacy" onClick={go('/privacy')}>{children}</a>;

/**
 * Always in the same place, on a first visit and when coming back: on a computer in the top bar (`bar`), on a phone
 * beside the halves, right under the headline. The other one isn't shown (home.css).
 */
export const HowLink = ({ bar }) => <a className={`h-link how-link ${bar ? 'in-bar' : ''}`} href="/how-it-works" onClick={go('/how-it-works')}>How it works</a>;
