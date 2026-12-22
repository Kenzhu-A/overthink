import { cleanText } from './aiClamp';
import { emptyTelemetry, NEUTRAL_PRESSURE, type FloorKey, type PressureAdjust, type WorryRoomSpec } from './aiContract';
import { AudioEngine } from './audio';
import { DAILY_FLOORS, formatTime, newDaily, newEndless, summitOf, totalSeconds, type Climb, type DailyResult, type FloorResult, type Mode, type Summit } from './climb';
import { bypassProgress, findSpirit, openGate } from './gate';
import { ghostAt, PathRecorder, type GhostPose, type GhostTrack } from './ghost';
import { isTyping } from './input';
import { buildWorryRoom, loadRoom, STORY_LANTERNS, WINDOW_X, worryLanterns } from './levels';
import { isBlocking, isPlatform, makePlayer, stepPlayer, tileAt } from './physics';
import { buildRemix, climbRoomId } from './remix';
import { saves, type Ghosts, type Records, type Settings } from './save';
import {
  TILE, Tile, VIEW_H, VIEW_W,
  type Entity, type FloorId, type GameEvent, type MoveInput, type NoteKey, type Ping, type PinnedWorry, type Player, type Room,
  type RoomId, type SoundEvent, type Telemetry, type Theme, type Tool, type Upgrades, type Vec,
} from './types';

export const RANGE = 3;
const STEP = 1 / 60;
const MAX_SCRAP = 40;
const MUTE_CD = 6;
const FAST_MUTE_CD = 3.5;
const GHOST_HOLD = 1.8;
const PING_RESPAWN = 22;
const MAX_PINS = 4;
export const WHISPER_SECONDS = 6.5;
const FRESH_NOTE_SECONDS = 10;
/** Shorter visits say nothing about how someone plays. */
const MIN_RUN_SECONDS = 3;
/** Flow lost by a fall or by touching the heat in an endless climb. Elsewhere both are free. */
const SLIP_COST = 40;
export const CELEBRATION_SECONDS = 9;

/** Where each floor's bedroom upgrades stand, in hub pixels: the fireflies gather there. */
const UPGRADE_SPOTS: Record<FloorId, Vec[]> = {
  1: [{ x: 183, y: 186 }, { x: 106, y: 208 }], 2: [{ x: 129, y: 206 }, { x: 153, y: 199 }], 3: [{ x: WINDOW_X, y: 128 }],
};

export interface Particle { x: number; y: number; vx: number; vy: number; life: number; max: number; color: string; size: number; gravity: number }
export interface Badge { x: number; y: number; life: number; text: string }
export interface HudState {
  mode: Mode; roomId: RoomId; roomName: string;
  /** The daily clock or the endless height. Story Climb never shows one. */
  readout: string | null;
  scrap: number; lanterns: number; lanternTotal: number;
  /** This room's lanterns, lit or not. */
  here: boolean[];
  flow: number; mute: number; cleared: FloorId[]; tools: Tool[];
}
/** The spirit's transformation, played over tiles that are already in their final place. */
export interface Morph { kind: 'curl' | 'bridge'; t: number; from: Vec }
export interface FinishedRun { floor: FloorKey; telemetry: Telemetry }

const FLOOR_KEYS: Record<Theme, FloorKey> = { hub: 1, messy: 1, unread: 2, deadline: 3, worry: 'worry' };
/** What kind of floor this is to the AI Director; remixed floors count as the floor they remix. */
export const floorKeyOf = (r: Room): FloorKey => FLOOR_KEYS[r.theme];

export function upgradesFor(cleared: Set<FloorId>): Upgrades {
  return { lamp: cleared.has(1), plant: cleared.has(1), quietPhone: cleared.has(2), radio: cleared.has(2), window: cleared.has(3) };
}

export class Engine {
  audio = new AudioEngine();
  room!: Room;
  player!: Player;
  time = 0;
  paused = true;
  scrap = 8;
  flow = 100;
  muteCooldown = 0;
  pulse: { x: number; y: number; t: number } | null = null;
  lit = new Set<string>();
  cleared = new Set<FloorId>();
  checkpoint: Vec = { x: 0, y: 0 };
  heatY = 0;
  heatOn = false;
  private heatCool = 0;
  private rumbleTimer = 0;
  particles: Particle[] = [];
  badges: Badge[] = [];
  shake = 0;
  fade = 0;
  private hitstop = 0;
  private invuln = 0;
  private actionCd = 0;
  private tuftTimer = 0;
  /** Reset on every room change, so it always describes the current floor. */
  telemetry: Telemetry = emptyTelemetry();
  lastRun: FinishedRun | null = null;

  /* Everything the AI Director may touch. */
  pressure: PressureAdjust = NEUTRAL_PRESSURE;
  tools = new Set<Tool>();
  pins: PinnedWorry[] = [];
  notes: Partial<Record<NoteKey, string>> = {};
  /** A note that just arrived stays unfolded for a moment. */
  freshNote: { key: NoteKey; left: number } | null = null;
  whisper: { text: string; t: number } | null = null;
  morph: Morph | null = null;
  /**
   * A spirit's bubble is open, first waiting for the player's words and the answer to them.
   * Hazards hold still until it closes; the clock only until the spirit has answered.
   */
  talk: 'waiting' | 'answered' | null = null;

  /* Replay modes. `climb` is null in Story Climb. */
  climb: Climb | null = null;
  /** The story's scrap and tools, put aside while a climb hands out its own. */
  private stash: { scrap: number; tools: Set<Tool> } | null = null;
  private walked = new PathRecorder();
  private dailyTracks: GhostTrack[] = [];
  private stumbles = [0, 0, 0, 0];
  /** Furthest point reached between the entrance (0) and the exit (1). */
  private reach = 0;
  best: GhostTrack | null = null;
  records: Records = saves.records.read();
  settings: Settings = saves.settings.read();
  private ghosts: Ghosts = saves.ghosts.read();
  /** Fireflies around a bedroom upgrade that was just earned. */
  celebration: { spots: Vec[]; t: number } | null = null;
  /** Seconds since the morning window was opened, or null while looking at the room. */
  morning: number | null = null;

  keys = new Set<string>();
  private pressed = new Set<string>();
  private clicks: number[] = [];
  mouse: Vec = { x: 0, y: 0 };      // canvas pixels
  mouseSeen = -99;
  camera: Vec = { x: 0, y: 0 };
  /** Canvas pixels hidden on the right by the open AI Log. The camera frames what is left. */
  covered = 0;
  onEvent: (e: GameEvent) => void = () => {};

  constructor() {
    const save = saves.progress.read();
    this.cleared = new Set(save.cleared);
    this.lit = new Set(save.lanterns);
    this.scrap = Math.max(8, Math.min(MAX_SCRAP, save.scrap));
    this.tools = new Set(save.tools);
    this.notes = save.notes;
    this.pins = save.pins;
    this.audio.setMuted(this.settings.muted);
    this.enter('hub');
  }

  get upgrades() { return upgradesFor(this.cleared); }

  get muteSeconds() { return this.tools.has('fast_mute') ? FAST_MUTE_CD : MUTE_CD; }
  get ghostHold() { return GHOST_HOLD + this.pressure.ghostGraceDelta; }

  unlocked(id: RoomId) {
    return this.pins.some((p) => p.id === id) || id === 'hub' || id === 'messy' || (id === 'unread' && this.cleared.has(1)) || (id === 'deadline' && this.cleared.has(2));
  }

  get mode(): Mode { return this.climb?.mode ?? 'story'; }
  /** Anything worth a "Continue" on the title. */
  get hasProgress() { return this.cleared.size > 0 || this.lit.size > 0 || this.pins.length > 0; }

  configure(patch: Partial<Settings>): Settings {
    this.settings = { ...this.settings, ...patch };
    this.audio.setMuted(this.settings.muted);
    saves.settings.write(this.settings);
    return this.settings;
  }

  /** Starts the story over. Daily and endless records, and their ghosts, survive. */
  resetStory() {
    this.climb = this.stash = this.best = null;
    this.ghosts = { ...this.ghosts, story: {} };
    saves.ghosts.write(this.ghosts);
    this.cleared.clear();
    this.lit.clear();
    this.scrap = 8;
    this.tools.clear();
    this.notes = {};
    this.pins = [];
    this.enter('hub');
    this.lastRun = null;
  }

  /** Forgets everything except the sound and ghost switches. */
  resetAll() {
    this.resetStory();
    this.ghosts = { story: {}, daily: null };
    this.records = { daily: null, endless: null, paused: null };
    saves.ghosts.clear();
    saves.records.clear();
  }

  save() {
    const { scrap, tools } = this.stash ?? this;
    saves.progress.write({
      version: 1, cleared: [...this.cleared], lanterns: [...this.lit], scrap,
      tools: [...tools], notes: this.notes, pins: this.pins,
    });
  }

  private load(id: RoomId): Room {
    if (this.climb && id === climbRoomId(this.climb)) return buildRemix(this.climb);
    const pin = this.pins.find((p) => p.id === id);
    return pin ? buildWorryRoom(pin.id, pin.spec) : loadRoom(id);
  }

  private bestTrack({ floor }: Room): GhostTrack | null {
    const { climb, ghosts } = this;
    if (floor) return ghosts.story[floor] ?? null;
    return climb?.mode === 'daily' && ghosts.daily?.date === climb.seed ? ghosts.daily.tracks[climb.floor - 1] ?? null : null;
  }

  enter(id: RoomId) {
    if (this.room && this.room.id !== 'hub' && this.telemetry.elapsedSeconds >= MIN_RUN_SECONDS)
      this.lastRun = { floor: floorKeyOf(this.room), telemetry: this.telemetrySnapshot() };
    this.telemetry = emptyTelemetry();
    this.pressure = NEUTRAL_PRESSURE;
    this.whisper = null;
    this.morph = null;
    this.freshNote = null;
    this.talk = null;
    this.room = this.load(id);
    const r = this.room;
    for (const e of r.entities) if (e.kind === 'lantern' && this.lit.has(e.id)) e.active = true;
    if ((r.floor && this.cleared.has(r.floor)) || this.pins.some((p) => p.id === id && p.cleared)) openGate(r, 'aside');
    this.best = this.bestTrack(r);
    this.walked = new PathRecorder();
    this.stumbles = [0, 0, 0, 0];
    this.reach = 0;
    this.celebration = null;
    this.player = makePlayer(r.spawn.x, r.spawn.y);
    this.checkpoint = { ...r.spawn };
    this.heatOn = false;
    this.heatY = (r.h - 3) * TILE;
    this.heatCool = 0;
    this.particles = [];
    this.badges = [];
    this.flow = 100;
    this.fade = 1;
    this.snapCamera = true;
    this.save();
    this.refreshAudio();
  }
  snapCamera = true;

  travel(id: RoomId) {
    if (!this.unlocked(id)) return;
    this.leaveClimb();
    this.sound('ding');
    this.enter(id);
    this.onEvent({ type: 'transition', to: id });
  }

  /* ---------- replay modes ---------- */

  startDaily() { this.beginClimb(newDaily()); }
  /** Picks up the paused climb when there is one, unless a fresh start is asked for. */
  startEndless(fresh = false) { this.beginClimb((!fresh && this.records.paused) || newEndless()); }

  private beginClimb(climb: Climb) {
    this.leaveClimb();
    this.stash = { scrap: this.scrap, tools: this.tools };
    this.dailyTracks = [];
    this.sound('ding');
    this.enterClimbFloor(climb);
  }

  private enterClimbFloor(climb: Climb) {
    this.climb = climb;
    this.scrap = climb.scrap;
    this.tools = new Set(climb.tools);
    this.muteCooldown = 0;
    if (climb.mode === 'endless') this.keepRecords({ paused: climb });
    const id = climbRoomId(climb);
    this.enter(id);
    this.onEvent({ type: 'transition', to: id });
  }

  /** Same floor, same layout, same pockets as when it was first entered. */
  retryFloor() { if (this.climb) this.enterClimbFloor(this.climb); }

  /** Hands the story its own scrap and tools back. An endless climb stays paused where it is. */
  private leaveClimb() {
    if (!this.climb) return;
    if (this.climb.mode === 'endless') this.keepRecords({ endless: this.summit() });
    this.climb = null;
    if (this.stash) ({ scrap: this.scrap, tools: this.tools } = this.stash);
    this.stash = null;
  }

  /** Height and score of the endless climb right now. */
  summit(): Summit { return summitOf(this.climb!, this.reach, this.lanternsHere().filter(Boolean).length); }

  /** Best heights only ever go up, so a short climb never replaces a tall one. */
  private keepRecords(patch: Partial<Records>) {
    const { endless } = this.records, next = patch.endless;
    this.records = { ...this.records, ...patch, endless: next && (!endless || next.score > endless.score) ? next : endless };
    saves.records.write(this.records);
  }

  private floorResult(): FloorResult {
    const here = this.lanternsHere();
    return { seconds: this.walked.seconds, lanterns: here.filter(Boolean).length, lanternTotal: here.length, stumbles: this.stumbles };
  }

  private finishClimbFloor(climb: Climb) {
    const done = [...climb.done, this.floorResult()];
    if (climb.mode === 'daily') this.dailyTracks.push(this.walked.track());
    if (climb.mode === 'daily' && done.length >= DAILY_FLOORS) { this.finishDaily({ date: climb.seed, seconds: totalSeconds(done), floors: done }); return; }
    if (climb.mode === 'endless') this.keepRecords({ endless: summitOf({ ...climb, floor: climb.floor + 1, done }) });
    this.enterClimbFloor({ ...climb, floor: climb.floor + 1, scrap: this.scrap, tools: [...this.tools], done });
  }

  private finishDaily(result: DailyResult) {
    const old = this.records.daily;
    const best = old?.date === result.date && old.seconds <= result.seconds ? old : result;
    if (best === result) {
      this.keepRecords({ daily: result });
      this.ghosts = { ...this.ghosts, daily: { date: result.date, tracks: this.dailyTracks } };
      saves.ghosts.write(this.ghosts);
    }
    this.leaveClimb();
    this.enter('hub');
    this.onEvent({ type: 'dailyDone', result, best });
  }

  private keepStoryGhost(floor: FloorId) {
    const track = this.walked.track(), old = this.ghosts.story[floor];
    if (track.seconds < MIN_RUN_SECONDS || (old && old.seconds <= track.seconds)) return;
    this.ghosts = { ...this.ghosts, story: { ...this.ghosts.story, [floor]: track } };
    saves.ghosts.write(this.ghosts);
  }

  /** The best run's position at this moment of the current one. */
  ghostPose(): GhostPose | null {
    return this.best && this.settings.ghost ? ghostAt(this.best, this.walked.seconds) : null;
  }

  refreshAudio() { this.audio.setProgress(this.lit.size, this.upgrades, this.room.id === 'hub'); }

  sound(type: SoundEvent) {
    this.audio.play(type);
    this.onEvent({ type });
  }
  private toast(text: string) { this.onEvent({ type: 'toast', text }); }

  hud(): HudState {
    return {
      mode: this.mode, roomId: this.room.id, roomName: this.room.name, readout: this.readout(), scrap: this.scrap,
      ...this.lanternCount(), here: this.lanternsHere(),
      flow: Math.round(this.flow / 5) * 5, mute: Math.ceil((this.muteCooldown / this.muteSeconds) * 20) / 20, cleared: [...this.cleared], tools: [...this.tools],
    };
  }

  private readout(): string | null {
    if (!this.climb) return null;
    if (this.climb.mode === 'daily') return formatTime(totalSeconds(this.climb.done) + this.walked.seconds);
    const { metres, score } = this.summit();
    return `${metres} m · ${score} pts`;
  }

  private lanternsHere() { return this.room.entities.filter((e) => e.kind === 'lantern').map((e) => !!e.active); }

  /**
   * Every small win of the story: six on the floors, two more in each pinned worry.
   * A lantern lit in a room that has since been unpinned still counts.
   */
  lanternCount() {
    const all = new Set([...Object.values(STORY_LANTERNS).flat(), ...this.pins.flatMap((p) => worryLanterns(p.id)), ...this.lit]);
    return { lanterns: this.lit.size, lanternTotal: all.size };
  }
  /** Lit or unlit, for one room on the elevator's list. */
  lanternsOf(id: RoomId): boolean[] {
    return (STORY_LANTERNS[id] ?? (id === 'hub' ? [] : worryLanterns(id))).map((lantern) => this.lit.has(lantern));
  }

  /* ---------- what the AI Director reads and writes ---------- */

  telemetrySnapshot(): Telemetry {
    const t = this.telemetry;
    return { ...t, freezeSecondsOnGhost: Math.round(t.freezeSecondsOnGhost * 10) / 10, elapsedSeconds: Math.round(t.elapsedSeconds) };
  }

  /** Pins a compiled worry to the board and the elevator, replacing the oldest when full. */
  pinWorry(id: PinnedWorry['id'], spec: WorryRoomSpec): PinnedWorry {
    const pin: PinnedWorry = { id, spec, cleared: false };
    this.pins = [...this.pins.filter((p) => p.id !== id), pin].slice(-MAX_PINS);
    this.save();
    return pin;
  }

  leaveNote(key: NoteKey, text: string) {
    this.notes = { ...this.notes, [key]: cleanText(text) };
    if (this.room.id === 'hub') this.freshNote = { key, left: FRESH_NOTE_SECONDS };
    this.save();
  }

  showWhisper(text: string) { this.whisper = { text: cleanText(text), t: 0 }; }
  /** Tools last for good in the story, and until the end of a climb otherwise. */
  get toolLifetime() { return this.climb ? 'until this climb ends' : 'kept for good'; }
  addScrap(n: number) { this.scrap = Math.min(MAX_SCRAP, this.scrap + n); }

  pushHeat(tiles: number, calmSeconds: number) {
    this.heatY = Math.min((this.room.h - 1) * TILE, this.heatY + tiles * TILE);
    this.heatCool = Math.max(this.heatCool, calmSeconds);
  }

  /** If a block just became solid around the player, set them on top of it. */
  liftOutOf(cell: Vec) {
    const p = this.player, x = cell.x * TILE, y = cell.y * TILE;
    if (p.x < x + TILE && p.x + p.w > x && p.y < y + TILE && p.y + p.h > y) { p.y = y - p.h; p.vy = 0; }
  }

  /** Where the spirit (or the gate it became) sits on the 480x270 canvas. */
  spiritAnchor(): Vec & { distance: number } {
    const spirit = findSpirit(this.room), gate = this.room.gate;
    const at = spirit ?? { x: (gate?.x ?? 0) * TILE + 8, y: (gate?.floorRow ?? 0) * TILE };
    const clamp = (v: number, max: number) => Math.max(0, Math.min(max, v));
    return {
      x: clamp(at.x - this.camera.x, VIEW_W), y: clamp(at.y - 26 - this.camera.y, VIEW_H),
      distance: Math.hypot(at.x - this.player.x - 5, at.y - this.player.y - 14),
    };
  }

  /* ---------- input ---------- */

  attach(canvas: HTMLCanvasElement) {
    const down = (e: KeyboardEvent) => {
      if (this.paused || isTyping(e.target)) return;
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
      if (e.repeat || e.ctrlKey || e.metaKey) return;
      this.audio.unlock();
      this.keys.add(e.code);
      this.pressed.add(e.code);
    };
    const up = (e: KeyboardEvent) => this.keys.delete(e.code);
    const blur = () => this.keys.clear();
    const visibility = () => this.audio.rest(document.hidden);
    // A key still held when a text field takes over must not keep the player walking.
    const focus = (e: FocusEvent) => { if (isTyping(e.target)) this.keys.clear(); };
    const move = (e: MouseEvent) => {
      const r = canvas.getBoundingClientRect();
      this.mouse = { x: ((e.clientX - r.left) / r.width) * canvas.width, y: ((e.clientY - r.top) / r.height) * canvas.height };
      this.mouseSeen = this.time;
    };
    const click = (e: MouseEvent) => {
      if (this.paused) return;
      e.preventDefault();
      move(e);
      this.audio.unlock();
      this.clicks.push(e.button);
    };
    const menu = (e: Event) => e.preventDefault();
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', blur);
    document.addEventListener('visibilitychange', visibility);
    window.addEventListener('focusin', focus);
    canvas.addEventListener('mousemove', move);
    canvas.addEventListener('mousedown', click);
    canvas.addEventListener('contextmenu', menu);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', blur);
      document.removeEventListener('visibilitychange', visibility);
      window.removeEventListener('focusin', focus);
      canvas.removeEventListener('mousemove', move);
      canvas.removeEventListener('mousedown', click);
      canvas.removeEventListener('contextmenu', menu);
    };
  }

  /* ---------- aiming / building ---------- */

  private playerCell() {
    const p = this.player;
    return { x: Math.floor((p.x + p.w / 2) / TILE), y: Math.floor((p.y + p.h - 1) / TILE) };
  }
  mouseRecent() { return this.time - this.mouseSeen < 3; }

  private mouseCell(): Vec {
    const c = this.playerCell();
    const clamp = (v: number, a: number) => Math.max(a - RANGE, Math.min(a + RANGE, v));
    return { x: clamp(Math.floor((this.mouse.x + this.camera.x) / TILE), c.x), y: clamp(Math.floor((this.mouse.y + this.camera.y) / TILE), c.y) };
  }

  canPlace(x: number, y: number) {
    const r = this.room, p = this.player, c = this.playerCell();
    if (x < 1 || y < 1 || x >= r.w - 1 || y >= r.h) return false;
    if (Math.abs(x - c.x) > RANGE || Math.abs(y - c.y) > RANGE) return false;
    if (tileAt(r, x, y) !== Tile.Empty) return false;
    if (p.x < (x + 1) * TILE && p.x + p.w > x * TILE && p.y < (y + 1) * TILE && p.y + p.h > y * TILE) return false;
    if (r.ghosts.some((g) => g.y === y && x >= g.x && x < g.x + g.w)) return false;
    if (r.entities.some((e) => Math.abs(e.x - (x * TILE + 8)) < 14 && (y + 1) * TILE <= e.y && y * TILE >= e.y - 2 * TILE)) return false;
    return [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => {
      const t = tileAt(r, x + dx, y + dy);
      return isBlocking(t) || isPlatform(t) || r.ghosts.some((g) => g.y === y + dy && x + dx >= g.x && x + dx < g.x + g.w);
    });
  }

  /** Where a keyboard build would go: below (holding S), else bridge, then step, then higher. */
  private keyboardCell(): Vec {
    const c = this.playerCell(), f = this.player.facing;
    const down = this.keys.has('KeyS') || this.keys.has('ArrowDown');
    const options = down
      ? [{ x: c.x, y: c.y + 1 }, { x: c.x + f, y: c.y + 1 }]
      : [{ x: c.x + f, y: c.y + 1 }, { x: c.x + f, y: c.y }, { x: c.x + f, y: c.y - 1 }];
    return options.find((o) => this.canPlace(o.x, o.y)) ?? options[options.length - 1];
  }

  cursorCell(): Vec { return this.mouseRecent() ? this.mouseCell() : this.keyboardCell(); }

  private place(cell: Vec) {
    if (this.scrap <= 0 || !this.canPlace(cell.x, cell.y)) { this.sound('deny'); return; }
    this.room.tiles[cell.y * this.room.w + cell.x] = Tile.Scrap;
    this.scrap--;
    this.telemetry.blocksPlaced++;
    this.burst(cell.x * TILE + 8, cell.y * TILE + 8, ['#d2ab72', '#9a7650'], 6, 50);
    this.sound('place');
  }

  private diggable(c: Vec) {
    const t = tileAt(this.room, c.x, c.y), p = this.playerCell();
    return (t === Tile.Clutter || t === Tile.Scrap) && Math.abs(c.x - p.x) <= RANGE && Math.abs(c.y - p.y) <= RANGE;
  }

  private dig(c: Vec) {
    const t = tileAt(this.room, c.x, c.y);
    this.room.tiles[c.y * this.room.w + c.x] = Tile.Empty;
    this.addScrap(t === Tile.Clutter ? 2 : 1);
    if (t === Tile.Clutter) this.telemetry.clutterDug++;
    this.hitstop = 0.035;
    this.shake = 0.12;
    this.burst(c.x * TILE + 8, c.y * TILE + 8, ['#c9ab74', '#8b6a48', '#e4ddcc'], 14, 90);
    this.sound('dig');
  }

  private swat(mouse: boolean) {
    const p = this.player;
    const px = p.x + p.w / 2 + p.facing * 12, py = p.y + p.h / 2;
    const mx = this.mouse.x + this.camera.x, my = this.mouse.y + this.camera.y;
    const hit = this.room.pings.find((g) => g.alive &&
      (Math.hypot(g.pos.x - px, g.pos.y - py) < 24 ||
        (mouse && Math.hypot(g.pos.x - mx, g.pos.y - my) < 12 && Math.hypot(g.pos.x - px, g.pos.y - py) < RANGE * TILE + 8)));
    if (!hit) return false;
    hit.alive = false;
    hit.respawn = PING_RESPAWN * this.pressure.pingIntervalMult;
    this.telemetry.pingsSwatted++;
    this.hitstop = 0.05;
    this.shake = 0.14;
    this.burst(hit.pos.x, hit.pos.y, ['#6de4ff', '#e9fdff'], 16, 100);
    this.sound('swat');
    return true;
  }

  private smartAction(mouse: boolean) {
    if (this.swat(mouse)) return;
    if (mouse) {
      const m = this.mouseCell();
      if (this.diggable(m)) this.dig(m); else this.place(m);
      return;
    }
    const c = this.playerCell(), f = this.player.facing;
    const down = this.keys.has('KeyS') || this.keys.has('ArrowDown');
    const up = this.keys.has('KeyW') || this.keys.has('ArrowUp');
    const front = [{ x: c.x + f, y: c.y }, { x: c.x + f, y: c.y - 1 }];
    const list = down ? [{ x: c.x, y: c.y + 1 }, { x: c.x + f, y: c.y + 1 }] : up ? [{ x: c.x, y: c.y - 1 }, ...front] : front;
    const target = list.find((o) => this.diggable(o));
    if (target) this.dig(target); else this.place(this.keyboardCell());
  }

  private mutePulse() {
    if (this.muteCooldown > 0) { this.sound('deny'); return; }
    const x = this.player.x + 5, y = this.player.y + 7;
    this.muteCooldown = this.muteSeconds;
    this.pulse = { x, y, t: 0 };
    for (const g of this.room.pings) {
      const d = Math.hypot(g.pos.x - x, g.pos.y - y);
      if (d < 80) {
        g.silenced = 5;
        g.vel.x += ((g.pos.x - x) / (d || 1)) * 160;
        g.vel.y += ((g.pos.y - y) / (d || 1)) * 160;
      }
    }
    this.sound('pulse');
  }

  /* ---------- interaction ---------- */

  /** Whether pressing E at this entity would do anything right now. */
  usable(e: Entity): boolean {
    switch (e.kind) {
      case 'checkpoint': case 'exit': return false;
      case 'lantern': case 'muteSwitch': case 'sign': return !e.active;
      case 'spirit': return e.mood !== 'friend' && !this.talk;
      case 'window': return this.upgrades.window;
      default: return true;
    }
  }

  nearby(): Entity | undefined {
    const p = this.player, x = p.x + p.w / 2, y = p.y + p.h;
    return this.room.entities
      .filter((e) => this.usable(e))
      .filter((e) => Math.abs(e.x - x) < (e.kind === 'spirit' ? 30 : 20) && Math.abs(e.y - y) < 20)
      .sort((a, b) => Math.abs(a.x - x) - Math.abs(b.x - x))[0];
  }

  private interact() {
    const e = this.nearby();
    if (!e) return;
    if (e.kind === 'lantern') {
      e.active = true;
      if (!this.climb) this.lit.add(e.id);
      if (this.tools.has('lantern_flow')) this.flow = 100;
      this.telemetry.lanternsLit++;
      this.shake = 0.08;
      this.burst(e.x, e.y - 9, ['#ffd27a', '#fff6cf'], 26, 60, -10);
      this.sound('lantern');
      this.toast('Small win. Lantern lit.');
      this.save();
      this.refreshAudio();
    } else if (e.kind === 'valve' || e.kind === 'switch') {
      if ((e.cooldown ?? 0) > 0) { this.sound('deny'); this.toast('Still recharging.'); return; }
      const valve = e.kind === 'valve';
      e.cooldown = valve ? 15 : 30;
      e.active = true;
      e.used = true;
      this.pushHeat(valve ? 4.5 : 5, valve ? 7 : 10);
      this.telemetry.valvesUsed++;
      this.shake = 0.15;
      for (let i = 0; i < 40; i++)
        this.particles.push({ x: e.x + (Math.random() - 0.5) * 12, y: e.y - 10, vx: (Math.random() - 0.5) * 60, vy: -30 - Math.random() * 60, life: 1.2, max: 1.2, color: '#d9d4e8', size: 2, gravity: -20 });
      this.sound('hiss');
      this.toast(valve ? 'Steam vented. The heat sinks.' : 'Broken into smaller pieces. The heat sinks.');
    } else if (e.kind === 'muteSwitch') {
      e.active = true;
      e.used = true;
      const [a, b] = e.sector!;
      this.room.pings = this.room.pings.filter((g) => g.home.x < a || g.home.x >= b);
      this.sound('pulse');
      this.toast('This stretch is muted for good.');
    } else if (e.kind === 'sign') {
      e.active = true;
      const r = this.room;
      for (const l of r.labels.filter((l) => l.text === e.parks))
        for (let y = l.y; y < l.y + l.h; y++)
          for (let x = l.x; x < l.x + l.w; x++) {
            if (r.tiles[y * r.w + x] === Tile.Clutter) this.burst(x * TILE + 8, y * TILE + 8, ['#e4ddcc', '#8fd3e8'], 8, 60);
            if (r.tiles[y * r.w + x] === Tile.Clutter) r.tiles[y * r.w + x] = Tile.Empty;
          }
      for (const g of r.pings) if (Math.abs(g.home.x - e.x) < 96) g.silenced = 12;
      this.sound('place');
      this.toast(`"${e.parks}" parked for LATER.`);
    } else if (e.kind === 'elevator') {
      this.sound('ding');
      this.onEvent({ type: 'elevator' });
    } else if (e.kind === 'worryBoard') {
      this.onEvent({ type: 'worry' });
    } else if (e.kind === 'window') {
      this.sound('sunrise');
      this.morning = 0;
      this.onEvent({ type: 'openWindow' });
    } else if (e.kind === 'spirit') {
      this.onEvent({ type: 'talk' });
    }
  }

  private stumble() { this.stumbles[Math.min(3, Math.floor(this.reach * 4))]++; }

  /** A fall or a touch of heat. Only an endless climb charges for it. */
  private slip(message: string) {
    this.stumble();
    if (this.climb?.mode === 'endless' && (this.flow -= SLIP_COST) <= 0) this.overwhelm();
    else this.returnToCheckpoint(message);
  }

  /** Out of Flow. An endless climb pauses on this floor; anywhere else it is a trip to the checkpoint. */
  private overwhelm() {
    if (this.climb?.mode !== 'endless') { this.returnToCheckpoint('A lot at once. Breathe; here is your checkpoint.'); return; }
    this.keepRecords({ endless: this.summit() });
    this.paused = true;
    this.onEvent({ type: 'overwhelmed' });
  }

  private returnToCheckpoint(message: string) {
    const p = makePlayer(this.checkpoint.x, this.checkpoint.y);
    p.facing = this.player.facing;
    this.player = p;
    if (this.climb?.mode !== 'endless') this.flow = 100;
    this.fade = 1;
    this.invuln = 1.5;
    this.snapCamera = true;
    if (this.room.heat) this.heatY = Math.min((this.room.h - 1) * TILE, this.checkpoint.y + 7 * TILE);
    this.toast(message);
  }

  burst(x: number, y: number, colors: string[], n: number, speed: number, gravity = 220) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, s = speed * (0.3 + Math.random() * 0.7), life = 0.35 + Math.random() * 0.45;
      this.particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - speed * 0.4, life, max: life, color: colors[i % colors.length], size: Math.random() > 0.7 ? 2 : 1, gravity });
    }
  }

  /* ---------- simulation ---------- */

  update(elapsed: number) {
    let left = Math.min(elapsed, 0.05);
    this.acc += left;
    while (this.acc >= STEP) {
      this.acc -= STEP;
      this.step(STEP);
    }
  }
  private acc = 0;

  private step(dt: number) {
    this.time += dt;
    this.fade = Math.max(0, this.fade - dt * 2);
    this.shake = Math.max(0, this.shake - dt);
    for (const p of this.particles) { p.life -= dt; p.vy += p.gravity * dt; p.x += p.vx * dt; p.y += p.vy * dt; }
    this.particles = this.particles.filter((p) => p.life > 0);
    for (const b of this.badges) { b.life -= dt; b.y -= 10 * dt; }
    this.badges = this.badges.filter((b) => b.life > 0);

    if (this.morph && (this.morph.t += dt) > 1.4) this.morph = null;
    if (this.morning !== null) this.morning += dt;
    if (this.celebration && (this.celebration.t += dt) > CELEBRATION_SECONDS) this.celebration = null;

    if (this.paused) { this.pressed.clear(); this.clicks = []; this.keys.clear(); return; }
    if (this.whisper && (this.whisper.t += dt) > WHISPER_SECONDS) this.whisper = null;
    if (this.freshNote && (this.freshNote.left -= dt) <= 0) this.freshNote = null;
    if (this.hitstop > 0) { this.hitstop -= dt; return; }

    const k = (...codes: string[]) => codes.some((c) => this.keys.has(c));
    const hit = (...codes: string[]) => codes.some((c) => this.pressed.has(c));
    const input: MoveInput = {
      left: k('KeyA', 'ArrowLeft'),
      right: k('KeyD', 'ArrowRight'),
      jumpHeld: k('Space', 'KeyW', 'ArrowUp'),
      jumpPressed: hit('Space', 'KeyW', 'ArrowUp'),
    };
    const res = stepPlayer(this.player, input, this.room, dt);
    if (res.jumped) this.sound('jump');
    if (res.landed) { this.sound('land'); this.burst(this.player.x + 5, this.player.y + 14, ['#8d879a'], 4, 25); }

    this.actionCd -= dt;
    for (const button of this.clicks) {
      if (this.actionCd > 0) break;
      if (button === 0) this.smartAction(true);
      if (button === 2) this.place(this.mouseCell());
      this.actionCd = 0.14;
    }
    if (this.actionCd <= 0) {
      if (hit('KeyJ')) { this.mouseSeen = -99; this.smartAction(false); this.actionCd = 0.14; }
      else if (hit('KeyK')) { this.mouseSeen = -99; this.place(this.keyboardCell()); this.actionCd = 0.14; }
    }
    if (hit('KeyE')) this.interact();
    if (hit('KeyM')) this.mutePulse();
    if (hit('KeyR')) this.returnToCheckpoint('Back to your checkpoint.');
    this.pressed.clear();
    this.clicks = [];

    if (this.room.id !== 'hub') {
      this.telemetry.elapsedSeconds += dt;
      // The clock and the ghost both wait while a spirit is being answered, however slow the network is.
      if (this.talk !== 'waiting') this.walked.step(dt, this.player.x + this.player.w / 2, this.player.y + this.player.h);
    }
    this.muteCooldown = Math.max(0, this.muteCooldown - dt);
    if (this.pulse && (this.pulse.t += dt) > 0.6) this.pulse = null;
    this.invuln = Math.max(0, this.invuln - dt);
    this.flow = Math.min(100, this.flow + dt * (this.tools.has('lantern_flow') ? 14 : 7));
    for (const e of this.room.entities) if (e.cooldown) {
      e.cooldown = Math.max(0, e.cooldown - dt);
      if (!e.cooldown) e.active = false;
    }

    this.updateGhosts(dt);
    for (const g of this.room.pings) this.updatePing(g, dt);
    this.updateTufts(dt);
    this.updateHeat(dt);
    this.checkTriggers();
  }

  private updateGhosts(dt: number) {
    const p = this.player, r = this.room;
    for (const g of r.ghosts) {
      if (g.gone > 0) {
        g.gone = Math.max(0, g.gone - dt);
        g.charge = 0;
        continue;
      }
      let braced = false;
      for (let y = g.y - 1; y <= g.y + 1; y++)
        for (let x = g.x - 1; x <= g.x + g.w; x++) if (tileAt(r, x, y) === Tile.Scrap) braced = true;
      const on = p.grounded && Math.abs(p.y + p.h - g.y * TILE) < 1 && p.x + p.w > g.x * TILE && p.x < (g.x + g.w) * TILE;
      g.firm = braced ? 1 : Math.max(0, g.firm - dt);
      const frozen = on && !braced && Math.abs(p.vx) < 12;
      g.charge = frozen ? g.charge + dt : 0;
      if (frozen) this.telemetry.freezeSecondsOnGhost += dt;
      if (g.charge >= this.ghostHold) {
        g.gone = 2.5;
        this.burst((g.x + g.w / 2) * TILE, g.y * TILE + 4, ['#6de4ff', '#5d93a8'], 20, 50);
        this.sound('deny');
      }
    }
  }

  private updatePing(g: Ping, dt: number) {
    if (!g.alive) {
      if ((g.respawn -= dt) <= 0) { g.alive = true; g.pos = { ...g.home }; g.vel = { x: 0, y: 0 }; g.silenced = 2; }
      return;
    }
    g.silenced = Math.max(0, g.silenced - dt);
    const t = this.time / this.pressure.pingIntervalMult + g.phase;
    const tx = g.home.x + Math.sin(t * 1.1) * g.swing.x, ty = g.home.y + Math.cos(t * 1.7) * g.swing.y;
    g.vel.x *= 0.92; g.vel.y *= 0.92;
    const ease = g.silenced ? 0.004 : 0.04;
    g.pos.x += g.vel.x * dt + (tx - g.pos.x) * ease;
    g.pos.y += g.vel.y * dt + (ty - g.pos.y) * ease;
    const p = this.player;
    const cx = p.x + p.w / 2, cy = p.y + p.h / 2;
    if (!g.silenced && !this.invuln && !this.talk && Math.abs(g.pos.x - cx) < 10 && Math.abs(g.pos.y - cy) < 10) {
      p.vx = (cx >= g.pos.x ? 1 : -1) * 150;
      p.vy = Math.min(p.vy, -70);
      p.jumping = false;
      this.invuln = 1.1 * this.pressure.pingIntervalMult;
      this.flow -= 28;
      this.telemetry.pingsMissed++;
      this.stumble();
      const texts = this.room.pingText ? [this.room.pingText] : ['+1 UNREAD', 'PING!', 'SEEN 2:14', '"HEY?"'];
      this.badges.push({ x: cx, y: cy - 22, life: 1.6, text: texts[this.telemetry.pingsMissed % texts.length] });
      this.sound('bump');
      if (this.flow <= 0) this.overwhelm();
    }
  }

  /** Anti-softlock: with no scrap left, small clutter tufts sprout nearby. */
  private updateTufts(dt: number) {
    if (this.scrap > 0 || this.room.id === 'hub') { this.tuftTimer = 0; return; }
    if ((this.tuftTimer += dt) < 3 || !this.player.grounded) return;
    this.tuftTimer = 0;
    const c = this.playerCell(), r = this.room;
    for (const dx of [2, -2, 1, -1, 3, -3]) {
      const x = c.x + dx;
      if (tileAt(r, x, c.y) !== Tile.Empty || !isBlocking(tileAt(r, x, c.y + 1)) && !isPlatform(tileAt(r, x, c.y + 1))) continue;
      if (r.entities.some((e) => Math.abs(e.x - (x * TILE + 8)) < 14 && Math.abs(e.y - (c.y + 1) * TILE) < 8)) continue;
      r.tiles[c.y * r.w + x] = Tile.Clutter;
      this.burst(x * TILE + 8, c.y * TILE + 8, ['#c9ab74'], 8, 40);
      return;
    }
  }

  private updateHeat(dt: number) {
    const heat = this.room.heat;
    if (!heat || this.talk) return;
    const feet = this.player.y + this.player.h;
    if (!this.heatOn && this.player.grounded && feet < heat.trigger) {
      this.heatOn = true;
      this.sound('rumble');
      this.toast('Heat is rising. Valves and switches push it back.');
    }
    if (!this.heatOn) return;
    let rate = this.heatY - feet > 12 * TILE ? 18 : 7;
    const resting = this.player.grounded && Math.abs(this.player.x + 5 - this.checkpoint.x) < 40 && Math.abs(feet - this.checkpoint.y) < 2;
    if (resting) rate = 2.5;
    if (this.heatCool > 0) { this.heatCool -= dt; rate *= 0.35; }
    this.heatY = Math.max(heat.cap, this.heatY - rate * this.pressure.heatSpeedMult * dt);
    this.rumbleTimer -= dt;
    if (this.heatY - feet < 4 * TILE && this.rumbleTimer <= 0) { this.sound('rumble'); this.shake = 0.2; this.rumbleTimer = 3; }
    if (feet > this.heatY + 4) { this.telemetry.heatResets++; this.slip('Too warm. Back to a safe ledge.'); }
  }

  private checkTriggers() {
    const p = this.player, x = p.x + p.w / 2, y = p.y + p.h, r = this.room;
    if (p.y > r.h * TILE) { this.slip('Soft landing. Back to your checkpoint.'); return; }
    for (const e of r.entities) {
      if (e.kind === 'checkpoint' && p.grounded && Math.abs(e.x - x) < 16 && Math.abs(e.y - y) < 2 && (this.checkpoint.x !== e.x || this.checkpoint.y !== e.y)) {
        this.checkpoint = { x: e.x, y: e.y };
        for (const o of r.entities) if (o.kind === 'checkpoint') o.active = o === e;
        this.sound('checkpoint');
      }
    }
    const spirit = findSpirit(r);
    if (spirit?.mood === 'guarding') {
      const { done, total } = bypassProgress(r);
      if (done >= total) {
        openGate(r, 'aside');
        this.burst(spirit.x, spirit.y - 8, ['#9c8ad6', '#ffd27a'], 24, 60, -20);
        this.sound('gate');
        this.toast('The thought drifts aside. The way is open.');
      }
    }
    const exit = r.entities.find((e) => e.kind === 'exit');
    if (!exit) return;
    const dx = exit.x - r.spawn.x, dy = exit.y - r.spawn.y;
    this.reach = Math.max(this.reach, Math.min(1, ((x - r.spawn.x) * dx + (y - r.spawn.y) * dy) / (dx * dx + dy * dy)));
    if (Math.abs(exit.x - x) < 8 && Math.abs(exit.y - y) < 6) this.leaveThroughExit();
  }

  private leaveThroughExit() {
    this.sound('ding');
    this.keys.clear();
    if (this.climb) { this.finishClimbFloor(this.climb); return; }
    const { floor } = this.room, pin = this.pins.find((q) => q.id === this.room.id);
    const first = !!floor && !this.cleared.has(floor);
    if (floor) { this.cleared.add(floor); this.keepStoryGhost(floor); }
    if (pin) pin.cleared = true;
    this.enter('hub');
    if (first) {
      this.celebration = { spots: UPGRADE_SPOTS[floor], t: 0 };
      this.sound('lantern');
      // The morning window is the last thing this climb gives back, so wake up right in front of it.
      if (floor === 3) this.player = makePlayer(WINDOW_X, this.room.spawn.y);
    }
    if (floor) this.onEvent({ type: 'cleared', floor, first });
    else if (pin) this.onEvent({ type: 'worryCleared', pin });
  }
}
