import { useRef, useState } from 'react';
import { Copy, LogOut, Smartphone, Trash2 } from 'lucide-react';
import { deleteAccount, leave, signIn, useAccount } from '../account.js';
import { inOtherApp } from '../google.js';
import { navigate } from '../router.js';
import { afterSheet, Modal, Toast, askConfirm } from './ui.jsx';
import { Collapse } from './motion.jsx';

/** Top right on the home page: "Sign in", or your initial. Nothing where login isn't set up. */
export function AccountButton({ onClick }) {
  const { on, busy, user } = useAccount();
  const now = user ? 'in' : 'out';
  const first = useRef(now); // only a change is animated, not the page loading
  const swap = first.current === now ? '' : 'swap';
  if (!on) return null;
  return user
    ? <button type="button" key="in" className={`h-account in ${swap}`} onClick={onClick} aria-label={`Your account, ${user.name}`}><b>{[...user.name][0].toUpperCase()}</b></button>
    : <button type="button" key="out" className={`h-account ${swap}`} onClick={onClick} disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>;
}

export const AccountToast = () => <Toast toast={useAccount().message} />;

export function AccountSheet({ trips, onClose }) {
  const { user } = useAccount();
  return user ? <SignedIn trips={trips} onClose={onClose} /> : <SignIn trips={trips} onClose={onClose} />;
}

const privacy = (onClose) => <button type="button" className="link-btn" onClick={() => { onClose(); afterSheet(() => navigate('/privacy')); }}>What’s saved, and who can see it</button>;

function SignIn({ trips, onClose }) {
  const { busy } = useAccount();
  const blocked = inOtherApp(navigator.userAgent, window.navigator.standalone || matchMedia('(display-mode: standalone)').matches);
  const [copied, setCopied] = useState(false);
  const copy = () => navigator.clipboard.writeText(location.origin).then(() => setCopied(true), () => {});
  return (
    <Modal title="Keep your trips safe" onClose={onClose} className="account-sheet">
      <p>Your list of trips is only on this device. Sign in, and it’s still there on a new phone.</p>
      {trips > 0 && <p>{trips === 1 ? 'The trip' : `The ${trips} trips`} on this device will be saved to your account.</p>}
      {blocked ? (
        <>
          <p className="account-note"><Smartphone size={20} aria-hidden="true" /> Google doesn’t allow signing in from inside another app. Open Splitbox in your browser, then sign in there.</p>
          <button type="button" className="btn primary block" onClick={copy}><Copy size={18} /> {copied ? 'Address copied' : 'Copy the address'}</button>
        </>
      ) : (
        <button type="button" className="google-btn" onClick={signIn} disabled={busy}><GoogleLogo /> Continue with Google</button>
      )}
      <p className="muted small">You don’t have to. Everything works without an account, and your friends never need one.</p>
      {privacy(onClose)}
    </Modal>
  );
}

function SignedIn({ trips, onClose }) {
  const { user, saved, busy } = useAccount();
  const [leaving, setLeaving] = useState(false);
  const out = async (clear) => { if (await leave(clear) && !clear) onClose(); else if (!clear) setLeaving(false); };
  const remove = async () => {
    const sure = await askConfirm({
      title: 'Delete your account?',
      body: 'Your login and your saved list of trips are deleted. The trips themselves stay, because they belong to everyone in them. Google will ask you to sign in once more.',
      confirmLabel: 'Delete account',
      tone: 'danger',
    });
    if (sure) deleteAccount();
  };
  return (
    <Modal title="Your account" onClose={onClose} className="account-sheet">
      <div className="account-who">
        <span className="account-face" aria-hidden="true">{[...user.name][0].toUpperCase()}</span>
        <span className="grow">
          <span className="strong block">{user.name}</span>
          <span className="muted small block">{user.email}</span>
        </span>
      </div>
      <p>{saved === null ? 'Your trips are saved as soon as you’re online.' : saved === 1 ? '1 trip is saved to your account.' : `${saved} trips are saved to your account.`}</p>
      <Collapse>
        {!leaving && <button type="button" className="btn block" onClick={() => setLeaving(true)} disabled={busy}><LogOut size={18} /> Sign out</button>}
      </Collapse>
      <Collapse>
        {leaving && (
          <div className="account-leave">
            <p className="strong">What about the {trips === 1 ? 'trip' : 'trips'} on this device?</p>
            <button type="button" className="btn primary block" onClick={() => out(true)} disabled={busy}>Take them off and sign out</button>
            <button type="button" className="btn block" onClick={() => out(false)} disabled={busy}>Leave them here and sign out</button>
            <p className="muted small">Either way, they stay in your account.</p>
          </div>
        )}
      </Collapse>
      <div className="account-foot">
        {privacy(onClose)}
        <button type="button" className="link-btn account-delete" onClick={remove} disabled={busy}><Trash2 size={16} aria-hidden="true" /> Delete account</button>
      </div>
    </Modal>
  );
}

/** Google's own colours and shape, as its branding rules ask. */
const GoogleLogo = () => (
  <svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true">
    <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
    <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
    <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
    <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
  </svg>
);
