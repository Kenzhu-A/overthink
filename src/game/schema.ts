import { z } from 'zod';
const num = (lo: number, hi: number, d: number) => z.number().catch(d).transform(v => Math.min(hi, Math.max(lo, v)));
const text = (n: number) => z.string().min(1).transform(s => s.slice(0, n));
export const BEHAVIORS = ['patrol', 'sound_hunter', 'ambush_beacon', 'mimic_flicker'] as const;
export const TelemetrySchema = z.object({
  mode: z.enum(BEHAVIORS), nightNumber: z.number(), districtName: z.string().max(40), beaconsLit: z.number(), oilPercent: z.number(),
  sprintRatio: z.number(), decoysUsed: z.number(), avgDistanceToHollow: z.number(), relicsHeld: z.number(), runSeed: z.number(), lastActionSummary: z.string().max(200),
  flaresFired: z.number(), closestCall: z.number(), nextDistrict: z.string().max(40),
});
const Relic = z.strictObject({ id: text(40), name: text(32), boonText: text(80), curseText: text(80),
  statMods: z.strictObject({ oilMaxDelta: num(-25, 25, 0), lightRadiusMult: num(0.75, 1.3, 1), moveSpeedMult: num(0.85, 1.2, 1),
    decoyChargesDelta: num(-1, 1, 0).transform(Math.round), hollowDrawMult: num(0.8, 1.3, 1) }) });
export const CONDITIONS = ['no_sprint_to_next_beacon', 'stun_hollow_once', 'collect_oil_urn', 'hide_in_reeds', 'use_decoy_distract'] as const;
const count = num(1, 2, 2).transform(Math.round);
const MapAction = z.discriminatedUnion('type', [
  z.object({ type: z.literal('spawn_fake_beacon'), count: num(1, 1, 1) }), z.object({ type: z.literal('spawn_echo_puddles'), count }),
  z.object({ type: z.literal('spawn_ink_snare'), count }), z.object({ type: z.literal('flood_bridge'), targetDistrict: text(40) }),
]);
const Bounty = z.strictObject({ id: text(40), title: text(60), conditionType: z.enum(CONDITIONS), rewardText: text(60), bonusOil: num(15, 35, 20), bonusScore: num(150, 400, 200).transform(Math.round) });
export const DirectorSchema = z.strictObject({
  whisper: z.string().min(1).transform(s => s.trim().split(/\s+/).slice(0, 10).join(' ')),
  hollowMutation: z.strictObject({ name: text(24), behaviorMode: z.enum(BEHAVIORS), speedMultiplier: num(0.85, 1.35, 1),
    hearingMultiplier: num(0.7, 1.5, 1), lightSensitivity: num(0.7, 1.5, 1), mimicChance: num(0, 0.45, 0), reasonTag: text(40) }),
  environmentShift: z.strictObject({ fogDensity: num(0.65, 0.96, 0.94), oilDrainMultiplier: num(0.8, 1.35, 1), windX: num(-1, 1, 0),
    windY: num(-1, 1, 0), tintHex: z.string().regex(/^#[0-9a-fA-F]{6}$/).catch('#0d1522') }),
  mapActions: z.array(MapAction).min(1).max(2), activeBounty: Bounty, tacticalTip: text(140), reasoning: text(140),
  relicChoices: z.array(Relic).length(2).refine(r => r[0].id !== r[1].id && r[0].name !== r[1].name, 'relics must differ'),
});
export type Telemetry = z.infer<typeof TelemetrySchema>;
export type DirectorResponse = z.infer<typeof DirectorSchema>;
export type Relic = DirectorResponse['relicChoices'][number];
export type Meta = { provider: 'gemini' | 'groq' | 'fallback'; latencyMs: number; model: string; telemetrySnapshot: Telemetry; cached?: boolean };
