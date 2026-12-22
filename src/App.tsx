import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
import { Feed } from './Feed';
import { Minimap, objective } from './Minimap';
import { CodexDrawer, Overlay } from './Screens';
import type { Play } from './game/meta';
import { audio } from './game/audio';
import { Engine } from './game/engine';
import { createRenderer } from './game/renderer';

export default function App() {
  const ref = useRef<HTMLCanvasElement>(null);
  const [engine] = useState(() => new Engine());
  const paused = useRef(false);
  const codexRef = useRef(false);
  const [codex, setCodex] = useState(false);
  const [feed, setFeed] = useState(false);
  const [isPaused, setPaused] = useState(false);
  const [muted, setMuted] = useState(false);
  const [whisperOn, setWhisperOn] = useState(true);
  const snap = () => { const s = engine.state; return { status: s.status, oil: s.tel.oil, lit: s.world.beacons.filter(b => b.lit).length, night: s.night, wicks: s.player.wicks, charges: s.charges, mode: s.ai.behaviorMode, whisper: s.whisper, id: s.whisperId, time: s.tel.time, max: s.mods.oilMax, offer: s.offer, pending: s.pending, tip: s.tip }; };
  const [hud, setHud] = useState(snap);
  const pause = (v: boolean) => { paused.current = v; setPaused(v); if (v) audio.setDread(0); };
  const openCodex = (v: boolean) => { codexRef.current = v; setCodex(v); pause(v); };
  const start = (p: Play) => { audio.unlock(); openCodex(false); engine.start(p); setHud(snap()); (document.activeElement as HTMLElement)?.blur(); };

  useEffect(() => { setWhisperOn(true); const t = setTimeout(() => setWhisperOn(false), 4500); return () => clearTimeout(t); }, [hud.id, hud.status]);

  useEffect(() => {
    const canvas = ref.current!, r = createRenderer(canvas), keys = new Set<string>();
    let touch: { x: number; y: number; dx: number; dy: number } | null = null;
    let raf = 0, last = performance.now(), hudT = 0;
    const loop = (now: number) => {
      const dt = (now - last) / 1000; last = now;
      const i = engine.input, has = (...c: string[]) => +c.some(k => keys.has(k));
      i.x = has('KeyD', 'ArrowRight') - has('KeyA', 'ArrowLeft'); i.y = has('KeyS', 'ArrowDown') - has('KeyW', 'ArrowUp');
      i.sprint = !!has('ShiftLeft', 'ShiftRight');
      if (touch) { const l = Math.hypot(touch.dx, touch.dy); if (l > 10) { i.x = touch.dx / l; i.y = touch.dy / l; i.sprint = l > 90; } }
      if (!paused.current) engine.advance(dt);
      r.draw(engine.state, i);
      if ((hudT += dt) > 0.1) { hudT = 0; setHud(snap()); }
      raf = requestAnimationFrame(loop);
    };
    const down = (e: KeyboardEvent) => {
      if (codexRef.current) { if (e.code === 'Escape') openCodex(false); return; }
      const st = engine.state.status;
      if (e.code === 'KeyR' && !e.repeat && !e.ctrlKey && !e.metaKey && (st === 'won' || st === 'lost')) start(engine.state.play);
      if (st !== 'playing') return;
      if (e.code === 'Tab') { e.preventDefault(); if (!e.repeat) setFeed(v => !v); return; }
      if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
      keys.add(e.code);
      if (e.repeat) return;
      if (e.code === 'Digit1' || e.code === 'Numpad1') engine.pick(0);
      if (e.code === 'Digit2' || e.code === 'Numpad2') engine.pick(1);
      if (engine.state.offer) return;
      if (e.code === 'KeyF') engine.input.flare = true;
      if (e.code === 'Space') engine.input.toss = true;
      if (e.code === 'KeyE') engine.input.interact = true;
      if (e.code === 'Escape' || e.code === 'KeyP') pause(!paused.current);
    };
    const up = (e: KeyboardEvent) => keys.delete(e.code);
    const blur = () => { keys.clear(); touch = null; };
    const menu = (e: Event) => e.preventDefault();
    canvas.addEventListener('contextmenu', menu);
    const pd = (e: PointerEvent) => { audio.unlock(); if (e.button === 2) { if (engine.state.status === 'playing' && !paused.current) engine.input.flare = true; return; } if (e.pointerType === 'touch') touch = { x: e.clientX, y: e.clientY, dx: 0, dy: 0 }; };
    const pm = (e: PointerEvent) => {
      if (e.pointerType === 'touch') { if (touch) { touch.dx = e.clientX - touch.x; touch.dy = e.clientY - touch.y; } }
      else engine.input.aim = r.toWorld(e.clientX, e.clientY);
    };
    const pu = () => { touch = null; };
    addEventListener('keydown', down); addEventListener('keyup', up); addEventListener('blur', blur); addEventListener('resize', r.resize);
    canvas.addEventListener('pointerdown', pd); addEventListener('pointermove', pm); addEventListener('pointerup', pu); addEventListener('pointercancel', pu);
    raf = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(raf); canvas.removeEventListener('contextmenu', menu); removeEventListener('keydown', down); removeEventListener('keyup', up); removeEventListener('blur', blur); removeEventListener('resize', r.resize);
      canvas.removeEventListener('pointerdown', pd); removeEventListener('pointermove', pm); removeEventListener('pointerup', pu); removeEventListener('pointercancel', pu); };
  }, [engine]);

  const playing = hud.status === 'playing';
  const panel = 'rounded-md bg-[#0d1522]/70 px-3 py-2 text-sm';
  const btn = 'cursor-pointer rounded-md border border-[#f6b756]/50 bg-[#0d1522]/70 px-4 py-2 hover:bg-[#f6b756]/15';
  const touchToss = () => { const s = engine.state, h = s.hollow, p = s.player, l = Math.hypot(p.x - h.x, p.y - h.y) || 1;
    engine.input.aim = { x: p.x + ((p.x - h.x) / l) * 220, y: p.y + ((p.y - h.y) / l) * 220 }; engine.input.toss = true; };
  return (
    <main className="relative h-full select-none">
      <canvas ref={ref} />
      {playing && <>
        <Feed s={engine.state} open={feed} toggle={() => setFeed(v => !v)} />
        <Minimap s={engine.state} />
        <p className="pointer-events-none absolute left-3 top-20 max-w-[60%] rounded-md border-l-2 border-[#f6b756] bg-[#0d1522]/80 px-3 py-1 text-sm">{objective(engine.state)}
          <span className="block text-xs opacity-70">{engine.state.flareCd > 0 ? 'Flare cooling' : hud.oil < hud.max * 0.2 ? 'Too little oil to flare' : 'F: flare'}{engine.state.player.hidden ? ', hidden in reeds' : ''}</span></p>
        <div className={`absolute left-3 top-3 ${panel}`}>
          <div className="flex items-center gap-2">Oil
            <div className="h-1.5 w-28 rounded bg-white/10"><div className="h-full rounded bg-[#f6b756]" style={{ width: `${(hud.oil / hud.max) * 100}%` }} /></div>
          </div>
          <div>Night {hud.night}, beacons {hud.lit}/5, wicks {hud.wicks}, chimes {hud.charges}</div>
        </div>
        <div className={`absolute right-3 top-3 flex items-center gap-3 ${panel}`}>
          <span className="text-[#72f0e0]">{hud.mode.replace('_', ' ')}</span>
          <button className="cursor-pointer" onClick={e => { audio.setMuted(!muted); setMuted(!muted); e.currentTarget.blur(); }}>{muted ? 'Unmute' : 'Mute'}</button>
          <button className="cursor-pointer" onClick={() => openCodex(true)}>Codex</button>
          <button className="cursor-pointer" onClick={e => { pause(!isPaused); e.currentTarget.blur(); }}>{isPaused ? 'Resume' : 'Pause'}</button>
        </div>
        {hud.pending > 0 && <p className="pointer-events-none absolute right-3 top-28 animate-pulse text-xs italic">◌ The mist shifts...</p>}
        {hud.offer && <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 overflow-y-auto bg-[#0d1522]/80 p-4">
          <h2 className="text-2xl">Choose a relic</h2>
          <p className="max-w-md text-center text-sm italic text-[#72f0e0]">{hud.tip}</p>
          <div className="flex flex-col gap-3 sm:flex-row">
            {hud.offer.map((r, i) => <button key={r.id} className={`${btn} w-64 text-left`} onClick={() => engine.pick(i)}>
              <span className="block text-lg">{i + 1}. {r.name}</span>
              <span className="block text-sm">{r.boonText}</span>
              <span className="block text-sm text-[#72f0e0]">{r.curseText}</span>
              <span className="mt-2 block text-xs opacity-70">Oil {r.statMods.oilMaxDelta >= 0 ? '+' : ''}{Math.round(r.statMods.oilMaxDelta)}, light ×{r.statMods.lightRadiusMult.toFixed(2)}, speed ×{r.statMods.moveSpeedMult.toFixed(2)}, chimes {r.statMods.decoyChargesDelta}, draw ×{r.statMods.hollowDrawMult.toFixed(2)}</span>
            </button>)}
          </div>
        </div>}
        <div className="absolute bottom-40 right-3 hidden gap-3 pointer-coarse:flex">
          <button className={btn} onClick={() => (engine.input.interact = true)}>Light</button>
          <button className={btn} onClick={touchToss}>Chime</button>
          <button className={btn} onClick={() => (engine.input.flare = true)}>Flare</button>
        </div>
      </>}
      <AnimatePresence>
        {playing && whisperOn && <motion.p key={hud.id} initial={{ opacity: 0 }} animate={{ opacity: 0.9 }} exit={{ opacity: 0 }} transition={{ duration: 1 }}
          className="pointer-events-none absolute left-3 bottom-4 w-fit max-w-[50%] sm:inset-x-0 sm:mx-auto sm:max-w-md rounded bg-[#0d1522]/60 px-4 py-1 text-center italic">{hud.whisper}</motion.p>}
      </AnimatePresence>
      {!playing && !codex && <Overlay key={hud.status} engine={engine} begin={start} openCodex={() => openCodex(true)}
        toTitle={() => { engine.state.status = 'title'; setHud(snap()); }} />}
      {codex && <CodexDrawer close={() => openCodex(false)} />}
    </main>
  );
}
