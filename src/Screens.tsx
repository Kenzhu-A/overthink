import { motion } from 'framer-motion';
import { useState } from 'react';
import type { Engine } from './game/engine';
import { liveStreak, loadCodex, MODES, score, shareText, today, type Play } from './game/meta';
const btn = 'cursor-pointer rounded-md border border-[#f6b756]/50 bg-[#0d1522]/75 px-4 py-2 hover:bg-[#f6b756]/15';

export function CodexDrawer({ close }: { close: () => void }) {
  const c = loadCodex();
  const list = (title: string, entries: Record<string, string>, goal: string) => <section>
    <h3 className="mt-4 text-lg">{title}: {Object.keys(entries).length}{goal}</h3>
    {Object.entries(entries).map(([k, v]) => <p key={k} className="text-sm"><b>{k}</b>. {v}</p>)}
  </section>;
  return <motion.aside initial={{ x: '100%' }} animate={{ x: 0 }} className="absolute inset-y-0 right-0 z-20 w-80 max-w-full overflow-y-auto bg-[#0d1522]/95 p-5">
    <button className={btn} onClick={close}>Close</button>
    <h2 className="mt-4 text-2xl">Lantern Codex</h2>
    <p className="text-sm">Best score {c.best}. Fastest clear {c.fastest ? `${c.fastest}s` : 'none yet'}. Longest streak {c.longest}. Mastery stamps {c.stamps}.</p>
    {list('Mutations witnessed', c.mutations, ' / 12+')}
    {list('Relics discovered', c.relics, '')}
  </motion.aside>;
}

export function Overlay({ engine, begin, toTitle, openCodex }: { engine: Engine; begin: (p: Play) => void; toTitle: () => void; openCodex: () => void }) {
  const s = engine.state, c = loadCodex(), over = s.status !== 'title';
  const [copied, setCopied] = useState('');
  const [log, setLog] = useState(false);
  const share = () => navigator.clipboard.writeText(shareText(s)).then(() => setCopied('Copied'), () => setCopied('Copy blocked, select the blocks above'));
  return <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="absolute inset-0 flex overflow-y-auto p-4 text-center">
    <div className="m-auto flex max-w-lg flex-col items-center gap-3">
      <h1 className="text-5xl tracking-[0.12em] sm:text-7xl">WICKWARD</h1>
      {!over ? <>
        <p className="italic">Five stones sleep on the lagoon. Wake them before your oil runs out.</p>
        {MODES.map(([id, name, note]) => <button key={id} className={`${btn} w-72`} onClick={() => begin(id)}>
          <span className="block text-lg">{name}{id === 'daily' && c.lastDaily === today() ? ' ✓' : ''}</span>
          <span className="block text-xs opacity-75">{note}</span>
          {id === 'daily' && <span className="block text-xs">Streak {liveStreak(c)}{c.dailyDate === today() ? `, best today ${c.dailyBest}s` : ''}</span>}
        </button>)}
        <p className="text-xs opacity-70">WASD or arrows move, Shift runs, Space tosses a chime, E lights, F or right-click flares. Light five stones, then return to the Ferry Gate. On touch, drag to move.</p>
      </> : <>
        <p className="italic">{s.status === 'won' ? 'The lagoon remembers its light.' : `The dark closes over you on night ${s.night}.`}</p>
        <p>Score {score(s)}. {s.tel.beaconsLit} stones in {Math.round(s.tel.time)}s, {s.tel.decoys} chimes, {s.tel.hits} hits, {s.relics} relics.</p>
        <pre className="select-text whitespace-pre-wrap text-sm">{shareText(s)}</pre>
        <div className="flex flex-wrap justify-center gap-2">
          <button className={btn} onClick={() => begin(s.play)}>One more run (R)</button>
          <button className={btn} onClick={share}>{copied || 'Copy result'}</button>
          <button className={btn} onClick={toTitle}>Change mode</button>
        </div>
        <button className={`${btn} text-sm`} aria-expanded={log} onClick={() => setLog(!log)}>AI Director Log ({s.log.length})</button>
        {log && <div className="w-full rounded-md bg-[#0d1522]/85 p-3 text-left text-sm">
          {s.log.length === 0 && <p>No adaptation arrived this run. Light a stone and survive a moment.</p>}
          {s.log.map((e, i) => <p key={i} className="mb-2"><span className="text-[#72f0e0]">{e.ai ? 'AI' : 'Offline rules'}, night {e.night}: {e.name}</span><br />Saw: {e.profile}.<br />Answered: {e.tag} ({e.mode.replace('_', ' ')}). {e.change}. {e.result}<br /><i>{e.reasoning}</i></p>)}
        </div>}
      </>}
      <button className="cursor-pointer text-sm underline" onClick={openCodex}>Lantern Codex</button>
    </div>
  </motion.div>;
}
