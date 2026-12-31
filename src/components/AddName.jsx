import { useLayoutEffect, useRef, useState } from 'react';
import { Plus } from 'lucide-react';
import { colorAt } from './ui.jsx';
import { Collapse } from './motion.jsx';

/**
 * The one field for adding someone to a trip. As on the bill of the home page: the dashed circle becomes their
 * initial, in the colour they'll have. The button is only there once there's a name; Enter does the same.
 * `add(name)` returns a promise. The name stays, with a loader on the button, until they're in `people`: it once cleared at
 * once, and the person turned up a moment later. Then the field is free for the next one.
 * `onEmpty(entered)`: it was left without a name, by Enter or by going elsewhere.
 */
export default function AddName({ add, people, count, placeholder, label = 'Add', autoFocus, onEmpty }) {
  const field = useRef(null);
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [said, setSaid] = useState('');
  const [saving, setSaving] = useState('');
  const typed = name.trim();
  const has = (n) => people.some((p) => p.name.toLowerCase() === n.toLowerCase());

  // The short wait is for a mouse: what's being clicked below must not move away before the click
  const left = () => setTimeout(() => {
    const el = field.current;
    if (el && document.activeElement !== el && !el.value.trim()) onEmpty?.(false);
  }, 180);

  const added = saving !== '' && has(saving);
  useLayoutEffect(() => { // before it's drawn: the loader goes as the person comes
    if (!added) return;
    setSaid(`${saving} added`);
    setSaving('');
    setName('');
    left(); // in case they went elsewhere meanwhile
  }, [added]);

  function submit(e) {
    e.preventDefault();
    if (saving) return undefined;
    if (!typed) return onEmpty?.(true);
    field.current.focus(); // a tap on the button would close the keyboard
    if (has(typed)) return setError(`${typed} is already in this trip`);
    setError('');
    setSaving(typed);
    add(typed).catch((er) => {
      setSaving('');
      setError(/offline|unavailable|network|connection/i.test(er.message)
        ? `Can't reach the server, so ${typed} isn't added yet. Try again in a moment.`
        : er.message);
    });
    return undefined;
  }

  return (
    <>
      <form className={`add-name ${typed ? 'has' : ''} ${saving ? 'saving' : ''}`} onSubmit={submit}>
        <span className="add-dot" aria-hidden="true"><b style={{ backgroundColor: colorAt(count) }}>{[...typed][0]?.toUpperCase()}</b></span>
        <input
          ref={field}
          value={name}
          readOnly={Boolean(saving)} // not disabled: that would close the keyboard
          onChange={(e) => { setName(e.target.value); setError(''); }}
          onBlur={left}
          placeholder={placeholder}
          aria-label={placeholder}
          maxLength={40}
          autoComplete="off"
          enterKeyHint={typed ? 'next' : 'done'}
          autoFocus={autoFocus}
        />
        <button className="add-go" aria-busy={Boolean(saving)} aria-label={label} title={label} tabIndex={typed ? 0 : -1}><Plus size={20} strokeWidth={2.5} aria-hidden="true" /><i aria-hidden="true" /></button>
      </form>
      <Collapse>{error && <p className="error" role="alert">{error}</p>}</Collapse>
      <span className="sr-only" role="status">{said}</span>
    </>
  );
}
