import { motion } from 'framer-motion';
import { useEffect, useState, useSyncExternalStore } from 'react';
import type { DirectorMeta, Telemetry } from '../game/aiContract';
import type { DirectorClient, LogEntry } from '../game/directorClient';
import type { Engine } from '../game/engine';

const PROVIDERS: Record<DirectorMeta['provider'], { name: string; color: string }> = {
  gemini: { name: 'Gemini', color: '#6de4ff' },
  groq: { name: 'Groq', color: '#ffb35c' },
  fallback: { name: 'Local Fallback', color: '#b9b2c9' },
};
const ACTIONS: Record<DirectorMeta['action'], string> = {
  spirit_react: 'Spirit reacts', world_tweak: 'World tweak', compile_worry: 'Worry compiled',
};
const TELEMETRY: [keyof Telemetry, string][] = [
  ['freezeSecondsOnGhost', 'Ghost freeze (s)'], ['pingsSwatted', 'PINGs swatted'], ['pingsMissed', 'PINGs missed'],
  ['clutterDug', 'Clutter dug'], ['blocksPlaced', 'Blocks placed'], ['valvesUsed', 'Valves hit'],
  ['lanternsLit', 'Lanterns lit'], ['heatResets', 'Heat resets'], ['elapsedSeconds', 'Time (s)'],
];
const clock = (at: number) => new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });

function Badge({ entry }: { entry: LogEntry }) {
  const p = PROVIDERS[entry.meta.provider];
  return (
    <span className="whitespace-nowrap">
      <b className="mr-[0.5em] px-[0.4em] text-[#10101c]" style={{ background: p.color }}>{p.name}</b>
      <span className="text-[#a9a3b8]">{entry.cached ? 'cached' : `${entry.meta.latencyMs} ms`}</span>
    </span>
  );
}

/** Polls a few times a second, so only this list re-renders while the game runs. */
function LiveTelemetry({ game }: { game: Engine }) {
  const [view, setView] = useState(() => ({ name: game.room.name, t: game.telemetrySnapshot() }));
  useEffect(() => {
    const timer = window.setInterval(() => setView({ name: game.room.name, t: game.telemetrySnapshot() }), 250);
    return () => window.clearInterval(timer);
  }, [game]);
  return (
    <section>
      <h3 className="px-log-title">{view.name}, live</h3>
      <dl className="m-0 grid grid-cols-2 gap-x-[1em]">
        {TELEMETRY.map(([key, name]) => (
          <div key={key} className="flex justify-between">
            <dt className="text-[#a9a3b8]">{name}</dt><dd className="m-0">{view.t[key]}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function Latest({ entry }: { entry: LogEntry }) {
  return (
    <section>
      <h3 className="px-log-title">Latest: {ACTIONS[entry.meta.action]}</h3>
      <p className="m-0"><b className="text-[#8d879a]">Asked </b>{entry.meta.inputSummary}</p>
      <pre className="my-[0.4em] overflow-x-auto whitespace-pre-wrap break-words bg-[#0a0a12] p-[0.5em] text-[0.92em] text-[#bdf4ff]">{JSON.stringify(entry.data, null, 1)}</pre>
      <p className="m-0"><b className="text-[#8d879a]">World </b><span className="text-[#ffd27a]">{entry.applied ?? 'Applying...'}</span></p>
    </section>
  );
}

export function AiLog({ client, game }: { client: DirectorClient; game: Engine }) {
  const log = useSyncExternalStore(client.subscribe, client.getLog);
  const latest = log.at(-1);
  return (
    <motion.aside aria-label="AI Log" initial={{ x: '100%' }} animate={{ x: 0 }} exit={{ x: '100%' }} transition={{ duration: 0.18, ease: 'easeOut' }}
      className="px-log absolute inset-y-0 right-0 z-20 flex w-[28em] flex-col gap-[0.9em] overflow-y-auto p-[1em] text-[0.88em]">
      <header className="flex flex-col gap-[0.3em]">
        <h2 className="m-0 text-[1.2em] text-[#6de4ff]">AI Log</h2>
        {latest ? <><Badge entry={latest} /><span className="text-[#a9a3b8]">{latest.meta.model}</span></>
          : <span className="text-[#a9a3b8]">No calls yet. Take the elevator, talk to a spirit, or pin a worry.</span>}
      </header>
      <LiveTelemetry game={game} />
      {latest && <Latest entry={latest} />}
      {log.length > 0 && (
        <section>
          <h3 className="px-log-title">This session, {log.length} {log.length === 1 ? 'call' : 'calls'}</h3>
          <ol className="m-0 flex list-none flex-col gap-[0.6em] p-0">
            {[...log].reverse().map((e) => (
              <li key={e.id} className="border-0 border-l-2 border-solid pl-[0.6em]" style={{ borderColor: PROVIDERS[e.meta.provider].color }}>
                <div className="flex justify-between gap-[0.5em]"><span>{ACTIONS[e.meta.action]}</span><time className="text-[#8d879a]">{clock(e.at)}</time></div>
                <Badge entry={e} />
                <div className="text-[#a9a3b8]">{e.meta.reasoning}</div>
                {e.applied && <div className="text-[#ffd27a]">{e.applied}</div>}
              </li>
            ))}
          </ol>
        </section>
      )}
    </motion.aside>
  );
}
