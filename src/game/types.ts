import type { Answer } from './director';
import type { Play } from './meta';
import type { DirectorResponse, Relic } from './schema';
export interface Vec { x: number; y: number }
export type BehaviorMode = 'patrol' | 'sound_hunter' | 'ambush_beacon' | 'mimic_flicker';
export interface HollowAI { behaviorMode: BehaviorMode; speed: number; hearingRadius: number; lightSensitivity: number; aggression: number }
export interface Island { x: number; y: number; r: number; p: number; q: number; name: string }
export interface Bridge { a: Vec; b: Vec; from: number; to: number; half: number; flooded: boolean }
export interface Beacon extends Vec { lit: boolean; name: string }
export interface Item extends Vec { kind: 'wisp' | 'relic' | 'shard' | 'urn'; taken: boolean }
export interface World { islands: Island[]; bridges: Bridge[]; beacons: Beacon[]; items: Item[]; reeds: (Vec & { h: number })[]; arches: Vec[]; arch: number; patches: (Vec & { r: number })[]; tiles: (Vec & { broken: boolean })[]; braziers: (Vec & { lit: number })[]; walls: Vec[] }
export interface Ripple extends Vec { t: number; max: number; gold?: boolean }
export interface Input { x: number; y: number; sprint: boolean; aim: Vec; toss: boolean; interact: boolean; flare: boolean }
export interface Tally { time: number; beaconsLit: number; oil: number; hits: number; sprintTime: number; decoys: number; distSum: number; flares: number; closest: number }
export type Status = 'title' | 'playing' | 'won' | 'lost';
export interface State {
  status: Status; world: World; ai: HollowAI;
  player: Vec & { wicks: number; safe: number; moving: boolean; hidden: boolean };
  phase: 1 | 2 | 3; shards: number; extract: number; bonus: number; flareCd: number; reveal: number; visited: boolean[];
  hollow: Vec & { vx: number; vy: number; target: Vec; stun: number };
  decoy: (Vec & { t: number; from: Vec; fly: number }) | null;
  charges: number; due: boolean; tip: string; alert: number; ripples: Ripple[]; tel: Tally; mods: { oilMax: number; light: number; speed: number; draw: number }; env: DirectorResponse['environmentShift'];
   mimic: number; mimicking: boolean; pending: number; ignite: number; inbox: (Answer & { profile: string })[]; hazards: (Vec & { type: 'fake' | 'puddle' | 'snare'; found: boolean })[]; sunk: { i: number; t: number } | null;
  bounty: (DirectorResponse['activeBounty'] & { state: 'active' | 'done' | 'failed'; progress: number }) | null; toast: { text: string; t: number } | null;
  director: (Answer & { change: string; t: number }) | null; play: Play; date: string; night: number; firstClear: number;
  log: { night: number; name: string; tag: string; mode: BehaviorMode; profile: string; ai: boolean; reasoning: string; change: string; result?: string }[]; offer: Relic[] | null; relics: number; whisper: string; whisperId: number;
  shake: number; hitstop: number; time: number;
}
