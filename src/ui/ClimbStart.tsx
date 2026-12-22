import { formatTime, lanternTally, utcDay, type Climb } from '../game/climb';
import type { Records } from '../game/save';

interface Props { mode: Climb['mode']; records: Records; onStart: (fresh?: boolean) => void }

/** What a replay mode offers right now, and the button to begin. Shared by the title and the elevator. */
export function ClimbStart({ mode, records, onStart }: Props) {
  return mode === 'daily' ? <Daily records={records} onStart={onStart} /> : <Endless records={records} onStart={onStart} />;
}

function Daily({ records, onStart }: Omit<Props, 'mode'>) {
  const today = utcDay(), best = records.daily?.date === today ? records.daily : null;
  return (
    <>
      <p className="m-0">
        Today's remix is {today}. {best
          ? <>Your best: <b className="text-[#ffd27a]">{formatTime(best.seconds, true)}</b>, {lanternTally(best.floors)} lanterns.</>
          : 'Three floors, the same for everyone. The next one arrives at 00:00 UTC.'}
      </p>
      <button className="px-btn" autoFocus onClick={() => onStart()}>{best ? 'Climb it again' : "Climb today's remix"}</button>
    </>
  );
}

function Endless({ records: { endless, paused }, onStart }: Omit<Props, 'mode'>) {
  const resume = paused && paused.floor > 1 ? paused.floor : null;
  return (
    <>
      <p className="m-0">
        {endless && endless.metres > 0
          ? <>Highest so far: <b className="text-[#ffd27a]">{endless.metres} m</b>, floor {endless.floor}, {endless.score} points.</>
          : 'Floors keep coming, and the sky slowly turns. Stop whenever you like; it keeps your place.'}
      </p>
      <div className="flex gap-[0.6em]">
        <button className="px-btn flex-1" autoFocus onClick={() => onStart()}>{resume ? `Continue from floor ${resume}` : 'Start climbing'}</button>
        {resume && <button className="px-btn" onClick={() => onStart(true)}>Fresh climb</button>}
      </div>
    </>
  );
}
