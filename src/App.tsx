import { AnimatePresence, motion } from 'framer-motion';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { DailyResult, Mode } from './game/climb';
import { DirectorBridge } from './game/directorBridge';
import { DirectorClient } from './game/directorClient';
import { Engine, type HudState } from './game/engine';
import { isTyping } from './game/input';
import { startLoop } from './game/loop';
import { Renderer } from './game/renderer';
import type { Settings } from './game/save';
import type { SpiritScript } from './game/spirits';
import { VIEW_H, VIEW_W, type FloorId, type PinnedWorry, type RoomId } from './game/types';
import { AiLog } from './ui/AiLog';
import { CareNote } from './ui/CareNote';
import { DailyCard, PausedCard } from './ui/ClimbCards';
import { Elevator } from './ui/Elevator';
import { Hud } from './ui/Hud';
import { Morning } from './ui/Morning';
import { Panel } from './ui/Panel';
import { PauseCard } from './ui/PauseCard';
import { SpiritBubble } from './ui/SpiritBubble';
import { Title } from './ui/Title';
import { useScale } from './ui/useScale';
import { WorryBoard } from './ui/WorryBoard';

/** Full panels pause the simulation. The spirit's bubble is not one of them. */
type Modal =
  | { type: 'elevator' | 'worry' | 'pause' | 'morning' | 'overwhelmed' }
  | { type: 'smallWin'; pin: PinnedWorry }
  | { type: 'daily'; result: DailyResult; best: DailyResult }
  | null;

interface Session { game: Engine; client: DirectorClient; bridge: DirectorBridge }

/** Walking this far from a spirit (canvas px) ends the conversation. */
const TALK_RANGE = 90;
const BUBBLE_EM = 33;
const DRAWER_EM = 28;

const NEW_UPGRADE: Record<FloorId, string> = {
  1: 'Floor 1 cleared: a warm lamp and a plant.',
  2: 'Floor 2 cleared: quiet phone, lo-fi radio.',
  3: 'Floor 3 cleared: it is getting light outside.',
};

/** Keeps the bubble above the spirit, inside the frame and clear of an open AI Log. */
function placeBubble(el: HTMLDivElement, at: { x: number; y: number }) {
  const frame = el.parentElement!, em = parseFloat(getComputedStyle(frame).fontSize), unit = frame.clientWidth / VIEW_W;
  const width = BUBBLE_EM * em, x = at.x * unit;
  const room = frame.clientWidth - (frame.dataset.drawer === 'open' ? DRAWER_EM * em * 0.88 : 0);
  const left = Math.max(em, Math.min(x - width / 2, room - width - em));
  const top = Math.max(em * 4, at.y * unit - el.offsetHeight - em);
  el.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
  el.style.setProperty('--tail', `${Math.max(1.5 * em, Math.min(width - 1.5 * em, x - left))}px`);
}

export default function App() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const bubble = useRef<HTMLDivElement>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [hud, setHud] = useState<HudState | null>(null);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [started, setStarted] = useState(false);
  const [modal, setModal] = useState<Modal>(null);
  const [spirit, setSpirit] = useState<SpiritScript | null>(null);
  const [drawer, setDrawer] = useState(false);
  const [toast, setToast] = useState<{ id: number; text: string } | null>(null);
  const scale = useScale();

  useEffect(() => {
    const game = new Engine();
    const client = new DirectorClient();
    const bridge = new DirectorBridge(game, client);
    setSession({ game, client, bridge });
    setSettings(game.settings);
    const renderer = new Renderer(canvas.current!);
    const detach = game.attach(canvas.current!);
    let toastId = 0;
    game.onEvent = (e) => {
      const say = (text: string) => setToast({ id: ++toastId, text });
      switch (e.type) {
        case 'toast': say(e.text); break;
        case 'elevator': setModal({ type: 'elevator' }); break;
        case 'worry': setModal({ type: 'worry' }); break;
        case 'openWindow': setModal({ type: 'morning' }); break;
        case 'overwhelmed': setSpirit(null); setModal({ type: 'overwhelmed' }); break;
        case 'talk': game.talk = 'waiting'; setSpirit(game.room.spirit ?? null); break;
        case 'transition': setSpirit(null); void bridge.enteredRoom(e.to); break;
        case 'dailyDone': setSpirit(null); setModal({ type: 'daily', result: e.result, best: e.best }); break;
        case 'worryCleared':
          setSpirit(null);
          setModal({ type: 'smallWin', pin: e.pin });
          void bridge.finishedFloor('worry');
          break;
        case 'cleared': {
          setSpirit(null);
          void bridge.finishedFloor(e.floor);
          const { lanterns, lanternTotal } = game.lanternCount();
          say(e.first ? NEW_UPGRADE[e.floor] : `Home again. Lanterns ${lanterns}/${lanternTotal}.`);
          break;
        }
      }
    };
    const endTalk = () => { game.talk = null; setSpirit(null); };
    let hudKey = '';
    const stop = startLoop((dt) => {
      game.update(dt);
      renderer.draw(game, dt);
      if (game.talk) {
        const at = game.spiritAnchor();
        if (at.distance > TALK_RANGE) endTalk();
        else if (bubble.current) placeBubble(bubble.current, at);
      }
      const next = game.hud(), key = JSON.stringify(next);
      if (key !== hudKey) { hudKey = key; setHud(next); }
    }, () => {
      game.travel('hub');
      setToast({ id: ++toastId, text: 'Something slipped, so you are back in the bedroom.' });
    });
    if (location.search.includes('debug')) (window as unknown as { game: Engine }).game = game;
    return () => {
      stop();
      detach();
      game.audio.dispose();
    };
  }, []);

  // The simulation pauses whenever the title or a modal is up.
  useEffect(() => {
    if (session) session.game.paused = !started || modal !== null;
  }, [session, started, modal]);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(t);
  }, [toast]);

  const closeBubble = useCallback(() => {
    if (session) session.game.talk = null;
    setSpirit(null);
  }, [session]);
  const answerSpirit = useCallback((text: string) => session!.bridge.answerSpirit(text), [session]);

  const close = useCallback(() => {
    if (session) session.game.morning = null;
    setModal(null);
  }, [session]);
  const travel = useCallback((id: RoomId) => { session!.game.travel(id); close(); }, [session, close]);
  /** What Esc and the corner button do: resting from an endless climb also means walking home. */
  const dismiss = useCallback(() => {
    if (modal?.type === 'overwhelmed') travel('hub'); else close();
  }, [modal, travel, close]);

  useEffect(() => {
    if (!started) return;
    const key = (e: KeyboardEvent) => {
      if (e.code === 'Tab' && !modal && !isTyping(e.target)) { e.preventDefault(); setDrawer((d) => !d); }
      if (e.code !== 'Escape') return;
      if (modal) dismiss();
      else if (spirit) closeBubble();
      else if (drawer) setDrawer(false);
      else setModal({ type: 'pause' });
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [started, modal, spirit, drawer, dismiss, closeBubble]);

  const climb = (mode: Mode, fresh = false) => {
    const { game } = session!;
    close();
    if (mode === 'daily') game.startDaily();
    else if (mode === 'endless') game.startEndless(fresh);
    else if (fresh) game.resetStory();
  };
  const play = (mode: Mode, fresh = false) => {
    session!.game.audio.unlock();
    session!.game.refreshAudio();
    setStarted(true);
    climb(mode, fresh);
    (document.activeElement as HTMLElement | null)?.blur();
  };
  const configure = (patch: Partial<Settings>) => {
    session!.game.audio.unlock();
    setSettings(session!.game.configure(patch));
  };
  const resetSave = () => {
    session!.game.resetAll();
    session!.client.forget();
    close();
    setToast({ id: Date.now(), text: 'All clear. A fresh start.' });
  };

  const width = Math.floor(VIEW_W * scale), height = Math.floor(VIEW_H * scale);
  const fontSize = Math.max(10, 5.5 * Math.max(0.75, scale));
  const game = session?.game;

  // Keep the hero and the way ahead in view beside the open AI Log.
  useEffect(() => {
    if (game) game.covered = drawer ? Math.min(VIEW_W / 2, (DRAWER_EM * 0.88 * fontSize) / scale) : 0;
  }, [game, drawer, fontSize, scale]);

  return (
    <div className="flex h-full w-full items-center justify-center">
      <div className="relative shrink-0 overflow-hidden" data-drawer={drawer ? 'open' : 'closed'}
        style={{ width, height, fontSize }}>
        <canvas ref={canvas} style={{ width, height }} />

        {/* Nothing behind a panel can take the keyboard. */}
        <div className="contents" inert={modal !== null}>
          {started && hud && modal?.type !== 'morning' && <Hud hud={hud} onAI={() => setDrawer((d) => !d)} onMenu={() => setModal({ type: 'pause' })} />}
          {settings && modal?.type !== 'morning' && (
            <button className="px-btn absolute bottom-[1em] right-[1em] !px-[0.6em] !py-[0.2em]" onClick={(e) => { configure({ muted: !settings.muted }); e.currentTarget.blur(); }}>
              {settings.muted ? 'Sound off' : 'Sound on'}
            </button>
          )}
          <AnimatePresence>
            {!started && game && <Title key="title" game={game} onPlay={play} />}
            {started && toast && modal?.type !== 'morning' && (
              <motion.div key={toast.id} role="status" initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
                className="px-panel pointer-events-none absolute left-1/2 top-[4.2em] w-max max-w-[80%] -translate-x-1/2 px-[1em] py-[0.4em] text-center">
                {toast.text}
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {spirit && <SpiritBubble key={spirit.line} anchor={bubble} spirit={spirit} covered={modal !== null} onAnswer={answerSpirit} onClose={closeBubble} />}

        <div className="pointer-events-none absolute inset-0 z-20 overflow-hidden [&>*]:pointer-events-auto">
          <AnimatePresence>{drawer && started && session && <AiLog key="log" client={session.client} game={session.game} />}</AnimatePresence>
        </div>

        {game && modal?.type === 'elevator' && <Elevator game={game} onTravel={travel} onClimb={climb} onClose={close} />}
        {game && settings && modal?.type === 'pause' && (
          <PauseCard settings={settings} onConfigure={configure} onReset={resetSave} onClose={close}
            onHome={game.room.id === 'hub' ? undefined : () => travel('hub')} />
        )}
        {game && modal?.type === 'morning' && <Morning {...game.lanternCount()} onClose={close} />}
        {game?.climb && modal?.type === 'overwhelmed' && (
          <PausedCard summit={game.summit()} best={game.records.endless ?? game.summit()} onClose={dismiss}
            onRetry={() => { close(); game.retryFloor(); }} onFresh={() => climb('endless', true)} />
        )}
        {modal?.type === 'daily' && <DailyCard result={modal.result} best={modal.best} onAgain={() => climb('daily')} onClose={close} />}

        {modal?.type === 'worry' && session && (
          <WorryBoard onClose={close} onCompile={(text) => session.bridge.pinWorry(text)} onEnter={(pin) => travel(pin.id)} />
        )}

        {modal?.type === 'smallWin' && (
          <Panel title="Small win" onClose={close}>
            <p className="m-0">You walked all the way through "{modal.pin.spec.roomTitle}".</p>
            {modal.pin.spec.care ? <CareNote /> : (
              <>
                <p className="m-0 text-[#a9a3b8]">If you feel like it, the next small thing:</p>
                <p className="m-0 text-[1.15em] text-[#ffd27a]">{modal.pin.spec.smallWinText}</p>
              </>
            )}
            <button className="px-btn" autoFocus onClick={close}>Back to the bedroom</button>
          </Panel>
        )}
      </div>
    </div>
  );
}
