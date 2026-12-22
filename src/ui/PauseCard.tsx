import type { Settings } from '../game/save';
import { ConfirmButton, Key } from './bits';
import { Panel } from './Panel';

const CONTROLS: [string[], string][] = [
  [['A', 'D'], 'Move'], [['Space'], 'Jump'],
  [['E'], 'Interact'], [['M'], 'Mute pulse'],
  [['J'], 'Dig or swat'], [['K'], 'Place block'],
  [['S'], 'Aim down'], [['R'], 'Checkpoint'],
  [['Tab'], 'AI Log'], [['Esc'], 'Pause, close'],
];

interface Props {
  settings: Settings;
  onConfigure: (patch: Partial<Settings>) => void;
  /** Absent in the bedroom, where there is nowhere to go back to. */
  onHome?: () => void;
  onReset: () => void;
  onClose: () => void;
}

export function PauseCard({ settings, onConfigure, onHome, onReset, onClose }: Props) {
  return (
    <Panel title="Paused" onClose={onClose}>
      <dl className="m-0 grid grid-cols-2 gap-x-[1.2em] gap-y-[0.35em]">
        {CONTROLS.map(([keys, what]) => (
          <div key={what} className="flex items-center gap-[0.6em]">
            <dt className="flex w-[4.6em] shrink-0 justify-end gap-[0.2em]">{keys.map((k) => <Key key={k}>{k}</Key>)}</dt>
            <dd className="m-0 text-[0.9em] text-[#c8c2d6]">{what}</dd>
          </div>
        ))}
      </dl>
      <p className="m-0 text-[0.85em] text-[#a9a3b8]">Arrow keys work too. Hold S while digging or placing. On a mouse, left-click digs and right-click places.</p>
      <div className="grid grid-cols-2 gap-[0.6em]">
        <Toggle name="Sound" on={!settings.muted} onChange={(on) => onConfigure({ muted: !on })} />
        <Toggle name="Best ghost" on={settings.ghost} onChange={(on) => onConfigure({ ghost: on })} />
      </div>
      <div className="flex gap-[0.6em]">
        <button className="px-btn flex-1" autoFocus onClick={onClose}>Resume</button>
        {onHome && <button className="px-btn flex-1" onClick={onHome}>Back to the bedroom</button>}
      </div>
      <ConfirmButton quiet label="Reset save" question="Clear all progress, records and ghosts?" confirm="Yes, clear it" onConfirm={onReset} />
    </Panel>
  );
}

function Toggle({ name, on, onChange }: { name: string; on: boolean; onChange: (on: boolean) => void }) {
  return (
    <button role="switch" aria-checked={on} className="px-btn flex justify-between" onClick={() => onChange(!on)}>
      <span>{name}</span><span className={on ? 'text-[#6fcf8a]' : 'text-[#a9a3b8]'}>{on ? 'On' : 'Off'}</span>
    </button>
  );
}
