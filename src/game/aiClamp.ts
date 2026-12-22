// Turns whatever a model (or the offline fallback) said into something the game
// can always apply safely. Text is trimmed, numbers are bounded, colours are made
// readable, and the result must still pass the strict response schema.
import {
  BUFF_LABELS, HAZARDS, LIMITS, NEUTRAL_PRESSURE, OUTCOMES, rawSchemas, responseSchemas,
  type Action, type BuffLabel, type DirectorRequest, type Hazard, type Outcome, type PressureAdjust,
  type RawOf, type RequestOf, type ResponseOf, type Telemetry,
} from './aiContract.js';
import { CARE_ROOM, CARE_SPIRIT, inDanger } from './care.js';
import { safePalette } from './color.js';

/** Plain, typeable characters only: the canvas font is a small bitmap set. */
export function cleanText(s: string): string {
  return s
    .replace(/[\u2018\u2019\u02bc]/g, "'").replace(/[\u201c\u201d]/g, '"')
    .replace(/\s*[\u2013\u2014]\s*/g, ', ').replace(/\u2026/g, '...')
    .replace(/[^\p{L}\p{M}\p{N}\p{P}\p{Sc}+=% ]/gu, ' ')
    .replace(/\s+/g, ' ').trim()
    .replace(/^"(.*)"$/, '$1');
}

const DANGLING = /[\s,;:-]+(a|an|and|the|to|of|or|but|for|with|in|on|at|your|you|is|it|that|so|as|by|from)?$/i;

/** Shortens to `max` words, preferring a sentence end over a mid-thought cut. */
export function clampWords(s: string, max: number, fallback: string, maxChars = 150): string {
  const all = cleanText(s).split(' ').filter(Boolean);
  if (!all.length) return fallback;
  const kept = all.slice(0, max);
  const text = kept.join(' ');
  if (all.length <= max && text.length <= maxChars) return text;
  const end = kept.findLastIndex((w) => /[.!?]"?$/.test(w));
  const sentence = kept.slice(0, end + 1).join(' ');
  if (end >= 2 && sentence.length <= maxChars) return sentence;
  return `${text.slice(0, maxChars - 3).replace(DANGLING, '').replace(DANGLING, '')}...`;
}

function clampNumber(v: number, [min, max]: readonly [number, number], fallback: number): number {
  if (!Number.isFinite(v)) return fallback;
  return Math.round(Math.min(max, Math.max(min, v)) * 100) / 100;
}

function clampLabel(s: string, fallback: string): string {
  const word = s.normalize('NFKD').replace(/\p{M}/gu, '').toUpperCase().split(/[^A-Z0-9]+/).filter(Boolean)[0];
  return word ? word.slice(0, 10) : fallback;
}

/** Cooling only means something where there is heat or PINGs to cool. */
export function allowedOutcomes(hazards: readonly Hazard[]): Outcome[] {
  const pressure = hazards.includes('rising_heat') || hazards.includes('pings');
  return OUTCOMES.filter((o) => o !== 'cool_pressure' || pressure);
}

function clampSpirit(raw: RawOf<'spirit_react'>, req: RequestOf<'spirit_react'>): ResponseOf<'spirit_react'> {
  const outcome: Outcome = allowedOutcomes(req.hazards).includes(raw.outcome) ? raw.outcome : 'grant_tool';
  const labels: readonly BuffLabel[] = BUFF_LABELS[outcome];
  return {
    care: false,
    reply: clampWords(raw.reply, LIMITS.replyWords, 'Hm. I had a whole speech. Never mind.'),
    outcome,
    buffLabel: labels.includes(raw.buffLabel) ? raw.buffLabel : labels[0],
    reasoning: clampWords(raw.reasoning, 24, 'The player answered, so the gate gave way.'),
  };
}

/** A player who struggled with a hazard never gets a harsher version of it. */
function fairPressure(p: PressureAdjust, t: Telemetry): PressureAdjust {
  return {
    ghostGraceDelta: t.freezeSecondsOnGhost >= 4 ? Math.max(0, p.ghostGraceDelta) : p.ghostGraceDelta,
    pingIntervalMult: t.pingsMissed >= 3 ? Math.max(1, p.pingIntervalMult) : p.pingIntervalMult,
    heatSpeedMult: t.heatResets >= 1 ? Math.min(1, p.heatSpeedMult) : p.heatSpeedMult,
  };
}

function clampTweak(raw: RawOf<'world_tweak'>, req: RequestOf<'world_tweak'>): ResponseOf<'world_tweak'> {
  const p = raw.pressureAdjust;
  const bounded: PressureAdjust = {
    ghostGraceDelta: clampNumber(p.ghostGraceDelta, LIMITS.ghostGraceDelta, 0),
    pingIntervalMult: clampNumber(p.pingIntervalMult, LIMITS.pingIntervalMult, 1),
    heatSpeedMult: clampNumber(p.heatSpeedMult, LIMITS.heatSpeedMult, 1),
  };
  return {
    whisperLine: clampWords(raw.whisperLine, LIMITS.whisperWords, 'One ledge at a time.', 90),
    pressureAdjust: req.fromFloor === 0 ? { ...NEUTRAL_PRESSURE } : fairPressure(bounded, req.telemetry),
    roomNote: clampWords(raw.roomNote, 15, 'You came back. That counts.'),
    reasoning: clampWords(raw.reasoning, 24, 'Telemetry was steady, so little changed.'),
  };
}

function clampWorry(raw: RawOf<'compile_worry'>): ResponseOf<'compile_worry'> {
  const mix = [...new Set(raw.hazardMix)].slice(0, 3);
  for (const h of HAZARDS) if (mix.length < 2 && !mix.includes(h)) mix.push(h);
  const { accent, bg } = safePalette(raw.accentHex, raw.bgTintHex);
  const [a, b] = raw.spiritComebacks;
  return {
    care: false,
    roomTitle: clampWords(raw.roomTitle, LIMITS.titleWords, 'Small Worry', LIMITS.titleChars).replace(/[.]+$/, '') || 'Small Worry',
    hazardMix: mix,
    blockLabel: clampLabel(raw.blockLabel, 'WORRY'),
    heatLabel: clampLabel(raw.heatLabel, 'SOON'),
    pingText: cleanText(raw.pingText).slice(0, 14).trim() || 'hey?',
    accentHex: accent,
    bgTintHex: bg,
    spiritLine: clampWords(raw.spiritLine, 11, 'You should worry about this forever.', 110),
    spiritComebacks: [clampWords(a ?? '', 7, 'One small piece first.', 60), clampWords(b ?? '', 7, 'I can ask for help.', 60)],
    smallWinText: clampWords(raw.smallWinText, 22, 'Write down the very next step. Just one line.'),
    reasoning: clampWords(raw.reasoning, 24, 'Hazards were picked to match the worry.'),
  };
}

/** Validates, clamps and re-validates. Throws when the raw shape is unusable. Real danger, spotted by us or by the model, gets `care.ts`. */
export function finalize<R extends DirectorRequest>(req: R, raw: unknown): ResponseOf<R['action']>;
export function finalize(req: DirectorRequest, raw: unknown): ResponseOf<Action> {
  switch (req.action) {
    case 'spirit_react': {
      const answer = rawSchemas.spirit_react.parse(raw);
      return responseSchemas.spirit_react.parse(answer.playerInDanger || inDanger(req) ? CARE_SPIRIT : clampSpirit(answer, req));
    }
    case 'world_tweak':
      return responseSchemas.world_tweak.parse(clampTweak(rawSchemas.world_tweak.parse(raw), req));
    case 'compile_worry': {
      const answer = rawSchemas.compile_worry.parse(raw);
      return responseSchemas.compile_worry.parse(answer.playerInDanger || inDanger(req) ? CARE_ROOM : clampWorry(answer));
    }
  }
}
