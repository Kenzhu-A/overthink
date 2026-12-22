// Proves reachability by driving the real movement code through many jump/walk programs.
// Usage: vite-node scripts/verify-levels.ts [floors|worry|climbs] [part/parts]
import { HAZARDS, OUTCOMES, type Hazard, type WorryRoomSpec } from '../src/game/aiContract';
import { DAILY_FLOORS, newDaily, newEndless, utcDay, type Climb } from '../src/game/climb';
import { openGate, reshapeGate } from '../src/game/gate';
import { buildWorryRoom, loadRoom } from '../src/game/levels';
import { isBlocking, isPlatform, makePlayer, stepPlayer, tileAt } from '../src/game/physics';
import { buildRemix } from '../src/game/remix';
import { TILE, Tile, type Entity, type MoveInput, type Room, type Vec } from '../src/game/types';

const DT = 1 / 60;
interface Program { dir: number; delay: number; hold: number; turnAt: number; dir2: number }
const programs: Program[] = [];
for (const dir of [-1, 0, 1])
  for (const hold of [0, 6, 12, 40])
    for (const delay of hold ? [0, 4, 9, 14] : [0])
      for (const turnAt of [6, 14, 24, 36, 999])
        for (const dir2 of turnAt === 999 ? [0] : [-1, 0, 1]) programs.push({ dir, delay, hold, turnAt, dir2 });

/**
 * Removes every goal the player can touch from `goals`. Expands the spot nearest a
 * remaining goal first and stops once none are left; a goal is only reported missing
 * after every reachable spot has been tried.
 */
function explore(room: Room, from: Vec, goals: Set<Entity>) {
  const seen = new Set<string>();
  const queue: Vec[] = [];
  const add = (x: number, y: number) => {
    const k = `${Math.round(x / 5)},${Math.round(y)}`;
    if (!seen.has(k)) { seen.add(k); queue.push({ x, y }); }
  };
  const score = (v: Vec) => Math.min(...[...goals].map((g) => Math.abs(g.x - v.x) + Math.abs(g.y - v.y)));
  add(from.x, from.y);
  while (queue.length && goals.size) {
    let best = 0, bestScore = Infinity;
    queue.forEach((v, i) => { const n = score(v); if (n < bestScore) { best = i; bestScore = n; } });
    const [s] = queue.splice(best, 1);
    for (const pr of programs) {
      const p = makePlayer(s.x, s.y);
      p.grounded = true;
      for (let f = 0; f < 90; f++) {
        const d = f >= pr.turnAt ? pr.dir2 : pr.dir;
        const input: MoveInput = {
          left: d < 0, right: d > 0,
          jumpPressed: pr.hold > 0 && f === pr.delay,
          jumpHeld: f >= pr.delay && f < pr.delay + pr.hold,
        };
        stepPlayer(p, input, room, DT);
        if (p.y > room.h * TILE) break;
        if (f % 3 === 0) for (const g of goals) if (Math.abs(p.x + 5 - g.x) < 14 && Math.abs(p.y + 14 - g.y) < 18) goals.delete(g);
        if (p.grounded && (f % 8 === 7 || f === 89)) add(p.x + 5, p.y + p.h);
      }
    }
  }
}

/** `climbs 1/4` checks every fourth climb, so four processes can share the work. */
const [part, parts] = (process.argv[3] ?? '0/1').split('/').map(Number);

let failed = false;
const fail = (message: string) => { console.log(`  FAIL ${message}`); failed = true; };
const at = (e: { x: number; y: number }) => `${(e.x - 8) / TILE},${e.y / TILE - 1}`;

/** Lists the goals that cannot be reached from `from`. */
function unreachable(room: Room, from: Vec, kinds?: string[]) {
  const goals = new Set(room.entities.filter((e) => e.kind !== 'spirit' && (!kinds || kinds.includes(e.kind))));
  explore(room, from, goals);
  return [...goals];
}

/** Every way a spirit can reshape its gate must still lead to the exit door. */
function checkGate(name: string, build: () => Room) {
  for (const outcome of OUTCOMES) {
    const room = build();
    reshapeGate(room, outcome);
    // Start at the spirit, and shut the room behind it: only the gate area matters here.
    const { x, floorRow } = room.gate!;
    for (let y = 0; y < floorRow; y++) room.tiles[y * room.w + x - 5] = Tile.Solid;
    const missed = unreachable(room, { x: (x - 2) * TILE + 8, y: floorRow * TILE }, ['exit']);
    if (missed.length) fail(`${name}: exit unreachable after ${outcome}`);
  }
}

function checkFloors() {
  for (const id of ['hub', 'messy', 'unread', 'deadline'] as const) {
    const room = loadRoom(id);
    if (room.gate) openGate(room, 'aside');
    // Clutter is left in place on other floors (it can always be dug).
    if (id === 'unread') room.tiles = room.tiles.map((t) => (t === Tile.Clutter ? Tile.Empty : t));

    // Each hinted block must be legal to place: empty, and touching something solid.
    for (const c of room.buildHints) {
      const ok = tileAt(room, c.x, c.y) === Tile.Empty &&
        [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => {
          const t = tileAt(room, c.x + dx, c.y + dy);
          return isBlocking(t) || isPlatform(t);
        });
      if (!ok) fail(`${id}: illegal build hint ${c.x},${c.y}`);
      else room.tiles[c.y * room.w + c.x] = Tile.Scrap;
    }

    const missed = unreachable(room, room.spawn);
    const goals = room.entities.filter((e) => e.kind !== 'spirit').length;
    if (missed.length) fail(`${id}: ${missed.map((e) => `${e.kind}@${at(e)}`).join(' ')}`);
    console.log(`${id}: ${goals - missed.length}/${goals} reachable (${room.buildHints.length} hinted blocks)`);
    if (room.gate) checkGate(id, () => loadRoom(id));
  }
}

/** A generated room: two lanterns, everything standing on something, and all of it reachable without digging. */
function checkGenerated(name: string, room: Room) {
  const lanterns = room.entities.filter((e) => e.kind === 'lantern').length;
  if (lanterns !== 2) fail(`${name}: ${lanterns} lanterns`);
  for (const e of room.entities) {
    const under = tileAt(room, (e.x - 8) / TILE, e.y / TILE), inside = tileAt(room, (e.x - 8) / TILE, e.y / TILE - 1);
    if (!isBlocking(under) && !isPlatform(under)) fail(`${name}: ${e.kind}@${at(e)} floats`);
    if (isBlocking(inside)) fail(`${name}: ${e.kind}@${at(e)} is buried`);
  }
  openGate(room, 'aside');
  const missed = unreachable(room, room.spawn);
  if (missed.length) fail(`${name}: ${missed.map((e) => `${e.kind}@${at(e)}`).join(' ')}`);
}

/** The next `days` Daily Climbs, and the first `height` floors of a few Endless ones. */
function checkClimbs(days: number, seeds: number, height: number) {
  let turn = 0;
  const check = (climb: Climb) => {
    if (turn++ % parts !== part) return;
    const name = `${climb.mode} ${climb.seed} floor ${climb.floor}`, room = buildRemix(climb);
    const again = buildRemix(climb);
    if (JSON.stringify([room.entities, room.pings, [...room.tiles]]) !== JSON.stringify([again.entities, again.pings, [...again.tiles]])) fail(`${name}: not deterministic`);
    checkGenerated(name, room);
  };
  for (let day = 0; day < days; day++)
    for (let floor = 1; floor <= DAILY_FLOORS; floor++) check({ ...newDaily(utcDay(Date.now() + day * 86_400_000)), floor });
  for (let seed = 0; seed < seeds; seed++)
    for (let floor = 1; floor <= height; floor++) check({ ...newEndless(), seed: `verify${seed}`, floor });
  if (part) return;
  const layouts = new Set(Array.from({ length: days }, (_, day) => buildRemix(newDaily(utcDay(Date.now() + day * 86_400_000))).tiles.join('')));
  if (layouts.size !== days) fail(`only ${layouts.size} different daily layouts in ${days} days`);
  // The gate area is built the same way every time, so one floor of each theme covers its outcomes.
  for (let floor = 1; floor <= DAILY_FLOORS; floor++) checkGate(`climb floor ${floor}`, () => buildRemix({ ...newDaily('2026-01-01'), floor }));
  console.log(`climbs: ${days} daily climbs from today and ${seeds} endless climbs up to floor ${height} checked`);
}

/** Every hazard mix a worry can compile to, across several layout seeds, with no digging or building. */
function checkWorryRooms(seeds: number) {
  const mixes: Hazard[][] = [];
  for (let bits = 0; bits < 16; bits++) {
    const mix = HAZARDS.filter((_, i) => bits & (1 << i));
    if (mix.length === 2 || mix.length === 3) mixes.push(mix);
  }
  let rooms = 0;
  for (const hazardMix of mixes) {
    const spec: WorryRoomSpec = {
      care: false, roomTitle: 'Test', hazardMix, blockLabel: 'TEST', heatLabel: 'SOON', pingText: 'hey', accentHex: '#ffd27a', bgTintHex: '#1f2233',
      spiritLine: 'Test', spiritComebacks: ['One', 'Two'], smallWinText: 'Test', reasoning: 'Test',
    };
    for (let seed = 0; seed < seeds; seed++) {
      const id = `worry-${seed}` as const, name = `${hazardMix.join('+')} #${seed}`;
      const room = buildWorryRoom(id, spec);
      checkGenerated(name, room);
      rooms++;
    }
    checkGate(hazardMix.join('+'), () => buildWorryRoom('worry-0', spec));
  }
  console.log(`worry rooms: ${rooms} layouts over ${mixes.length} hazard mixes checked`);
}

const only = process.argv[2];
if (!only || only === 'floors') checkFloors();
if (!only || only === 'worry') checkWorryRooms(6);
if (!only || only === 'climbs') checkClimbs(40, 4, 14);
if (failed) throw new Error('Some rooms are not solvable.');
console.log(`All rooms solvable (${[only ?? 'everything', process.argv[3]].filter(Boolean).join(' ')}).`);
