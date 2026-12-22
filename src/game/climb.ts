// The optional replay modes. Plain data and maths: no canvas, no DOM, no storage.
import * as z from 'zod';
import type { Theme } from './types';

export type Mode = 'story' | 'daily' | 'endless';
export const MODES: Record<Mode, { name: string; blurb: string }> = {
  story: { name: 'Story Climb', blurb: 'Three floors, your own pace, no clock.' },
  daily: { name: 'Daily Climb', blurb: 'One remix a day, the same for everyone.' },
  endless: { name: 'Endless Summit', blurb: 'New floors for as long as you feel like it.' },
};

/* ---------- shapes, validated again whenever they come back from storage ---------- */

const count = z.number().int().min(0);
export const TOOLS = ['fast_mute', 'lantern_flow'] as const;

export const floorResultSchema = z.object({
  seconds: z.number().min(0),
  lanterns: count,
  lanternTotal: count,
  /** Stumbles in each quarter of the floor, bottom to top. */
  stumbles: z.array(count).length(4),
});
export type FloorResult = z.infer<typeof floorResultSchema>;

/** A climb in progress. Everything needed to rebuild it, so an endless one can be picked up later. */
export const climbSchema = z.object({
  mode: z.enum(['daily', 'endless']),
  seed: z.string().min(1).max(24),
  /** The floor being climbed, starting at 1. */
  floor: z.number().int().min(1).max(9999),
  /** What the player carried onto this floor. */
  scrap: count.max(99),
  tools: z.array(z.enum(TOOLS)),
  done: z.array(floorResultSchema),
});
export type Climb = z.infer<typeof climbSchema>;

export const dailyResultSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  seconds: z.number().min(0),
  floors: z.array(floorResultSchema).min(1),
});
export type DailyResult = z.infer<typeof dailyResultSchema>;

export const summitSchema = z.object({ floor: count, metres: count, score: count });
export type Summit = z.infer<typeof summitSchema>;

/* ---------- starting and measuring ---------- */

export const DAILY_FLOORS = 3;
export const CLIMB_SCRAP = 8;
const METRES_PER_FLOOR = 12;
const POINTS = { metre: 10, lantern: 50 };

export const utcDay = (now = Date.now()) => new Date(now).toISOString().slice(0, 10);

const start = (mode: Climb['mode'], seed: string): Climb => ({ mode, seed, floor: 1, scrap: CLIMB_SCRAP, tools: [], done: [] });
export const newDaily = (day = utcDay()) => start('daily', day);
export const newEndless = () => start('endless', Math.random().toString(36).slice(2, 10) || 'summit');

export type FloorTheme = Exclude<Theme, 'hub' | 'worry'>;
const THEMES: readonly FloorTheme[] = ['messy', 'unread', 'deadline'];
export const themeOf = (floor: number) => THEMES[(floor - 1) % THEMES.length];

const sum = (list: readonly FloorResult[], key: 'seconds' | 'lanterns' | 'lanternTotal') => list.reduce((n, f) => n + f[key], 0);
export const totalSeconds = (floors: readonly FloorResult[]) => sum(floors, 'seconds');

/** Height and score so far. `reach` is how far up the current floor the player has been, 0 to 1. */
export function summitOf(climb: Climb, reach = 0, lanternsHere = 0): Summit {
  const metres = Math.floor((climb.floor - 1 + reach) * METRES_PER_FLOOR);
  return { floor: climb.floor, metres, score: metres * POINTS.metre + (sum(climb.done, 'lanterns') + lanternsHere) * POINTS.lantern };
}

/** Slowly turning skies: dusk, night, sea, forest, plum, ember, then first light. */
const SKIES: readonly [string, string][] = [
  ['#1f2233', '#2b2638'], ['#141c38', '#25305a'], ['#12283a', '#1d4452'], ['#15291f', '#2a4634'],
  ['#2a1a38', '#452a50'], ['#331a1e', '#552c2a'], ['#3a2436', '#7a4a4c'], ['#2c2b4a', '#a0705c'],
];
export const skyOf = (turn: number) => SKIES[turn % SKIES.length];

/* ---------- words ---------- */

const WHISPERS = [
  'Somebody else is climbing this one too.', 'Same stairs, new day.', 'No rush. The door will wait.',
  'You have been here before, a little lighter.', 'One ledge is a whole plan.', 'Leave the light on for whoever is next.',
  'Yesterday stayed downstairs.', 'Quiet up here, once you listen.', 'Small steps make it tall.',
];
/** Fixed per day and floor, so everyone reads the same three lines. */
export const dailyWhisper = ({ seed, floor }: Climb) => WHISPERS[(Number(seed.replaceAll('-', '')) + floor * 4) % WHISPERS.length];

/** 161.34 becomes "2:41", or "2:41.3" with tenths. */
export function formatTime(seconds: number, tenths = false): string {
  const t = Math.floor(seconds * 10) / 10, whole = Math.floor(t);
  const text = `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
  return tenths ? `${text}.${Math.round((t - whole) * 10)}` : text;
}

const ROW_ICONS: Record<FloorTheme, string> = { messy: '🧺', unread: '💬', deadline: '🌇' };
const calm = (stumbles: number) => (stumbles === 0 ? '🟩' : stumbles === 1 ? '🟨' : '🟧');

/** One row per floor: how calm each quarter was, then its lanterns. Says nothing about the layout. */
export const shareRows = (floors: readonly FloorResult[]) => floors.map((f, i) =>
  `${ROW_ICONS[themeOf(i + 1)]} ${f.stumbles.map(calm).join('')} ${'🏮'.repeat(f.lanterns)}${'▫️'.repeat(f.lanternTotal - f.lanterns)}`);

export const lanternTally = (floors: readonly FloorResult[]) => `${sum(floors, 'lanterns')}/${sum(floors, 'lanternTotal')}`;

export function shareText(result: DailyResult, link = ''): string {
  return [
    `OVERTHINK Daily Climb ${result.date}`,
    `${formatTime(result.seconds, true)} · ${lanternTally(result.floors)} lanterns`,
    ...shareRows(result.floors),
    ...(link ? [link] : []),
  ].join('\n');
}
