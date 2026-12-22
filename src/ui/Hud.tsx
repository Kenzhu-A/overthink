import type { HudState } from '../game/engine';
import { Pips } from './bits';

interface Props { hud: HudState; onAI: () => void; onMenu: () => void }

export function Hud({ hud, onAI, onMenu }: Props) {
  const ready = hud.mute === 0;
  return (
    <>
      <div className="pointer-events-none absolute inset-x-[1em] top-[1em] flex items-start justify-between">
        <div className="px-panel px-[0.8em] py-[0.3em]">
          <div className="flex justify-between gap-[1.2em]">
            <span>{hud.roomName}</span>
            {hud.readout && <span className="tabular-nums text-[#f8c86c]">{hud.readout}</span>}
          </div>
          <div className="mt-[0.3em] flex items-center gap-[0.5em] text-[0.8em] text-[#a9a3b8]">
            {hud.tools.includes('lantern_flow') ? 'Flow x2' : 'Flow'}
            <div className="h-[0.5em] w-[7em] bg-[#232039]">
              <div className="h-full bg-[#6de4ff] transition-[width]" style={{ width: `${Math.max(0, hud.flow)}%` }} />
            </div>
          </div>
        </div>
        <div className="px-panel flex items-center gap-[1em] px-[0.8em] py-[0.3em]">
          <span className="text-[#d2ab72]">■ Scrap {hud.scrap}</span>
          <span className="flex gap-[0.5em] text-[#ffd27a]">
            {hud.mode === 'story' ? <>Lanterns {hud.lanterns}/{hud.lanternTotal}</> : 'Lanterns'} <Pips lit={hud.here} />
          </span>
          <span className="flex items-center gap-[0.35em]" title="Focus Mute">
            <span className="h-[1.3em] w-[1.3em] rounded-full"
              style={{ background: `conic-gradient(${ready ? '#6de4ff' : '#3b6680'} ${(1 - hud.mute) * 360}deg, #232039 0)` }} />
            [M]{hud.tools.includes('fast_mute') && '+'}
          </span>
        </div>
      </div>
      <div className="absolute bottom-[1em] left-[1em] flex gap-[1.2em] text-[0.85em] text-[#a9a3b8]">
        <Corner label="[Tab] AI" onClick={onAI} />
        <Corner label="[Esc] Menu" onClick={onMenu} />
      </div>
      {hud.roomId === 'hub' && (
        <div className="pointer-events-none absolute bottom-[1em] left-1/2 w-max -translate-x-1/2 text-[0.85em] text-[#a9a3b8]">
          Move A/D · Jump Space · Interact E · Dig J or click · Build K
        </div>
      )}
    </>
  );
}

/** Gives the keyboard straight back to the game after a click. */
function Corner({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button className="cursor-pointer border-0 bg-transparent p-0 hover:text-[#f8c86c]" onClick={(e) => { onClick(); e.currentTarget.blur(); }}>{label}</button>
  );
}
