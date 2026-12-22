import type { Hazard, Telemetry, WorryRoomSpec } from './aiContract.js';
import type { DailyResult } from './climb.js';
import type { SpiritScript } from './spirits.js';

export type { Telemetry };

export const TILE = 16;
export const VIEW_W = 480;
export const VIEW_H = 270;

export const Tile = { Empty: 0, Solid: 1, Plat: 2, Clutter: 3, Scrap: 4, Gate: 5, Gold: 6, Bridge: 7 } as const;
export type TileId = (typeof Tile)[keyof typeof Tile];

export type RoomId = 'hub' | 'messy' | 'unread' | 'deadline' | `worry-${string}` | `climb-${string}`;
export type Theme = 'hub' | 'messy' | 'unread' | 'deadline' | 'worry';
export type FloorId = 1 | 2 | 3;

export interface Vec { x: number; y: number }

export type EntityKind =
  | 'lantern' | 'valve' | 'switch' | 'muteSwitch' | 'sign' | 'elevator'
  | 'worryBoard' | 'window' | 'spirit' | 'exit' | 'checkpoint';

/** guarding: blocks the gate. aside: bypassed but still talkable. friend: answered. */
export type SpiritMood = 'guarding' | 'aside' | 'friend';

export interface Entity {
  id: string;
  kind: EntityKind;
  /** Pixel position of the bottom-centre of the entity. */
  x: number;
  y: number;
  active?: boolean;
  cooldown?: number;
  /** Mute switches silence pings whose home x lies in this pixel range. */
  sector?: [number, number];
  /** LATER signs park (remove) clutter carrying this label. */
  parks?: string;
  mood?: SpiritMood;
  /** Set once a switch has been thrown; unlike `active` it never resets. */
  used?: boolean;
}

export interface GhostPlatform {
  x: number; y: number; w: number; // tiles
  charge: number;   // seconds of standing still so far
  gone: number;     // seconds until it reforms (0 = present)
  firm: number;     // seconds of guaranteed solidity left
}

export interface Ping {
  id: string;
  home: Vec;
  pos: Vec;
  vel: Vec;
  /** How far it patrols from home, in pixels. */
  swing: Vec;
  phase: number;
  alive: boolean;
  respawn: number;
  silenced: number;
}

export interface ClutterLabel { x: number; y: number; w: number; h: number; text: string }

/** Doorway, shallow trench and exit door at the end of every floor (tile units). */
export interface GateSpec {
  x: number;
  floorRow: number;
  trenchW: number;
}

/** Rising heat (pixel rows): starts once the player stands above `trigger`, never climbs past `cap`. */
export interface HeatSpec { trigger: number; cap: number; label?: string }

export interface Room {
  id: RoomId;
  theme: Theme;
  name: string;
  floor: FloorId | 0;
  w: number; h: number;
  tiles: Uint8Array;
  entities: Entity[];
  ghosts: GhostPlatform[];
  pings: Ping[];
  labels: ClutterLabel[];
  spawn: Vec;
  /** Blocks a player is expected to place; used only by the level verifier. */
  buildHints: Vec[];
  hazards: Hazard[];
  spirit?: SpiritScript;
  gate?: GateSpec;
  heat?: HeatSpec;
  pingText?: string;
  palette?: { accent: string; bg: string };
  /** Background gradient that replaces the theme's own, top to bottom. */
  sky?: [string, string];
}

export interface Player {
  x: number; y: number; // top-left of hitbox
  vx: number; vy: number;
  w: number; h: number;
  facing: 1 | -1;
  grounded: boolean;
  coyote: number;
  buffer: number;
  jumping: boolean;
}

export interface MoveInput {
  left: boolean;
  right: boolean;
  jumpHeld: boolean;
  jumpPressed: boolean;
}

export interface Upgrades { lamp: boolean; plant: boolean; quietPhone: boolean; radio: boolean; window: boolean }

/** Permanent tools a spirit can hand over. */
export type Tool = 'fast_mute' | 'lantern_flow';

/** A worry turned into a room. The typed worry itself is never saved. */
export interface PinnedWorry {
  id: `worry-${string}`;
  spec: WorryRoomSpec;
  cleared: boolean;
}

export type NoteKey = FloorId | 'worry';

export type SoundEvent =
  | 'jump' | 'land' | 'dig' | 'place' | 'swat' | 'hiss' | 'lantern' | 'pulse'
  | 'ding' | 'rumble' | 'deny' | 'checkpoint' | 'gate' | 'bump' | 'sunrise';

export type GameEvent =
  | { type: SoundEvent }
  | { type: 'toast'; text: string }
  | { type: 'talk' }
  | { type: 'elevator' }
  | { type: 'worry' }
  | { type: 'openWindow' }
  | { type: 'transition'; to: RoomId }
  /** `first` is true only when the clear earned a new bedroom upgrade. */
  | { type: 'cleared'; floor: FloorId; first: boolean }
  | { type: 'worryCleared'; pin: PinnedWorry }
  | { type: 'dailyDone'; result: DailyResult; best: DailyResult }
  | { type: 'overwhelmed' };
