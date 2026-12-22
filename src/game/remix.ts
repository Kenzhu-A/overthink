// Builds one remixed floor for the Daily Climb or the Endless Summit from a seed.
//
// Solvable by construction: every gap and rise stays inside what the movement code clears
// (3 tiles up, 4 across) without digging or building. `npm run verify` proves it over many seeds.
import { Builder } from './builder';
import { DAILY_FLOORS, skyOf, themeOf, type Climb, type FloorTheme } from './climb';
import { seededRng, type Rng } from './random';
import { REMIX_SPIRITS } from './spirits';
import { TILE, type FloorId, type Room, type RoomId } from './types';

const NAMES: Record<FloorTheme, string> = { messy: 'Messy', unread: 'Unread', deadline: 'Deadline' };
const FLOOR_ID: Record<FloorTheme, FloorId> = { messy: 1, unread: 2, deadline: 3 };
const PILES = ['Old Task', 'Laundry Pile', 'Sticky Notes', 'Half Draft', 'Mug Tower', 'Unsent Note', 'Someday Box', 'Tote Bags'];
const THREADS = ['Inbox', 'Newsletters', 'Group Chat', 'Voicemail'];

export const climbRoomId = (climb: Climb): RoomId => `climb-${climb.seed}-${climb.floor}`;

export function buildRemix(climb: Climb): Room {
  const theme = themeOf(climb.floor), rng = seededRng(`${climb.mode}:${climb.seed}:${climb.floor}`);
  const name = climb.mode === 'daily'
    ? `Daily ${climb.floor}/${DAILY_FLOORS} · ${NAMES[theme]}`
    : `Floor ${climb.floor} · ${NAMES[theme]}`;
  // Endless floors slowly grow from two stretches to four; a daily floor always has three.
  const size = climb.mode === 'daily' ? 3 : Math.min(4, 2 + Math.floor(climb.floor / 4));
  const room = theme === 'deadline' ? shaft(climb, name, size, rng) : street(climb, name, theme, size, rng);
  room.spirit = rng.pick(REMIX_SPIRITS[FLOOR_ID[theme]]);
  room.sky = skyOf(climb.mode === 'daily' ? rng.int(0, 7) : climb.floor - 1);
  return room;
}

/* ---------- walking floors ---------- */

const START_W = 9, REST_W = 10, GATE_W = 11, STREET_H = 20;
const HIGHEST = 12, LOWEST = 16; // tile rows the ground may sit on

/** The pen drawing a street from left to right: `x` is the next free column, `ground` the current floor row. */
interface Pen { b: Builder; rng: Rng; x: number; ground: number }
type Section = (pen: Pen) => void;

function pave(pen: Pen, width: number) {
  pen.b.solid(pen.x, pen.ground, width, STREET_H - pen.ground);
  pen.x += width;
}

/** Moves the ground up or down, never up by more than `climb` tiles. */
function shiftGround(pen: Pen, climb: number) {
  pen.ground = Math.max(HIGHEST, Math.min(LOWEST, pen.ground + pen.rng.int(-climb, 2)));
}

/** Ledges over a drop. `lay` decides what each one is made of. */
function hops(pen: Pen, count: number, lay: (x: number, y: number, w: number, i: number) => void) {
  const { rng } = pen, base = pen.ground;
  let y = base;
  for (let i = 0; i < count; i++) {
    pen.x += rng.int(2, 3);
    // Stay within reach of the last ledge, and of the ground waiting at the far side.
    y = Math.max(base - 4, Math.min(base + 1, y + rng.int(-2, 2)));
    const w = rng.int(3, 4);
    lay(pen.x, y, w, i);
    pen.x += w;
  }
  pen.x += rng.int(2, 3);
  pen.ground = Math.max(HIGHEST, Math.min(LOWEST, Math.max(y - 2, base + rng.int(-1, 1))));
}

const piles: Section = (pen) => {
  const { b, rng } = pen, x = pen.x;
  pave(pen, 11);
  for (const at of [1, 5, 9].slice(0, rng.int(2, 3))) {
    const h = rng.int(1, 3);
    b.clutter(x + at, pen.ground - h, at === 9 ? 1 : 2, h, rng.pick(PILES));
  }
  const pit = rng.int(3, 4);
  pen.x += pit;
  shiftGround(pen, 5 - pit);
};

/** Steps of laundry up to a solid shelf, then a drop back to the floor. */
const staircase: Section = (pen) => {
  const { b, rng } = pen, x = pen.x, label = rng.pick(PILES), wide = rng.int(3, 5);
  pave(pen, 7 + wide);
  for (let i = 0; i < 3; i++) b.clutter(x + 1 + i, pen.ground - 1 - i, 1, 1 + i, label);
  b.solid(x + 4, pen.ground - rng.int(4, 5), wide, 5);
  if (rng.chance(0.5)) b.clutter(x + 5 + wide, pen.ground - 1, 1, 1, rng.pick(PILES));
};

const shelves: Section = (pen) => hops(pen, 3, (x, y, w, i) => {
  pen.b.plat(x, y, w);
  if (i === 1) pen.b.clutter(x + 1, y - 1, 1, 1, pen.rng.pick(PILES));
});

const swing = (rng: Rng) => ({ x: rng.int(14, 40), y: rng.int(8, 22) });

const silence: Section = (pen) => {
  const from = pen.x;
  hops(pen, 3, (x, y, w) => { pen.b.ghost(x, y, w); });
  pen.b.ping(pen.rng.int(from + 4, pen.x - 4), pen.ground - pen.rng.int(5, 6), swing(pen.rng));
};

const skyline: Section = (pen) => {
  const { b, rng } = pen, from = pen.x, row = pen.ground - 1;
  hops(pen, 3, (x, y, w, i) => {
    if (i === 1 && rng.chance(0.5)) b.ghost(x, y, w); else b.plat(x, y, w);
    if (i !== 1) b.ping(x + rng.int(0, w), y - rng.int(3, 5), swing(rng));
  });
  b.put('muteSwitch', from - 1, row, { sector: [from * TILE, pen.x * TILE] });
};

/** A wall of messages that can be climbed, dug, or parked for LATER. */
const inbox: Section = (pen) => {
  const { b, rng } = pen, x = pen.x, label = rng.pick(THREADS), near = rng.int(2, 3), far = rng.int(1, 3);
  pave(pen, 12);
  b.put('sign', x + 1, pen.ground - 1, { parks: label })
    .clutter(x + 4, pen.ground - near, 2, near, label)
    .clutter(x + 8, pen.ground - far, 2, far, label)
    .ping(x + rng.int(5, 9), pen.ground - rng.int(5, 6), swing(rng));
};

const POOLS: Record<Exclude<FloorTheme, 'deadline'>, readonly Section[]> = {
  messy: [piles, staircase, shelves],
  unread: [silence, skyline, inbox],
};

/** Three kinds of lantern nook above a resting place. */
function alcove(pen: Pen, x: number) {
  const { b, rng } = pen, y = pen.ground;
  switch (rng.int(0, 2)) {
    case 0: // perch
      b.plat(x + 3, y - 3, 4).put('lantern', x + rng.int(4, 5), y - 4);
      break;
    case 1: // loft, two jumps up
      b.plat(x + 2, y - 3, 3).plat(x + 6, y - 6, 3).put('lantern', x + 7, y - 7);
      break;
    default: // cove, roofed and closed on the right
      b.plat(x + 4, y - 3, 4).solid(x + 5, y - 6, 4).solid(x + 8, y - 6, 1, 4).put('lantern', x + 6, y - 4);
  }
}

function street(climb: Climb, name: string, theme: Exclude<FloorTheme, 'deadline'>, size: number, rng: Rng): Room {
  const sections: Section[] = [];
  while (sections.length < size) sections.push(...rng.shuffle(POOLS[theme]));
  sections.length = size;

  // Paint on a roll that is certainly long enough, then cut it to the length used.
  const b = new Builder(climbRoomId(climb), theme, name, 0, START_W + size * (26 + REST_W) + GATE_W + 2, STREET_H);
  const pen: Pen = { b, rng, x: 1, ground: 14 };
  pave(pen, START_W);
  b.spawn(3, pen.ground - 1).put('elevator', 2, pen.ground - 1).put('checkpoint', 5, pen.ground - 1);
  const lit = new Set(rng.shuffle(sections.map((_, i) => i)).slice(0, 2));
  sections.forEach((section, i) => {
    section(pen);
    const rest = pen.x;
    pave(pen, REST_W);
    b.put('checkpoint', rest + 1, pen.ground - 1);
    if (lit.has(i)) alcove(pen, rest);
  });
  const gate = pen.x;
  pave(pen, GATE_W);
  b.exitGate(gate + 4, pen.ground, 3).trim(pen.x + 1).shell();
  b.hazards(...(theme === 'messy' ? ['clutter'] as const : ['ghost_platforms', 'pings', 'clutter'] as const));
  return b.room;
}

/* ---------- the shaft ---------- */

const SHAFT_W = 30, SUMMIT = 9, RISE = 3;

function shaft(climb: Climb, name: string, size: number, rng: Rng): Room {
  const ledges = 6 + size * 2; // the last one sits a jump below the summit
  const ground = SUMMIT + RISE * (ledges + 1);
  const b = new Builder(climbRoomId(climb), 'deadline', name, 0, SHAFT_W, ground + 4);
  b.shell().hazards('rising_heat').solid(1, ground, SHAFT_W - 2, 4)
    .spawn(3, ground - 1).put('elevator', 2, ground - 1).put('checkpoint', 7, ground - 1);
  b.room.heat = { trigger: (ground - RISE) * TILE, cap: (SUMMIT + 4) * TILE };

  // Drawn from the summit down, so the last ledge always meets it.
  let x = 2, w = 6, dir = 1;
  const lanternAt = new Set(rng.shuffle(Array.from({ length: ledges - 2 }, (_, i) => i + 2)).slice(0, 2));
  for (let i = 0; i < ledges; i++) {
    const y = SUMMIT + RISE * (i + 1);
    b.plat(x, y, w);
    if (i % 4 === 2) b.put('checkpoint', x + 1, y - 1).put(rng.pick(['valve', 'switch'] as const), x + w - 2, y - 1);
    if (lanternAt.has(i)) nook(b, rng, x, y, w);

    // The ledge under the first one stays close: the summit's floor hangs low above it.
    const next = i % 4 === 1 ? 6 : rng.int(4, 5), gap = i ? rng.int(1, 2) : 1;
    const room = dir > 0 ? SHAFT_W - 1 - (x + w + gap) : x - gap - 1;
    if (room < next) dir = -dir;
    x = dir > 0 ? x + w + gap : x - gap - next;
    w = next;
  }
  b.solid(10, SUMMIT, SHAFT_W - 11, 2).put('checkpoint', 12, SUMMIT - 1).exitGate(22, SUMMIT, 3);
  return b.room;
}

/** A small lantern ledge across a gap. A ledge is at most 6 wide, so one side always has room. */
function nook(b: Builder, rng: Rng, x: number, y: number, w: number) {
  const gap = rng.int(3, 4), wide = 3;
  const sides = [x - gap - wide, x + w + gap].filter((n) => n >= 1 && n + wide <= SHAFT_W - 1);
  const at = rng.pick(sides);
  b.plat(at, y, wide).put('lantern', at + 1, y - 1);
}
