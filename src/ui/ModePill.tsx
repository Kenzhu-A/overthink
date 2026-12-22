import { useState } from 'react';
import { MODES, type Mode } from '../game/climb';

const ORDER: readonly Mode[] = ['story', 'daily', 'endless'];

/** One quiet pill. It opens into the three modes and folds away again after a choice. */
export function ModePill({ mode, onChange }: { mode: Mode; onChange: (mode: Mode) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex flex-col items-center gap-[0.5em]"
      onKeyDown={(e) => { if (open && e.key === 'Escape') { e.stopPropagation(); setOpen(false); } }}>
      <button className="px-pill" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="text-[#a9a3b8]">Mode</span> {MODES[mode].name} <span aria-hidden className="text-[#f8c86c]">{open ? '▴' : '▾'}</span>
      </button>
      {open && (
        <div role="radiogroup" aria-label="Mode" className="px-panel flex w-[30em] max-w-full flex-col p-[0.3em]">
          {ORDER.map((id) => (
            <button key={id} role="radio" aria-checked={id === mode} className="px-option" onClick={() => { onChange(id); setOpen(false); }}>
              <span className={id === mode ? 'text-[#f8c86c]' : ''}>{MODES[id].name}</span>
              <span className="text-[0.85em] text-[#a9a3b8]">{MODES[id].blurb}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
