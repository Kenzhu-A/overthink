import type { State } from './game/types';
export function Minimap({ s }: { s: State }) {
  const w = s.world;
  return <svg viewBox="-1080 -720 2160 1440" className="pointer-events-none absolute bottom-3 right-3 h-24 w-36 rounded-md border border-[#f6b756]/30 bg-[#0d1522]/80 sm:h-32 sm:w-48" aria-label="Map">
    {w.bridges.map((b, i) => <g key={i}>
      <line x1={b.a.x} y1={b.a.y} x2={b.b.x} y2={b.b.y} stroke="#7a6248" strokeWidth={18} opacity={b.flooded ? 0.15 : 0.6} />
      {b.flooded && <text x={(b.a.x + b.b.x) / 2} y={(b.a.y + b.b.y) / 2 + 50} fill="#e0584a" fontSize={160} textAnchor="middle">✕</text>}
    </g>)}
    {w.islands.map((v, i) => <circle key={i} cx={v.x} cy={v.y} r={v.r} fill={s.visited[i] ? '#8a6f4d' : '#2a3442'} />)}
    {w.beacons.map((b, i) => <circle key={i} cx={b.x} cy={b.y} r={50} fill={b.lit ? '#f6b756' : 'none'} stroke="#ffdfa0" strokeWidth={16} />)}
    {w.items.filter(i => i.kind === 'shard' && !i.taken).map((i, n) => <path key={n} d={`M${i.x} ${i.y - 60}l50 60l-50 60l-50-60z`} fill="#72f0e0" />)}
    <circle cx={0} cy={0} r={s.phase === 3 ? 90 : 55} fill="none" stroke="#ffdfa0" strokeWidth={28} className={s.phase === 3 ? 'animate-pulse' : ''} />
    <circle cx={s.player.x} cy={s.player.y} r={40} fill="#fff" />
  </svg>;
}
export function objective(s: State) {
  const lit = s.world.beacons.filter(b => b.lit).length, shards = s.shards < 2 ? ` · Find Shards (${s.shards}/2)` : '';
  return s.phase === 3 ? `ESCAPE TO FERRY GATE (${Math.ceil(s.extract)}s)` : s.phase === 1 ? `Light 3 Beacons (${lit}/3)${shards}` : `Light Final Beacons (${lit}/5)${shards}`;
}
