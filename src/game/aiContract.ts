// The one definition of everything that crosses the network, shared by the
// serverless endpoint and the browser. Files reachable from `api/` import with
// `.js` extensions because Vercel runs them as plain Node ES modules.
import * as z from 'zod';

export const HAZARDS = ['clutter', 'ghost_platforms', 'pings', 'rising_heat'] as const;
export type Hazard = (typeof HAZARDS)[number];

export const OUTCOMES = ['stepping_stone', 'lower_bridge', 'grant_tool', 'cool_pressure'] as const;
export type Outcome = (typeof OUTCOMES)[number];

/** Every label names an effect the engine really performs, so the UI can never over-promise. */
export const BUFF_LABELS = {
  stepping_stone: ['Golden Step'],
  lower_bridge: ['Plank Bridge'],
  grant_tool: ['+8 Scrap Blocks', 'Faster Mute', '2x Lantern Flow'],
  cool_pressure: ['Pressure Cooled'],
} as const satisfies Record<Outcome, readonly string[]>;
const ALL_BUFF_LABELS = Object.values(BUFF_LABELS).flat();
export type BuffLabel = (typeof BUFF_LABELS)[Outcome][number];

export const LIMITS = {
  replyWords: 14,
  whisperWords: 10,
  titleWords: 3,
  /** A room's title is also its spirit's name, so requests accept exactly this much. */
  titleChars: 27,
  ghostGraceDelta: [-0.35, 0.5],
  pingIntervalMult: [0.8, 1.35],
  heatSpeedMult: [0.8, 1.25],
} as const;

/* ---------- requests ---------- */

const count = z.number().transform((v) => Math.min(9999, Math.max(0, v)));
export const telemetrySchema = z.object({
  freezeSecondsOnGhost: count,
  pingsSwatted: count,
  pingsMissed: count,
  clutterDug: count,
  blocksPlaced: count,
  valvesUsed: count,
  lanternsLit: count,
  heatResets: count,
  elapsedSeconds: count,
});
export type Telemetry = z.infer<typeof telemetrySchema>;

export const emptyTelemetry = (): Telemetry => ({
  freezeSecondsOnGhost: 0, pingsSwatted: 0, pingsMissed: 0, clutterDug: 0, blocksPlaced: 0,
  valvesUsed: 0, lanternsLit: 0, heatResets: 0, elapsedSeconds: 0,
});

const floorKey = z.union([z.literal(1), z.literal(2), z.literal(3), z.literal('worry')]);
export type FloorKey = z.infer<typeof floorKey>;

const shortText = (max: number) => z.string().trim().min(1).max(max);

export const requestSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('spirit_react'),
    floorId: floorKey,
    spiritName: shortText(LIMITS.titleChars),
    spiritLine: shortText(120),
    hazards: z.array(z.enum(HAZARDS)).max(HAZARDS.length),
    playerChoiceOrText: shortText(120),
    telemetrySnapshot: telemetrySchema,
  }),
  z.object({
    action: z.literal('world_tweak'),
    /** 0 means nothing has been played yet. */
    fromFloor: z.union([z.literal(0), floorKey]),
    toFloor: z.union([floorKey, z.literal('hub')]),
    telemetry: telemetrySchema,
  }),
  z.object({
    action: z.literal('compile_worry'),
    worry: shortText(140),
  }),
]);
export type DirectorRequest = z.infer<typeof requestSchema>;
export type Action = DirectorRequest['action'];
export type RequestOf<A extends Action> = Extract<DirectorRequest, { action: A }>;

/* ---------- raw model output: right shape, untrusted values ---------- */

const playerInDanger = z.boolean().describe('True only if the player may really want to die, hurt themselves, or is being hurt');

export const rawSchemas = {
  spirit_react: z.object({
    playerInDanger,
    reply: z.string().describe(`The spirit's reply, at most ${LIMITS.replyWords} words`),
    outcome: z.enum(OUTCOMES),
    buffLabel: z.enum(ALL_BUFF_LABELS).describe('Must belong to the chosen outcome'),
    reasoning: z.string().describe("One line: the player's words, then the change to the gate"),
  }),
  world_tweak: z.object({
    whisperLine: z.string().describe(`At most ${LIMITS.whisperWords} words`),
    pressureAdjust: z.object({
      ghostGraceDelta: z.number().describe('Seconds, -0.35 to 0.5. Positive is gentler'),
      pingIntervalMult: z.number().describe('0.8 to 1.35. Higher is gentler'),
      heatSpeedMult: z.number().describe('0.8 to 1.25. Lower is gentler'),
    }),
    roomNote: z.string().describe('At most 14 words'),
    reasoning: z.string().describe('One line: telemetry, then the adjustment'),
  }),
  compile_worry: z.object({
    playerInDanger,
    roomTitle: z.string().describe(`At most ${LIMITS.titleWords} words`),
    hazardMix: z.array(z.enum(HAZARDS)).describe('2 or 3 different hazards'),
    blockLabel: z.string().describe('One word, at most 10 letters'),
    heatLabel: z.string().describe('One word, at most 10 letters'),
    pingText: z.string().describe('At most 14 characters'),
    accentHex: z.string().describe('#rrggbb, bright'),
    bgTintHex: z.string().describe('#rrggbb, very dark'),
    spiritLine: z.string().describe('At most 9 words'),
    spiritComebacks: z.array(z.string()).describe('Exactly 2, at most 6 words each'),
    smallWinText: z.string().describe('One concrete next small thing, at most 18 words'),
    reasoning: z.string().describe('One line: the worry, then why these hazards'),
  }),
} as const;
export type RawOf<A extends Action> = z.infer<(typeof rawSchemas)[A]>;

/* ---------- final responses: what the game is allowed to see ---------- */

const words = (max: number) =>
  z.string().min(1).max(160).refine((s) => s.split(/\s+/).length <= max, `more than ${max} words`);
const within = ([min, max]: readonly [number, number]) => z.number().min(min).max(max);
const label = z.string().regex(/^[A-Z0-9]{1,10}$/);
const hexColor = z.string().regex(/^#[0-9a-f]{6}$/);

/** True when `care.ts` replaced the answer. Rooms saved before this field existed count as false. */
const care = z.boolean().default(false);

export const responseSchemas = {
  spirit_react: z.strictObject({
    care,
    reply: words(LIMITS.replyWords),
    outcome: z.enum(OUTCOMES),
    buffLabel: z.enum(ALL_BUFF_LABELS),
    reasoning: words(30),
  }),
  world_tweak: z.strictObject({
    whisperLine: words(LIMITS.whisperWords),
    pressureAdjust: z.strictObject({
      ghostGraceDelta: within(LIMITS.ghostGraceDelta),
      pingIntervalMult: within(LIMITS.pingIntervalMult),
      heatSpeedMult: within(LIMITS.heatSpeedMult),
    }),
    roomNote: words(16),
    reasoning: words(30),
  }),
  compile_worry: z.strictObject({
    care,
    roomTitle: words(LIMITS.titleWords).max(LIMITS.titleChars),
    hazardMix: z.array(z.enum(HAZARDS)).min(2).max(3),
    blockLabel: label,
    heatLabel: label,
    pingText: z.string().min(1).max(14),
    accentHex: hexColor,
    bgTintHex: hexColor,
    spiritLine: words(12),
    spiritComebacks: z.tuple([words(8), words(8)]),
    smallWinText: words(24),
    reasoning: words(30),
  }),
} as const;
export type ResponseOf<A extends Action> = z.infer<(typeof responseSchemas)[A]>;
export type SpiritReaction = ResponseOf<'spirit_react'>;
export type WorldTweak = ResponseOf<'world_tweak'>;
export type PressureAdjust = WorldTweak['pressureAdjust'];
export type WorryRoomSpec = ResponseOf<'compile_worry'>;

export const NEUTRAL_PRESSURE: PressureAdjust = { ghostGraceDelta: 0, pingIntervalMult: 1, heatSpeedMult: 1 };

/* ---------- envelope ---------- */

export const metaSchema = z.object({
  provider: z.enum(['gemini', 'groq', 'fallback']),
  model: z.string(),
  latencyMs: z.number(),
  action: z.enum(['spirit_react', 'world_tweak', 'compile_worry']),
  inputSummary: z.string(),
  reasoning: z.string(),
});
export type DirectorMeta = z.infer<typeof metaSchema>;
export interface Envelope<A extends Action = Action> { data: ResponseOf<A>; meta: DirectorMeta }

export const isCare = (data: ResponseOf<Action>) => 'care' in data && data.care;

/** Wraps an answer with its receipt. */
export function envelope<A extends Action>(req: DirectorRequest, data: ResponseOf<A>, from: Pick<DirectorMeta, 'provider' | 'model'>, startedAt: number): Envelope<A> {
  return {
    data,
    meta: {
      ...from, latencyMs: Date.now() - startedAt, action: req.action,
      inputSummary: isCare(data) ? 'Words kept private.' : summarize(req), reasoning: data.reasoning,
    },
  };
}

/** Receipt line for the AI Log. */
function summarize(req: DirectorRequest): string {
  switch (req.action) {
    case 'spirit_react':
      return `${req.floorId === 'worry' ? 'Worry room' : `Floor ${req.floorId}`}, spirit "${req.spiritName}": player said "${req.playerChoiceOrText}"`;
    case 'world_tweak': {
      const t = req.telemetry;
      if (req.fromFloor === 0) return `First descent into floor ${req.toFloor}, no telemetry yet`;
      return `${req.fromFloor} → ${req.toFloor}: ghost freeze ${t.freezeSecondsOnGhost}s, PINGs ${t.pingsSwatted} swatted / ${t.pingsMissed} missed, ` +
        `${t.clutterDug} dug, ${t.blocksPlaced} placed, ${t.valvesUsed} valves, ${t.lanternsLit} lanterns, ${t.heatResets} heat resets, ${t.elapsedSeconds}s`;
    }
    case 'compile_worry':
      return `Worry: "${req.worry}"`;
  }
}
