import type { DirectorResponse } from './schema';
import type { State, Vec } from './types';
import { path, walkable } from './worldGen';
const dist = (a: Vec, b: Vec) => Math.hypot(a.x - b.x, a.y - b.y);
/** Applies AI map actions near the next unlit stone and returns a readable summary. */
export function applyActions(s: State, actions: DirectorResponse['mapActions']): string {
  const w = s.world, p = s.player, next = w.beacons.filter(b => !b.lit).sort((a, b) => dist(a, p) - dist(b, p))[0];
  if (!next) return 'No map change';
  if (s.sunk) { w.bridges[s.sunk.i].flooded = false; s.sunk = null; }
  s.hazards = [];
  const done: string[] = [];
  for (const act of actions) {
    if (act.type === 'flood_bridge') {
      const wanted = w.beacons.findIndex(b => b.name === act.targetDistrict), target = wanted < 0 ? w.beacons.indexOf(next) : wanted;
      const i = w.bridges.findIndex(b => {
        if (b.flooded || b.to < 0 || (b.from !== target && b.to !== target)) return false;
        const dx = b.b.x - b.a.x, dy = b.b.y - b.a.y, k = Math.max(0, Math.min(1, ((p.x - b.a.x) * dx + (p.y - b.a.y) * dy) / (dx * dx + dy * dy)));
        if (Math.hypot(p.x - b.a.x - dx * k, p.y - b.a.y - dy * k) < b.half + 30) return false;
        b.flooded = true; const ok = [0, 1, 2, 3, 4].every(n => path(w, n).length); b.flooded = false; return ok;
      });
      if (i >= 0) { w.bridges[i].flooded = true; s.sunk = { i, t: 35 }; done.push(`Bridge by ${w.beacons[target].name} sinks for 35s`); }
      continue;
    }
    const type = act.type === 'spawn_fake_beacon' ? 'fake' : act.type === 'spawn_echo_puddles' ? 'puddle' : 'snare';
    let placed = 0;
    for (let n = 0; n < 40 && placed < act.count; n++) {
      const a = n * 2.4, r = 70 + (n % 4) * 18, v = { x: next.x + Math.cos(a) * r, y: next.y + Math.sin(a) * r };
      if (!walkable(w, v) || dist(v, p) < 120 || s.hazards.some(o => dist(o, v) < 60)) continue;
      s.hazards.push({ ...v, type, found: false }); placed++;
    }
    if (placed) done.push(`+${placed} ${{ fake: 'False Beacon', puddle: 'Echo Puddle', snare: 'Ink Snare' }[type]}${placed > 1 ? 's' : ''} on ${next.name}`);
  }
  return done.join(', ') || 'The mist found no room to change';
}
