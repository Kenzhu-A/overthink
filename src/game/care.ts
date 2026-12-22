// What happens when a player's words sound like real danger. The game stops playing a
// character: fixed, kind words replace the AI's, and the interface shows where to find a person.
// Word lists always miss some phrasings, so the models are asked to raise the same flag.
import type { DirectorRequest, ResponseOf } from './aiContract.js';

/** Helplines, checked against findahelpline.com in December 2026. */
export const HELPLINES = {
  anywhere: { label: 'findahelpline.com', href: 'https://findahelpline.com' },
  philippines: [{ label: '1553', href: 'tel:1553' }, { label: '0919-057-1553', href: 'tel:+639190571553' }],
} as const;

/** Matched against lower-case words without apostrophes or punctuation. */
const DANGER: readonly RegExp[] = [
  // English
  /\bsuicid/, /\bkms\b/, /\bself ?harm/,
  /\b(kill|hurt|harm|hang)(ing)? my ?self\b(?! laughing)/,
  /\bcut(ting)? my ?self\b(?! (some|a|off|shaving|out|in|down|short)\b)/,
  /\bend(ing)? (my life|it all)\b/, /\btak(e|ing) my (own )?life\b/,
  /\b(wants?|wanna|wish i could|rather) (to )?die\b/, /\bgoing to die\b(?! (of|from|if|when|in|at|on|laughing|tomorrow)\b)/,
  /\b(dont|do not|didnt|no longer) (want to|wanna) (live|exist|be alive|be here any ?more|wake up any ?more)\b/,
  /\b(better off|rather be|wish i (was|were)) dead\b/, /\bbetter off without me\b/, /\bwish i (was|were) never born\b/,
  /\b(no|any) (reason|point) (to|in) (live|living|being alive)\b/, /\bnothing (left )?to live for\b/,
  /\b(cant|cannot) go on living\b/, /\btired of (living|being alive)\b/, /\bnot worth living\b/,
  /\bno ?(body|one) would (care|notice|miss me|mind)( if i (was|were|am) (gone|dead)| if i (died|disappeared|vanished))\b/,
  // Filipino
  /\bmagpa(pa)?kamatay\b/, /\b(gusto|nais) ko (\S+ ){0,2}mamatay\b/, /\bmamatay na (lang )?(sana )?ako\b(?! sa\b)/,
  /\b(ayoko|ayaw ko) (\S+ ){0,2}mabuhay\b/, /\b(ayoko|ayaw ko) na sa mundo\b/, /\bpagod na (ako|akong) (nang )?mabuhay\b/,
  /\bwala(ng| nang| na akong) (saysay|kwenta|silbi)( ang| ng)? (aking )?buhay\b/, /\bmawala na (lang )?(sana )?ako( sa mundo)?$/,
  /\b(papatayin|patayin|sasaktan|saktan|sinasaktan) ko (ang )?(aking )?sarili\b/,
];

export function needsCare(text: string): boolean {
  const words = text.normalize('NFKC').toLowerCase().replace(/['\u2018\u2019\u02bc]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  return DANGER.some((pattern) => pattern.test(words));
}

/** Only two requests carry the player's own words. */
export function inDanger(req: DirectorRequest): boolean {
  switch (req.action) {
    case 'spirit_react': return needsCare(req.playerChoiceOrText);
    case 'compile_worry': return needsCare(req.worry);
    case 'world_tweak': return false;
  }
}

const REASONING = 'These words sounded like real danger, so fixed, caring words replaced the AI.';

/** The gate still opens. Nobody has to say the right thing first. */
export const CARE_SPIRIT: ResponseOf<'spirit_react'> = {
  care: true,
  reply: 'I will stop pretending now. You matter. Please do not carry this alone.',
  outcome: 'lower_bridge',
  buffLabel: 'Plank Bridge',
  reasoning: REASONING,
};

/** A quiet room: nothing chases, nothing rises, and no worry is repeated back. */
export const CARE_ROOM: ResponseOf<'compile_worry'> = {
  care: true,
  roomTitle: 'Stay A While',
  hazardMix: ['clutter', 'ghost_platforms'],
  blockLabel: 'HEAVY',
  heatLabel: 'SLOW',
  pingText: 'hello',
  accentHex: '#ffd27a',
  bgTintHex: '#1d1930',
  spiritLine: 'You do not have to carry this alone.',
  spiritComebacks: ['I can tell one person.', 'I will stay a while.'],
  smallWinText: 'Please talk to someone you trust, or a free helpline. You matter.',
  reasoning: REASONING,
};
