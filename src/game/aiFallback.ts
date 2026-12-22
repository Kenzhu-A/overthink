// Deterministic, offline Director. Same input, same answer, no network.
import { allowedOutcomes, finalize } from './aiClamp.js';
import {
  envelope,
  type BuffLabel, type DirectorRequest, type Envelope, type Outcome,
  type RawOf, type RequestOf, type Telemetry,
} from './aiContract.js';

/** Lower-cased, punctuation-free form used for cache keys and hashing. Text that is nothing but punctuation stays as it is. */
export const normalize = (s: string) => {
  const text = s.normalize('NFKC').toLowerCase().trim();
  return text.replace(/[^\p{L}\p{M}\p{N}\p{Sc}\p{Extended_Pictographic}]+/gu, ' ').trim() || text;
};

export function hash(s: string): number {
  let h = 2166136261;
  for (const ch of s) h = Math.imul(h ^ ch.codePointAt(0)!, 16777619) >>> 0;
  return h;
}

export type Playstyle = 'fresh' | 'flooded' | 'overheated' | 'frozen' | 'swatter' | 'builder' | 'digger' | 'steady';

/** Coarse bucket: decides the fallback's tone and keeps cache keys reusable. */
export function playstyle(t: Telemetry): Playstyle {
  if (t.elapsedSeconds === 0) return 'fresh';
  if (t.pingsMissed >= 3) return 'flooded';
  if (t.heatResets >= 2) return 'overheated';
  if (t.freezeSecondsOnGhost >= 4) return 'frozen';
  if (t.pingsSwatted >= 4) return 'swatter';
  if (t.blocksPlaced >= 10) return 'builder';
  if (t.clutterDug >= 10) return 'digger';
  return 'steady';
}

/* ---------- spirit_react ---------- */

const INTENTS: [Outcome, RegExp][] = [
  ['cool_pressure', /\b(breath\w*|calm\w*|rest\w*|slow\w*|busy|pause|relax\w*|quiet\w*|sleep\w*|rush|later|okay|ok)\b/i],
  ['lower_bridge', /\b(ask\w*|tell\w*|call\w*|text\w*|message\w*|help|friends?|together|talk\w*|reply|reach\w*|hello|hi)\b/i],
  ['grant_tool', /\b(minutes?|one|two|step\w*|plan\w*|list\w*|break\w*|piece\w*|small\w*|tools?|blocks?|try\w*)\b/i],
  ['stepping_stone', /\b(mess\w*|still|counts?|part\w*|start\w*|begin\w*|enough|done|finish\w*|imperfect)\b/i],
];
const INTENT_NAMES: Record<Outcome, string> = {
  stepping_stone: 'starting imperfectly', lower_bridge: 'reaching out',
  grant_tool: 'making it smaller', cool_pressure: 'slowing down',
};
const REPLIES: Record<Outcome, [string, string]> = {
  stepping_stone: ["Huh. Imperfect holds weight. Fine, stand on me.", "Ugh. That's a real foothold. Use it."],
  lower_bridge: ['Oh. Asking is shorter than guessing. Cross here.', 'You would just... reach out? Here, a bridge.'],
  grant_tool: ['Small and stubborn. Annoying. Take this with you.', 'One piece at a time, huh? You will want this.'],
  cool_pressure: ['Wait. We are allowed to breathe here?', 'Oh. It gets quieter when you say that.'],
};
const CHANGES: Record<Outcome, string> = {
  stepping_stone: 'the spirit curled into a golden step in the doorway',
  lower_bridge: 'a plank bridge dropped to the exit door',
  grant_tool: 'the gate opened and a tool was handed over',
  cool_pressure: 'the gate opened, the heat sank and the PINGs hushed',
};

function toolFor(t: Telemetry): BuffLabel {
  if (t.pingsMissed >= 2) return 'Faster Mute';
  if (t.heatResets >= 1 || t.freezeSecondsOnGhost >= 4) return '2x Lantern Flow';
  return '+8 Scrap Blocks';
}

function spirit(req: RequestOf<'spirit_react'>): RawOf<'spirit_react'> {
  const said = req.playerChoiceOrText, h = hash(normalize(said));
  const allowed = allowedOutcomes(req.hazards);
  const outcome = INTENTS.find(([o, words]) => allowed.includes(o) && words.test(said))?.[0] ?? allowed[h % allowed.length];
  const labels: Record<Outcome, BuffLabel> = {
    stepping_stone: 'Golden Step', lower_bridge: 'Plank Bridge',
    grant_tool: toolFor(req.telemetrySnapshot), cool_pressure: 'Pressure Cooled',
  };
  return {
    playerInDanger: false, // `finalize` checks the words itself
    reply: REPLIES[outcome][h % 2],
    outcome,
    buffLabel: labels[outcome],
    reasoning: `Read as ${INTENT_NAMES[outcome]}, so ${CHANGES[outcome]}.`,
  };
}

/* ---------- world_tweak ---------- */

type Tweak = Omit<RawOf<'world_tweak'>, 'pressureAdjust'> & { adjust: [ghost: number, ping: number, heat: number] };

/** The most common playstyle by far, so it gets a few lines to turn through. */
const STEADY = [
  'Steady works. Keep the lantern close.', 'Nobody is counting but you.', 'The stairs remember your feet.',
  'Quiet is allowed up here.', 'One more ledge, or none. Both fine.',
];

function tweakFor(t: Telemetry): Tweak {
  switch (playstyle(t)) {
    case 'fresh': return {
      whisperLine: 'Start anywhere. The pile does not mind.', adjust: [0, 1, 1],
      roomNote: 'You came down here at all. That counts.', reasoning: 'First descent, so nothing is adjusted yet.',
    };
    case 'flooded': return {
      whisperLine: 'Fewer buzzes ahead. They can wait.', adjust: [0.1, 1.3, 0.9],
      roomNote: 'It buzzed and buzzed, and you still made it home.', reasoning: `${t.pingsMissed} PINGs landed, so PINGs come less often and heat climbs slower.`,
    };
    case 'overheated': return {
      whisperLine: 'It rises slower than it feels.', adjust: [0.1, 1.1, 0.82],
      roomNote: 'You went back up every single time. Sit a while.', reasoning: `${t.heatResets} heat resets, so the heat climbs slower.`,
    };
    case 'frozen': return {
      whisperLine: 'The quiet ledges will hold a bit longer.', adjust: [0.4, 1.05, 0.95],
      roomNote: 'You waited on thin ledges and kept going anyway.', reasoning: `${t.freezeSecondsOnGhost}s frozen on ghost ledges, so they hold longer.`,
    };
    case 'swatter': return {
      whisperLine: 'You have steady hands tonight.', adjust: [0, 0.9, 1.05],
      roomNote: 'You answered the noise on your own terms. Enjoy the quiet.', reasoning: `${t.pingsSwatted} PINGs swatted, so the pace picks up slightly.`,
    };
    case 'builder': return {
      whisperLine: 'What you built is still standing.', adjust: [-0.1, 1, 1.05],
      roomNote: 'You made your own footing. It suits the room.', reasoning: `${t.blocksPlaced} blocks placed, so ledges ask for a little more.`,
    };
    case 'digger': return {
      whisperLine: 'There is floor under all of this.', adjust: [0.1, 1, 0.95],
      roomNote: 'One pile smaller, and nobody rushed you.', reasoning: `${t.clutterDug} clutter dug, so the next stretch is a touch calmer.`,
    };
    case 'steady': return {
      whisperLine: STEADY[(t.elapsedSeconds + t.lanternsLit) % STEADY.length], adjust: [0.05, 1, 1],
      roomNote: 'You stayed steady instead of panicking. Enjoy the light.', reasoning: `Steady ${t.elapsedSeconds}s run with ${t.lanternsLit} lanterns, so the pace holds.`,
    };
  }
}

function tweak(req: RequestOf<'world_tweak'>): RawOf<'world_tweak'> {
  const { adjust: [ghostGraceDelta, pingIntervalMult, heatSpeedMult], ...text } = tweakFor(req.telemetry);
  return { ...text, pressureAdjust: { ghostGraceDelta, pingIntervalMult, heatSpeedMult } };
}

/* ---------- compile_worry ---------- */

type WorryTemplate = Omit<RawOf<'compile_worry'>, 'reasoning' | 'playerInDanger'> & { kind: string; match: RegExp };

const WORRIES: WorryTemplate[] = [
  {
    kind: 'money', match: /₱|\$|€|£|\b(pay\w*|money|rent|bills?|budget|broke|debt|pesos?|loan|savings?|petsa)\b/i,
    roomTitle: 'Payday Stretch', hazardMix: ['clutter', 'ghost_platforms', 'rising_heat'], blockLabel: 'BILLS', heatLabel: 'PAYDAY', pingText: 'balance?',
    accentHex: '#8fd694', bgTintHex: '#14241e', spiritLine: 'Check the balance again. Maybe it changed.',
    spiritComebacks: ['I can plan three days.', 'Looking twice adds nothing.'], smallWinText: 'List the next three days of food and fares. Only those three.',
  },
  {
    kind: 'message', match: /\b(repl\w*|text\w*|seen|messag\w*|chat|friends?|mad|ghost\w*|crush|call|dm|unread)\b/i,
    roomTitle: 'Still No Reply', hazardMix: ['pings', 'ghost_platforms'], blockLabel: 'DRAFTS', heatLabel: 'SILENCE', pingText: 'seen 2:14',
    accentHex: '#6de4ff', bgTintHex: '#122435', spiritLine: 'They hate you now. Obviously.',
    spiritComebacks: ['Quiet is not an answer.', 'I can ask them once.'], smallWinText: 'Send one plain "hey, thinking of you", then put the phone face down.',
  },
  {
    kind: 'deadline', match: /\b(due|deadline|thesis|slides?|exam\w*|quiz|report|essay|project|submit\w*|defen[sc]e|presentation|homework|assignment|work)\b/i,
    roomTitle: 'Due Soon', hazardMix: ['clutter', 'pings', 'rising_heat'], blockLabel: 'DRAFTS', heatLabel: 'DUE', pingText: 'unopened!',
    accentHex: '#ffb35c', bgTintHex: '#2a1820', spiritLine: 'You should have started weeks ago.',
    spiritComebacks: ['Starting now still counts.', 'One ugly draft first.'], smallWinText: 'Open the file and write one ugly heading. Stop there if you like.',
  },
];
const ANY_WORRY: WorryTemplate = {
  kind: 'general', match: /./, roomTitle: 'Loose Thoughts', hazardMix: ['clutter', 'ghost_platforms'], blockLabel: 'WHATIF', heatLabel: 'SOON', pingText: 'what if?',
  accentHex: '#c9a7ff', bgTintHex: '#1d1930', spiritLine: 'Think about it one more time.',
  spiritComebacks: ['Once was enough.', 'I will write it down.'], smallWinText: 'Write the worry on paper, then drink a glass of water.',
};
const DAY = /\b(mon|tues|wednes|thurs|fri|satur|sun)day\b|\b(today|tonight|tomorrow)\b/i;

function worry(req: RequestOf<'compile_worry'>): RawOf<'compile_worry'> {
  const { kind, match: _, ...room } = WORRIES.find((w) => w.match.test(req.worry)) ?? ANY_WORRY;
  const day = req.worry.match(DAY)?.[0];
  return { ...room, playerInDanger: false, heatLabel: day ?? room.heatLabel, reasoning: `Sounds like a ${kind} worry, so the room uses ${room.hazardMix.length} matching hazards.` };
}

/* ---------- entry point ---------- */

function answer(req: DirectorRequest): unknown {
  switch (req.action) {
    case 'spirit_react': return spirit(req);
    case 'world_tweak': return tweak(req);
    case 'compile_worry': return worry(req);
  }
}

export function fallbackDirector<R extends DirectorRequest>(req: R, startedAt = Date.now()): Envelope<R['action']> {
  return envelope(req, finalize(req, answer(req)), { provider: 'fallback', model: 'local-rules' }, startedAt);
}

