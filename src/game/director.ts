import { DirectorSchema, type DirectorResponse, type Meta, type Telemetry } from './schema';
const POOL: [string, string, string, object][] = [
  ['Wide Wick', 'Light reaches farther', 'The Hollow notices more', { lightRadiusMult: 1.2, hollowDrawMult: 1.15 }],
  ['Eelskin Boots', 'Move faster', 'Smaller oil flask', { moveSpeedMult: 1.12, oilMaxDelta: -15 }],
  ['Deep Flask', 'Hold more oil', 'Move slower', { oilMaxDelta: 25, moveSpeedMult: 0.92 }],
  ['Hooded Lamp', 'Harder to notice', 'Smaller light', { hollowDrawMult: 0.82, lightRadiusMult: 0.82 }],
  ['Twin Chimes', 'One more chime', 'The Hollow notices more', { decoyChargesDelta: 1, hollowDrawMult: 1.18 }],
  ['Salt Sandals', 'Move faster', 'Smaller light', { moveSpeedMult: 1.15, lightRadiusMult: 0.85 }],
];
export function builtInRelics(n: number): DirectorResponse['relicChoices'] {
  return DirectorSchema.shape.relicChoices.parse([0, 1].map(k => {
    const [name, boonText, curseText, mods] = POOL[(n * 2 + k) % POOL.length];
    return { id: name, name, boonText, curseText, statMods: { oilMaxDelta: 0, lightRadiusMult: 1, moveSpeedMult: 1, decoyChargesDelta: 0, hollowDrawMult: 1, ...mods } };
  }));
}
export function localDirector(t: Telemetry): DirectorResponse {
  const [name, behaviorMode, reasonTag, whisper] = t.sprintRatio > 0.3 ? ['Ear-Hound', 'sound_hunter', 'listens for dashes', 'It has learned the sound of your running.']
    : t.decoysUsed > t.beaconsLit ? ['Stone-Warden', 'ambush_beacon', 'waits by sleeping stones', 'Something waits where the stones sleep.']
    : ['False Wick', 'mimic_flicker', 'wears a lantern glow', 'Not every lantern is yours.'];
  const run = behaviorMode === 'sound_hunter', lure = behaviorMode === 'ambush_beacon';
  return DirectorSchema.parse({ whisper,
    mapActions: run ? [{ type: 'spawn_echo_puddles', count: 2 }, { type: 'flood_bridge', targetDistrict: t.nextDistrict }]
      : lure ? [{ type: 'spawn_fake_beacon', count: 1 }, { type: 'spawn_ink_snare', count: 2 }] : [{ type: 'spawn_ink_snare', count: 2 }, { type: 'spawn_fake_beacon', count: 1 }],
    activeBounty: { id: `b${t.beaconsLit}`, title: run ? 'Walk softly to the next stone' : 'Stun the Hollow once', conditionType: run ? 'no_sprint_to_next_beacon' : 'stun_hollow_once', rewardText: 'Warm oil', bonusOil: 20, bonusScore: 250 },
    tacticalTip: t.oilPercent < 40 ? `Oil is at ${t.oilPercent}%: gather wisps before ${t.nextDistrict}.` : `Head for ${t.nextDistrict}, and flare any stone that flickers teal.`,
    reasoning: `Sprint ratio ${t.sprintRatio}, ${t.decoysUsed} chimes -> ${name}`,
    hollowMutation: { name, behaviorMode, reasonTag, speedMultiplier: 1 + t.beaconsLit * 0.04, hearingMultiplier: behaviorMode === 'sound_hunter' ? 1.3 : 1, lightSensitivity: 1.1, mimicChance: behaviorMode === 'mimic_flicker' ? 0.35 : 0 },
    environmentShift: { fogDensity: 0.94, oilDrainMultiplier: 1 + t.beaconsLit * 0.04, windX: t.beaconsLit % 2 ? 0.5 : -0.5, windY: 0.2, tintHex: '#0d1522' },
    relicChoices: builtInRelics(t.beaconsLit) });
}

export type Answer = { r: DirectorResponse; meta: Meta };
const memory = new Map<string, Answer>();
export async function consult(t: Telemetry, districtId: number): Promise<Answer> {
  const style = `${t.sprintRatio > 0.3 ? 'run' : 'walk'}-${t.decoysUsed > t.beaconsLit ? 'lure' : 'plain'}-${t.oilPercent < 35 ? 'low' : 'ok'}`;
  const key = `ww2:${t.runSeed}:${t.nightNumber}:${districtId}:${style}`;
  const read = (json: { meta: Meta } & Record<string, unknown>): Answer => { const { meta, ...body } = json; return { r: DirectorSchema.parse(body), meta }; };
  try {
    const hit = memory.get(key) ?? (JSON.parse(sessionStorage.getItem(key) ?? 'null') as Answer | null);
    if (hit) return { r: DirectorSchema.parse(hit.r), meta: { ...hit.meta, cached: true } };
  } catch { /* storage blocked or stale */ }
  const started = Date.now();
  try {
    if (!navigator.onLine) throw new Error('offline');
    const res = await fetch('/api/director', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(t), signal: AbortSignal.timeout(10000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const answer = read(await res.json());
    memory.set(key, answer);
    try { sessionStorage.setItem(key, JSON.stringify(answer)); } catch { /* memory cache still works */ }
    return answer;
  } catch { return { r: localDirector(t), meta: { provider: 'fallback', model: 'local rules', latencyMs: Date.now() - started, telemetrySnapshot: t } }; }
}
