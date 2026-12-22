import type { Bridge, Island, Vec, World } from './types';
export const BRIDGE_HALF = 26;
export const ARCHETYPES = ['Lagoon Ring', 'Crossroads Hub', 'Sunken Spine'];
export function prng(seed: number) {
  return () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export const radiusAt = (i: Island, a: number) => i.r * (1 + 0.09 * Math.sin(3 * a + i.p) + 0.06 * Math.sin(5 * a + i.q));
const d2 = (a: Vec, b: Vec) => Math.hypot(a.x - b.x, a.y - b.y);
export function walkable(w: World, p: Vec) {
  if (w.walls.some(s => d2(s, p) < 18)) return false;
  if (w.islands.some(i => d2(p, i) < radiusAt(i, Math.atan2(p.y - i.y, p.x - i.x)) - 8)) return true;
  return w.bridges.some(({ a, b, half, flooded }) => {
    const dx = b.x - a.x, dy = b.y - a.y;
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy)));
    return !flooded && Math.hypot(p.x - a.x - dx * t, p.y - a.y - dy * t) < half;
  });
}
/** Island indexes from `start` to the ferry island (5) over dry bridges; empty if cut off. */
export function path(w: World, start: number): number[] {
  const next = new Map<number, number>([[5, 5]]), queue = [5];
  for (const n of queue) for (const b of w.bridges) {
    const m = b.from === n ? b.to : b.to === n ? b.from : -1;
    if (m >= 0 && !b.flooded && !next.has(m)) { next.set(m, n); queue.push(m); }
  }
  if (!next.has(start)) return [];
  const out = [start]; while (out[out.length - 1] !== 5) out.push(next.get(out[out.length - 1])!);
  return out;
}
export function flood(w: World, roll: number) {
  const safe = w.bridges.filter(b => b.to >= 0 && !b.flooded && ((b.flooded = true), [0, 1, 2, 3, 4].every(i => path(w, i).length) ? !(b.flooded = false) : (b.flooded = false)));
  if (safe.length) safe[Math.floor(roll * safe.length)].flooded = true;
}
const LAYOUTS: { at: number[][]; links: number[][] }[] = [
  { at: [[0, 480], [-457, 148], [-282, -388], [282, -388], [457, 148]], links: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 0], [5, 0], [5, 2], [5, 3]] },
  { at: [[480, 0], [0, 480], [-480, 0], [0, -480], [480, -480]], links: [[5, 0], [5, 1], [5, 2], [5, 3], [4, 0], [4, 3], [1, 2], [0, 1]] },
  { at: [[-880, 90], [-440, -120], [440, -150], [880, 60], [210, 430]], links: [[0, 1], [1, 5], [5, 2], [2, 3], [5, 4], [4, 3], [4, 1]] },
];
export function makeWorld(seed: number, night = 1): World {
  const rnd = prng(seed + night * 977), arch = (seed + night) % 3, { at, links } = LAYOUTS[arch];
  const names = ['Drowned Pier', 'Reed Shrine', 'Glass Belltower', 'Ashen Market', 'Hollow Archive'];
  const spots = [...at];
  for (let i = 4; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [spots[i], spots[j]] = [spots[j], spots[i]]; }
  // link indexes refer to positions, so map them back to districts
  const district = (k: number) => (k === 5 ? 5 : spots.indexOf(at[k]));
  const islands: Island[] = names.map((name, k) => ({ name, x: spots[k][0], y: spots[k][1], r: k === 0 ? 135 : 170 + rnd() * 15, p: rnd() * 6, q: rnd() * 6 }));
  islands.push({ name: 'Ferry Gate', x: 0, y: 0, r: 130, p: 1, q: 2 });
  const bridges: Bridge[] = links.map(([m, n]) => { const from = district(m), to = district(n); return { a: islands[from], b: islands[to], from, to, half: BRIDGE_HALF, flooded: false }; });
  const [pier, reed, glass, market, archive] = islands;
  const planks = [-1, 1].map(side => ({ x: pier.x + side * 215, y: pier.y + 110 }));
  planks.forEach(end => bridges.push({ a: pier, b: end, from: -1, to: -1, half: 13, flooded: false }));
  const near = (i: Vec, d: number): Vec => { const a = rnd() * Math.PI * 2; return { x: i.x + Math.cos(a) * d, y: i.y + Math.sin(a) * d }; };
  const altar = { x: archive.x, y: archive.y + 75 };
  const item = (kind: 'wisp' | 'relic' | 'shard' | 'urn', v: Vec) => ({ ...v, kind, taken: false });
  return {
    arch, islands, bridges,
    beacons: islands.slice(0, 5).map(i => ({ x: i.x, y: i.y - 30, lit: false, name: i.name })),
    items: [...islands.slice(0, 5).map(i => item('wisp', near(i, 100))), item('relic', near(reed, 110)), item('relic', near(market, 115)),
      item('shard', altar), item('shard', near(reed, 95)), item('shard', near(glass, 120)), ...planks.map(v => item('urn', v))],
    reeds: islands.slice(0, 5).flatMap(i => Array.from({ length: 22 }, () => ({ ...near(i, i.r * (0.7 + rnd() * 0.22)), h: 14 + rnd() * 22 }))),
    patches: [[-80, 40], [75, 50], [0, -105]].map(([x, y]) => ({ x: reed.x + x, y: reed.y + y, r: 46 })),
    tiles: Array.from({ length: 12 }, (_, n) => ({ x: glass.x - 68 + (n % 4) * 45, y: glass.y + 20 + Math.floor(n / 4) * 36, broken: false })),
    braziers: [-85, 85].map(x => ({ x: market.x + x, y: market.y + 20, lit: 0 })),
    walls: Array.from({ length: 10 }, (_, n) => (n / 10) * Math.PI * 2).filter(a => Math.abs(a - Math.PI / 2) > 0.7).map(a => ({ x: altar.x + Math.cos(a) * 48, y: altar.y + Math.sin(a) * 48 })),
    arches: [1, 2, 4].map(k => ({ x: islands[k].x + 55, y: islands[k].y - 40 })),
  };
}
