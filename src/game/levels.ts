import { HAZARDS, type Hazard, type WorryRoomSpec } from './aiContract';
import { hash } from './aiFallback';
import { Builder } from './builder';
import { TILE, Tile, type Room, type RoomId } from './types';

/** Middle of the bedroom window, in pixels. */
export const WINDOW_X = 241;

function hub(): Room {
  const b = new Builder('hub', 'hub', 'Hub Bedroom', 0, 30, 17);
  b.shell().solid(0, 0, 30, 5).solid(0, 14, 30, 3)
    .spawn(5, 13)
    .put('worryBoard', 20, 13)
    .put('window', 15, 13, { x: WINDOW_X })
    .put('elevator', 26, 13);
  return b.room;
}

function messy(): Room {
  const b = new Builder('messy', 'messy', 'Floor 1 · Messy Floor', 1, 99, 17);
  b.shell().hazards('clutter');
  // Ground, with pits (3, 4 and a stepping-stone 6).
  for (const [x, w] of [[1, 17], [21, 27], [52, 13], [71, 27]]) b.solid(x, 14, w, 3);
  b.spawn(3, 13).put('elevator', 2, 13).put('checkpoint', 5, 13);

  b.clutter(9, 12, 2, 2, 'Old Task').clutter(14, 13, 3, 1, 'Unsent Note');
  // Laundry staircase up to the first lantern nook.
  b.clutter(24, 13, 1, 1, 'Laundry Pile').clutter(25, 12, 1, 2, 'Laundry Pile').clutter(26, 11, 2, 3, 'Laundry Pile');
  b.solid(30, 7, 5).put('lantern', 33, 6).hint([28, 11], [28, 10]);

  b.put('checkpoint', 35, 13).clutter(32, 13, 2, 1, 'Old Task');
  // The tall shelf: build two blocks to step over it.
  b.solid(39, 9, 2, 5).hint([37, 13], [38, 13], [38, 12]);
  b.put('checkpoint', 44, 13).clutter(46, 13, 1, 1, 'Sticky Notes');

  b.put('checkpoint', 54, 13).clutter(57, 12, 3, 2, 'Half Draft').clutter(62, 13, 1, 1, 'Mug Tower');
  b.plat(67, 13, 2);

  b.put('checkpoint', 72, 13).plat(73, 10, 3).solid(78, 6, 5).put('lantern', 81, 5)
    .hint([72, 13], [76, 10], [76, 9]);
  b.clutter(75, 12, 2, 2, 'Laundry Pile').clutter(83, 13, 2, 1, 'Old Task');

  b.exitGate(89, 14, 4);
  return b.room;
}

function unread(): Room {
  const b = new Builder('unread', 'unread', 'Floor 2 · Unread District', 2, 105, 18);
  b.shell().hazards('ghost_platforms', 'pings', 'clutter');
  for (const [x, w] of [[1, 12], [27, 15], [65, 14], [89, 15]]) b.solid(x, 15, w, 3);
  b.spawn(3, 14).put('elevator', 2, 14).put('checkpoint', 6, 14);

  b.ghost(15, 13, 3).ghost(20, 12, 3).ghost(24, 14, 2).ping(19, 9);
  b.put('checkpoint', 29, 14)
    .put('muteSwitch', 32, 14, { sector: [24 * TILE, 64 * TILE] })
    .put('sign', 35, 14, { parks: 'Inbox' })
    .clutter(38, 11, 2, 4, 'Inbox').ping(37, 9);

  // Skyline route over the long drop.
  b.plat(43, 13, 4).plat(49, 11, 4).ghost(55, 11, 4).plat(61, 13, 3);
  b.ping(47, 9).ping(54, 8).ping(61, 10);
  b.ghost(56, 8, 3).plat(61, 5, 3).put('lantern', 62, 4);

  b.put('checkpoint', 66, 14)
    .put('muteSwitch', 68, 14, { sector: [64 * TILE, 105 * TILE] })
    .put('sign', 72, 14, { parks: 'Newsletters' })
    .clutter(76, 13, 2, 2, 'Newsletters');
  b.plat(70, 12, 3).plat(75, 9, 3).plat(69, 6, 3).put('lantern', 70, 5).ping(73, 7).ping(78, 11);

  b.ghost(80, 14, 3).ghost(85, 13, 2).ping(83, 10);
  b.put('checkpoint', 90, 14).exitGate(95, 15, 4);
  return b.room;
}

function deadline(): Room {
  const b = new Builder('deadline', 'deadline', 'Floor 3 · Deadline Shaft', 3, 30, 64);
  b.room.heat = { trigger: 57 * TILE, cap: 13 * TILE };
  b.shell().hazards('rising_heat').solid(1, 60, 28, 4);
  b.spawn(3, 59).put('elevator', 2, 59).put('checkpoint', 7, 59);

  b.plat(10, 57, 5).plat(17, 54, 5).plat(23, 51, 6);
  b.plat(15, 48, 6).put('checkpoint', 19, 47).put('valve', 16, 47);
  b.plat(8, 45, 5).plat(14, 42, 5).plat(22, 39, 5);
  // Lantern alcove off the main path, to the left.
  b.plat(2, 42, 4).put('lantern', 3, 41);
  b.plat(14, 36, 7).put('checkpoint', 17, 35).put('switch', 19, 35);
  b.plat(8, 33, 5).plat(2, 30, 5).plat(9, 27, 5);
  b.plat(22, 30, 5).put('valve', 25, 29).plat(17, 33, 3);
  b.plat(16, 24, 7).put('checkpoint', 19, 23).put('switch', 17, 23);
  b.plat(24, 21, 5).put('lantern', 27, 20);
  b.plat(9, 21, 5).plat(2, 18, 6).put('valve', 3, 17).plat(10, 15, 5).plat(2, 12, 6);
  // Summit
  b.solid(10, 9, 19, 2).put('checkpoint', 12, 8).exitGate(22, 9, 3);
  return b.room;
}

/* ---------- worry rooms ---------- */

/** Fixed per room, so a lit lantern stays lit even if the same worry compiles differently next time. */
export const worryLanterns = (id: RoomId) => [`${id}-lantern-1`, `${id}-lantern-2`];

const SECTION_W: Record<Hazard, number> = { clutter: 14, ghost_platforms: 16, pings: 17, rising_heat: 18 };
const START_W = 9, REST_W = 10, GATE_W = 11;
const CLIMB = 15; // rows gained in the rising_heat shaft

/**
 * Parametric loader: turns a compiled worry into a playable room.
 *
 * Solvable by construction: every section uses jumps the movement code clears
 * (up to 3 tiles up, up to 4 across), needs no scrap, and is followed by flat
 * ground with a checkpoint. `npm run verify` proves it for every hazard mix.
 */
export function buildWorryRoom(id: RoomId, spec: WorryRoomSpec): Room {
  // Heat goes last: it climbs upward and would flood anything placed after it.
  const mix = HAZARDS.filter((h) => spec.hazardMix.includes(h));
  const hot = mix.includes('rising_heat');
  let seed = hash(id);
  const roll = (n: number) => { seed = Math.imul(seed ^ (seed >>> 15), 2246822519) >>> 0; return seed % n; };

  let floor = hot ? 28 : 14;
  const h = floor + (hot ? 4 : 3);
  const w = 1 + START_W + mix.reduce((sum, m) => sum + SECTION_W[m] + REST_W, 0) + GATE_W + 1;
  const b = new Builder(id, 'worry', spec.roomTitle, 0, w, h);
  b.shell().hazards(...mix);
  b.room.palette = { accent: spec.accentHex, bg: spec.bgTintHex };
  b.room.pingText = spec.pingText;
  b.room.spirit = { name: spec.roomTitle, line: spec.spiritLine, comebacks: spec.spiritComebacks };

  let x = 1;
  const ground = (width: number) => { b.solid(x, floor, width, h - floor); };

  const sections: Record<Hazard, () => void> = {
    clutter() {
      const first = 2 + roll(2), second = 1 + roll(3), pit = 3 + roll(2);
      ground(14);
      b.clutter(x + 1, floor - first, 2, first, spec.blockLabel).clutter(x + 5, floor - second, 2, second, spec.blockLabel);
      b.fill(x + 13 - pit, floor, pit, h - floor, Tile.Empty);
    },
    ghost_platforms() {
      b.ghost(x + 2, floor - 1, 3).ghost(x + 7, floor - 1 - roll(3), 3).ghost(x + 12, floor - 1, 3);
    },
    pings() {
      b.put('muteSwitch', x - 2, floor - 1, { sector: [x * TILE, (x + SECTION_W.pings) * TILE] });
      const mid = floor - 1 - roll(3);
      b.plat(x + 2, floor - 1, 4).plat(x + 8, mid, 4).plat(x + 13, floor - 1, 3);
      b.ping(x + 6, floor - 5).ping(x + 10, mid - 3).ping(x + 14, floor - 5);
    },
    rising_heat() {
      ground(15);
      b.plat(x + 2, floor - 3, 5).plat(x + 9, floor - 6, 5).plat(x + 3, floor - 9, 5).plat(x + 10, floor - 12, 4);
      b.put('checkpoint', x + 10, floor - 7).put('switch', x + 12, floor - 7).put('valve', x + 5, floor - 10);
      b.room.heat = { trigger: (floor - 4) * TILE, cap: (floor - CLIMB + 4) * TILE, label: spec.heatLabel };
      b.solid(x + 15, floor - CLIMB, 3, h - floor + CLIMB);
      floor -= CLIMB;
    },
  };

  ground(START_W);
  b.spawn(3, floor - 1).put('elevator', 2, floor - 1).put('checkpoint', 5, floor - 1);
  x += START_W;
  mix.forEach((hazard, i) => {
    sections[hazard]();
    x += SECTION_W[hazard];
    ground(REST_W);
    b.put('checkpoint', x + 1, floor - 1);
    if (i < 2) b.plat(x + 3, floor - 3, 4).put('lantern', x + 4, floor - 4, { id: worryLanterns(id)[i] });
    x += REST_W;
  });
  ground(GATE_W);
  b.exitGate(x + 4, floor, 3);
  return b.room;
}

export function loadRoom(id: RoomId): Room {
  switch (id) {
    case 'messy': return messy();
    case 'unread': return unread();
    case 'deadline': return deadline();
    default: return hub();
  }
}

const lanternIds = (room: Room) => room.entities.filter((e) => e.kind === 'lantern').map((e) => e.id);
export const STORY_LANTERNS: Partial<Record<RoomId, string[]>> = { messy: lanternIds(messy()), unread: lanternIds(unread()), deadline: lanternIds(deadline()) };
