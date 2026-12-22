import { useState } from 'react';
import type { Mode } from '../game/climb';
import type { Engine } from '../game/engine';
import type { RoomId } from '../game/types';
import { Pips } from './bits';
import { ClimbStart } from './ClimbStart';
import { ModePill } from './ModePill';
import { Panel } from './Panel';

const FLOORS: { id: RoomId; label: string }[] = [
  { id: 'deadline', label: '3 · Deadline Shaft' },
  { id: 'unread', label: '2 · Unread District' },
  { id: 'messy', label: '1 · Messy Floor' },
  { id: 'hub', label: 'B · Bedroom' },
];

interface Props {
  game: Engine;
  onTravel: (id: RoomId) => void;
  onClimb: (mode: Mode, fresh?: boolean) => void;
  onClose: () => void;
}

export function Elevator({ game, onTravel, onClimb, onClose }: Props) {
  const [mode, setMode] = useState<Mode>('story');
  const { lanterns, lanternTotal } = game.lanternCount(), here = game.room.id;

  const stop = (id: RoomId, label: string, state = '', accent?: string) => {
    const open = game.unlocked(id), note = here === id ? 'here' : open ? state : 'locked';
    return (
      <button key={id} className="px-btn flex items-center justify-between gap-[1em] text-left" style={{ borderColor: accent }}
        disabled={!open || here === id} onClick={() => onTravel(id)}>
        <span>{label}</span>
        <span className="flex shrink-0 items-center gap-[0.8em] text-[0.9em]">{note}{open && <Pips lit={game.lanternsOf(id)} />}</span>
      </button>
    );
  };

  return (
    <Panel title="Elevator" onClose={onClose}>
      {mode === 'story' ? (
        <>
          {game.climb && <p className="m-0 text-[0.9em] text-[#a9a3b8]">{game.climb.mode === 'endless' ? 'Stepping out pauses this climb. It keeps your floor.' : 'Stepping out ends this run. You can start it again any time today.'}</p>}
          {FLOORS.map((f) => stop(f.id, f.label))}
          {game.pins.map((p) => stop(p.id, `PINNED: ${p.spec.roomTitle}`, p.cleared ? 'cleared' : '', p.spec.accentHex))}
          <p className="m-0 text-center text-[#ffd27a]">Lanterns: {lanterns}/{lanternTotal}</p>
        </>
      ) : <ClimbStart mode={mode} records={game.records} onStart={(fresh) => onClimb(mode, fresh)} />}
      <ModePill mode={mode} onChange={setMode} />
    </Panel>
  );
}
