import { useRef, useState } from 'react';
import { Plus } from 'lucide-react';
import { colorAt } from './ui.jsx';
import { Collapse } from './motion.jsx';

/**
 * The one field for adding someone to a trip. As on the bill of the home page: the dashed circle becomes their
 * initial, in the colour they'll have. The button is only there once there's a name; Enter does the same.
 * `add(name)` returns a promise. Several can be added in a row: the field is free again at once.
 * `onEmpty(entered)`: it was left without a name, by Enter or by going elsewhere. Never while a name is still being saved,
 * since that name comes back here if it fails.
 */
export default function AddName({ add, people, count, placeholder, label = 'Add', autoFocus, onEmpty }) {
  const field = useRef(null);
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [said, setSaid] = useState('');
  const typed = name.trim();
  const saving = useRef(0);

  // The short wait is for a mouse: what's being clicked below must not move away before the click
  const left = () => setTimeout(() => {
    const el = field.current;
    if (el && document.activeElement !== el && !el.value.trim() && !saving.current) onEmpty?.(false);
  }, 180);

  function submit(e) {
    e.preventDefault();
    if (!typed) return onEmpty?.(true);
    field.current.focus(); // a tap on the button would close the keyboard
    if (people.some((p) => p.name.toLowerCase() === typed.toLowerCase())) return setError(`${typed} is already in this trip`);
    setName('');
    setError('');
    saving.current += 1;
    add(typed).finally(() => { saving.current -= 1; }).then(() => { setSaid(`${typed} added`); left(); }, (er) => {
      setError(er.message);
      setName((now) => now || typed); // unless the next name is being typed
    });
    return undefined;
  }

  return (
    <>
      <form className={`add-name ${typed ? 'has' : ''}`} onSubmit={submit}>
        <span className="add-dot" aria-hidden="true"><b style={{ backgroundColor: colorAt(count) }}>{[...typed][0]?.toUpperCase()}</b></span>
        <input
          ref={field}
          value={name}
          onChange={(e) => { setName(e.target.value); setError(''); }}
          onBlur={left}
          placeholder={placeholder}
          aria-label={placeholder}
          maxLength={40}
          autoComplete="off"
          enterKeyHint={typed ? 'next' : 'done'}
          autoFocus={autoFocus}
        />
        <button className="add-go" aria-label={label} title={label} tabIndex={typed ? 0 : -1}><Plus size={20} strokeWidth={2.5} aria-hidden="true" /></button>
      </form>
      <Collapse>{error && <p className="error" role="alert">{error}</p>}</Collapse>
      <span className="sr-only" role="status">{said}</span>
    </>
  );
}
