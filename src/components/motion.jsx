import { useEffect, useRef, useState } from 'react';

const MS = 240; // same as --collapse in styles.css

/**
 * Keep something on screen while it leaves. `value` is what to show, falsy = gone.
 * Returns the last shown value and whether it's on its way out.
 */
export function usePresence(value, ms = MS) {
  const open = Boolean(value);
  const last = useRef(value);
  if (open) last.current = value;
  const [mounted, setMounted] = useState(open);
  if (open && !mounted) setMounted(true);
  useEffect(() => {
    if (open) return undefined;
    const t = setTimeout(() => setMounted(false), ms);
    return () => clearTimeout(t);
  }, [open, ms]);
  return { mounted: open || mounted, closing: !open, value: last.current };
}

/**
 * Anything that appears or disappears inside a page: opens and closes smoothly, and what's below
 * glides along. Wrap the condition:  <Collapse>{open && <Panel />}</Collapse>
 * What's already there on first render doesn't animate.
 */
export function Collapse({ children }) {
  const { mounted, closing, value } = usePresence(children);
  const [animate, setAnimate] = useState(closing);
  const [settled, setSettled] = useState(!closing); // fully open: stop clipping focus rings, shadows
  useEffect(() => {
    if (closing) {
      setAnimate(true);
      setSettled(false);
      return undefined;
    }
    const t = setTimeout(() => setSettled(true), MS);
    return () => clearTimeout(t);
  }, [closing]);
  if (!mounted) return null;
  return (
    <div className={`collapse ${animate ? 'animate' : ''} ${closing ? 'closing' : settled ? 'settled' : ''}`} inert={closing}>
      <div className="collapse-in">{value}</div>
    </div>
  );
}
