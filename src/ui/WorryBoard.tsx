import { useEffect, useRef, useState } from 'react';
import type { Hazard } from '../game/aiContract';
import type { PinnedWorry } from '../game/types';
import { CareNote } from './CareNote';
import { Panel } from './Panel';

const PRESETS = [
  { text: 'Thesis slides due Friday', color: '#f8c86c' },
  { text: 'No reply from a friend', color: '#8fd3e8' },
  { text: '₱200 left till payday', color: '#a8d8a0' },
];
const HAZARD_NAMES: Record<Hazard, string> = {
  clutter: 'piles to dig', ghost_platforms: 'fading ledges', pings: 'buzzing PINGs', rising_heat: 'rising heat',
};

interface Props {
  onCompile: (worry: string) => Promise<PinnedWorry>;
  onEnter: (pin: PinnedWorry) => void;
  onClose: () => void;
}

export function WorryBoard({ onCompile, onEnter, onClose }: Props) {
  const [worry, setWorry] = useState('');
  const [busy, setBusy] = useState(false);
  const [pin, setPin] = useState<PinnedWorry | null>(null);
  const open = useRef(true);
  useEffect(() => { open.current = true; return () => { open.current = false; }; }, []);

  const compile = async (text: string) => {
    if (busy || !text.trim()) return;
    setWorry(text);
    setBusy(true);
    const made = await onCompile(text.trim());
    if (!open.current) return; // closed early: the room is still pinned to the elevator
    setPin(made);
    setBusy(false);
  };

  return (
    <Panel title="Worry Board" onClose={onClose} cork>
      {pin ? (
        <div className="flex flex-col gap-[0.6em]">
          {pin.spec.care && <CareNote />}
          <div className="px-note" style={{ background: pin.spec.bgTintHex, color: pin.spec.accentHex, borderColor: pin.spec.accentHex }}>
            <strong className="text-[1.3em]">{pin.spec.roomTitle}</strong>
            <span>"{pin.spec.spiritLine}"</span>
            <span className="text-[0.85em] opacity-80">{pin.spec.hazardMix.map((h) => HAZARD_NAMES[h]).join(', ')}</span>
          </div>
          <button className="px-btn" autoFocus onClick={() => onEnter(pin)}>{pin.spec.care ? 'Sit in a quiet room' : 'Enter room'}</button>
          <p className="m-0 text-[0.85em] text-[#e4d3b0]">It stays pinned on the elevator, so you can come back later.</p>
        </div>
      ) : (
        <>
          <form className="flex gap-[0.5em]" onSubmit={(e) => { e.preventDefault(); void compile(worry); }}>
            <input className="px-input" autoFocus maxLength={140} value={worry} disabled={busy} aria-label="One worry"
              placeholder="One worry, in a few words" onChange={(e) => setWorry(e.target.value)} />
            <button className="px-btn shrink-0" disabled={busy || !worry.trim()}>{busy ? 'Folding it up...' : 'Pin it'}</button>
          </form>
          <div className="grid grid-cols-3 gap-[0.6em]">
            {PRESETS.map((p) => (
              <button key={p.text} className="px-note cursor-pointer text-left" style={{ background: p.color }} disabled={busy} onClick={() => void compile(p.text)}>
                {p.text}
              </button>
            ))}
          </div>
          <p className="m-0 text-[0.82em] text-[#e4d3b0]">Optional. Your words go to an AI service to shape the room, so leave out names and private details.</p>
        </>
      )}
    </Panel>
  );
}
