// Small shared pieces of the interface.
import { useState, type ReactNode } from 'react';

/** Filled and empty lantern marks. */
export function Pips({ lit }: { lit: boolean[] }) {
  if (!lit.length) return null;
  return (
    <span className="tracking-[0.1em]" role="img" aria-label={`${lit.filter(Boolean).length} of ${lit.length} lanterns lit`}>
      {lit.map((on, i) => <span key={i} className={on ? 'text-[#ffd27a]' : 'text-[#6d6785]'}>{on ? '◆' : '◇'}</span>)}
    </span>
  );
}

export const Key = ({ children }: { children: ReactNode }) => <kbd className="px-key">{children}</kbd>;

/** Asks once more, in place, before doing something that cannot be undone. */
export function ConfirmButton({ label, question, confirm, onConfirm, quiet }: { label: string; question: string; confirm: string; onConfirm: () => void; quiet?: boolean }) {
  const [asking, setAsking] = useState(false);
  if (!asking) return <button className={quiet ? 'px-pill self-start text-[0.9em] text-[#a9a3b8]' : 'px-btn'} onClick={() => setAsking(true)}>{label}</button>;
  return (
    <div role="group" aria-label={question} className="flex flex-wrap items-center gap-[0.6em]">
      <span className="text-[#ffb35c]">{question}</span>
      <button className="px-btn" autoFocus onClick={() => setAsking(false)}>Keep it</button>
      <button className="px-btn" onClick={() => { setAsking(false); onConfirm(); }}>{confirm}</button>
    </div>
  );
}
