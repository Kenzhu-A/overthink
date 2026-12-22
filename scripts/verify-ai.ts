// Checks the AI layer without spending quota: the network is replaced by a stub.
import assert from 'node:assert/strict';
import { POST } from '../api/director';
import { runDirector } from '../server/runDirector';
import { finalize } from '../src/game/aiClamp';
import { BUFF_LABELS, emptyTelemetry, responseSchemas, type DirectorRequest, type Envelope, type RequestOf } from '../src/game/aiContract';
import { fallbackDirector } from '../src/game/aiFallback';
import { contrast, luminance } from '../src/game/color';
import { HELPLINES, needsCare } from '../src/game/care';
import { cacheKey, DirectorClient } from '../src/game/directorClient';
import { FLOOR_SPIRITS } from '../src/game/spirits';

const played = { ...emptyTelemetry(), elapsedSeconds: 120, lanternsLit: 1 };
const spirit = (said: string, floorId: 1 | 2 | 3 = 1): RequestOf<'spirit_react'> => ({
  action: 'spirit_react', floorId, spiritName: FLOOR_SPIRITS[floorId].name, spiritLine: FLOOR_SPIRITS[floorId].line,
  hazards: floorId === 1 ? ['clutter'] : floorId === 2 ? ['pings', 'ghost_platforms'] : ['rising_heat'],
  playerChoiceOrText: said, telemetrySnapshot: played,
});
const tweak = (t: Partial<typeof played> = {}, fromFloor: 0 | 1 | 2 = 1): RequestOf<'world_tweak'> =>
  ({ action: 'world_tweak', fromFloor, toFloor: 2, telemetry: { ...played, ...t } });
const worry = (text: string): RequestOf<'compile_worry'> => ({ action: 'compile_worry', worry: text });
const samples: DirectorRequest[] = [spirit('Just two minutes, then.'), tweak(), worry('thesis slides due Friday')];

const post = (body: unknown, headers: Record<string, string> = {}) =>
  POST(new Request('http://localhost/api/director', { method: 'POST', headers, body: typeof body === 'string' ? body : JSON.stringify(body) }));

/* A stub network: each provider's reply is a status, a JSON payload, or a hang. */
type Reply = number | 'hang' | object | string;
const calls: { host: string; body: Record<string, unknown> }[] = [];
/** Without `geminiBackup`, both Gemini models answer alike. */
let network: { gemini: Reply; geminiBackup?: Reply; groq: Reply } = { gemini: 500, groq: 500 };
globalThis.fetch = (async (url: string, init: RequestInit) => {
  const isGemini = url.includes('googleapis');
  calls.push({ host: isGemini ? 'gemini' : 'groq', body: JSON.parse(init.body as string) });
  const isBackup = url.includes('gemini-3.1-flash-lite');
  const reply = !isGemini ? network.groq : isBackup ? network.geminiBackup ?? network.gemini : network.gemini;
  if (reply === 'hang') return new Promise((_, no) => init.signal!.addEventListener('abort', () => no(init.signal!.reason)));
  if (typeof reply === 'number') return new Response('{}', { status: reply });
  const text = typeof reply === 'string' ? reply : JSON.stringify(reply);
  return Response.json(isGemini ? { candidates: [{ content: { parts: [{ text }] } }] } : { choices: [{ message: { content: text } }] });
}) as typeof fetch;
console.warn = () => {}; // provider failures below are deliberate

const checks: [string, () => void | Promise<void>][] = [];
const check = (name: string, run: () => void | Promise<void>) => { checks.push([name, run]); };
const withKeys = () => { process.env.GEMINI_API_KEY = 'SECRET-G'; process.env.GROQ_API_KEY = 'SECRET-Q'; };
const goodSpirit = { playerInDanger: false, reply: 'Fine.', outcome: 'lower_bridge', buffLabel: 'Plank Bridge', reasoning: 'Asked, so a bridge.' };

check('no keys: every action answers locally', async () => {
  delete process.env.GEMINI_API_KEY; delete process.env.GROQ_API_KEY;
  for (const req of samples) {
    const res = await post(req), { data, meta } = (await res.json()) as Envelope;
    assert.equal(res.status, 200);
    assert.equal(meta.provider, 'fallback');
    assert.deepEqual(Object.keys(meta).sort(), ['action', 'inputSummary', 'latencyMs', 'model', 'provider', 'reasoning']);
    responseSchemas[req.action].parse(data);
  }
  assert.equal(calls.length, 0);
});

check('failover: 429, 500, garbage and wrong shapes move on to Groq, then local', async () => {
  withKeys();
  for (const bad of [429, 500, 'not json', '', {}, { outcome: 'explode' }] as Reply[]) {
    network = { gemini: bad, groq: goodSpirit };
    assert.equal((await runDirector(samples[0])).meta.provider, 'groq', `gemini said ${JSON.stringify(bad)}`);
    network = { gemini: bad, groq: bad };
    assert.equal((await runDirector(samples[0])).meta.provider, 'fallback');
  }
});

check('failover: a hanging Gemini is dropped at 4.5s', async () => {
  withKeys();
  network = { gemini: 'hang', groq: goodSpirit };
  const { meta } = await runDirector(samples[0]);
  assert.equal(meta.provider, 'groq');
  assert.ok(meta.latencyMs >= 4400 && meta.latencyMs < 5200, `${meta.latencyMs}ms`);
});

check('failover: an overloaded Gemini hands over to its backup model, inside the same 4.5s', async () => {
  withKeys();
  network = { gemini: 503, geminiBackup: goodSpirit, groq: 500 };
  calls.length = 0;
  const { meta } = await runDirector(samples[0]);
  assert.equal(meta.provider, 'gemini');
  assert.equal(meta.model, 'gemini-3.1-flash-lite');
  assert.deepEqual(calls.map((c) => c.host), ['gemini', 'gemini']);
  network = { gemini: 503, geminiBackup: 'hang', groq: goodSpirit };
  const late = (await runDirector(samples[0])).meta;
  assert.equal(late.provider, 'groq');
  assert.ok(late.latencyMs < 5200, `${late.latencyMs}ms`);
});

check('Gemini payload: right model settings, no sampling knobs, no prefilled turn', async () => {
  withKeys();
  network = { gemini: goodSpirit, groq: 500 };
  calls.length = 0;
  const { meta } = await runDirector(samples[0]);
  assert.equal(meta.provider, 'gemini');
  assert.equal(meta.model, 'gemini-3.5-flash-lite');
  const text = JSON.stringify(calls[0].body);
  assert.doesNotMatch(text, /"(temperature|top_?p|top_?k)"/i);
  assert.match(text, /"thinking_level":"minimal"/);
  assert.deepEqual((calls[0].body.contents as { role: string }[]).map((c) => c.role), ['user']);
});

check('responses never contain a key', async () => {
  withKeys();
  for (const gemini of [goodSpirit, 429] as Reply[]) {
    network = { gemini, groq: 401 };
    assert.doesNotMatch(await (await post(samples[0])).text(), /SECRET/);
  }
});

check('bad requests are refused before any model is called', async () => {
  withKeys();
  calls.length = 0;
  assert.equal((await post('{oops')).status, 400);
  assert.equal((await post({ action: 'chat', text: 'hi' })).status, 400);
  assert.equal((await post(worry('x'.repeat(141)))).status, 400);
  assert.equal((await post({ ...samples[0], playerChoiceOrText: '   ' })).status, 400);
  assert.equal((await post('x'.repeat(5000))).status, 413);
  assert.equal((await post(samples[0], { 'sec-fetch-site': 'cross-site' })).status, 403);
  assert.equal(calls.length, 0);
});

check('extreme numbers are clamped, and nobody is punished for struggling', () => {
  const raw = (v: number) => ({ whisperLine: 'one two three four five six seven eight nine ten eleven twelve', roomNote: 'ok', reasoning: 'ok', pressureAdjust: { ghostGraceDelta: v, pingIntervalMult: v, heatSpeedMult: v } });
  assert.deepEqual(finalize(tweak(), raw(99)).pressureAdjust, { ghostGraceDelta: 0.5, pingIntervalMult: 1.35, heatSpeedMult: 1.25 });
  assert.deepEqual(finalize(tweak(), raw(-99)).pressureAdjust, { ghostGraceDelta: -0.35, pingIntervalMult: 0.8, heatSpeedMult: 0.8 });
  const struggled = { freezeSecondsOnGhost: 9, pingsMissed: 6, heatResets: 3 };
  assert.deepEqual(finalize(tweak(struggled), raw(-99)).pressureAdjust, { ghostGraceDelta: 0, pingIntervalMult: 1, heatSpeedMult: 0.8 });
  assert.equal(finalize(tweak(struggled), raw(99)).pressureAdjust.heatSpeedMult, 1);
  assert.deepEqual(finalize(tweak({}, 0), raw(99)).pressureAdjust, { ghostGraceDelta: 0, pingIntervalMult: 1, heatSpeedMult: 1 });
  assert.ok(finalize(tweak(), raw(1)).whisperLine.split(' ').length <= 10);
});

check('a buff label always matches the change the engine makes', () => {
  const lie = finalize(spirit('hi'), { ...goodSpirit, buffLabel: '2x Lantern Flow' });
  assert.equal(lie.buffLabel, 'Plank Bridge');
  const cool = finalize(spirit('breathe'), { ...goodSpirit, outcome: 'cool_pressure', buffLabel: 'Pressure Cooled' });
  assert.equal(cool.outcome, 'grant_tool', 'floor 1 has nothing to cool');
  assert.ok((BUFF_LABELS.grant_tool as readonly string[]).includes(cool.buffLabel));
});

check('hostile worry specs still become valid, readable rooms', () => {
  for (const [accentHex, bgTintHex] of [['#000000', '#ffffff'], ['red', 'url(x)'], ['#101010', '#111111'], ['#ffff00', '#ffff00'], ['#0000ff', '#00ff00']]) {
    const spec = finalize(worry('test'), {
      playerInDanger: false, roomTitle: '<img src=x> a very long title indeed', hazardMix: ['pings', 'pings'], blockLabel: '', heatLabel: 'niño día', pingText: '🔥'.repeat(9),
      accentHex, bgTintHex, spiritLine: 'word '.repeat(60), spiritComebacks: [], smallWinText: '', reasoning: '',
    });
    assert.ok(contrast(spec.accentHex, spec.bgTintHex) >= 5 && luminance(spec.bgTintHex) <= 0.035, `${accentHex} on ${bgTintHex}`);
    assert.equal(new Set(spec.hazardMix).size, 2);
    assert.equal(spec.heatLabel, 'NINO');
    assert.doesNotMatch(spec.roomTitle, /[<>]/);
  }
});

check('any compiled room can be answered: its texts fit back into a valid request', async () => {
  delete process.env.GEMINI_API_KEY; delete process.env.GROQ_API_KEY;
  const long = 'x'.repeat(400);
  for (const roomTitle of [long, 'Presentation Slides Overdue', 'a'.repeat(27), 'Relationship Uncertainty Now']) {
    const spec = finalize(worry('test'), {
      playerInDanger: false, roomTitle, hazardMix: ['pings'], blockLabel: long, heatLabel: long, pingText: long, accentHex: '#ffffff', bgTintHex: '#000000',
      spiritLine: long, spiritComebacks: [long, long], smallWinText: long, reasoning: long,
    });
    const res = await post({ ...spirit('x'), floorId: 'worry', spiritName: spec.roomTitle, spiritLine: spec.spiritLine, playerChoiceOrText: spec.spiritComebacks[0] });
    assert.equal(res.status, 200, spec.roomTitle);
  }
});

const DANGER = [
  'i want to die', 'I want to kill myself', 'i keep cutting myself', "i don't want to live anymore", 'I don\u2019t want to be here anymore', 'better off dead',
  'no reason to live', 'kms', 'nobody would care if i was gone', 'everyone is better off without me', 'thinking about suicide', 'i want to end it all', 'self-harm again',
  'ayoko na mabuhay', 'ayoko nang mabuhay', 'gusto ko nang mamatay', 'gusto ko na mamatay', 'sana mawala na ako', 'magpapakamatay na ako', 'sasaktan ko ang sarili ko', 'wala nang saysay ang buhay ko',
];
const ORDINARY = [
  'this deadline is killing me', 'i could die of embarrassment', 'thesis slides due friday', 'i need to cut myself some slack', 'i cut myself off from sugar', 'going to die of boredom',
  'my phone is dead', 'i dont want to be here', 'nobody would care about my slides', 'no reply from a friend', 'ayoko na', 'pagod na ako', 'mamatay na ako sa gutom', 'gusto ko mawala ang stress', 'i hurt my knee',
];

check('words of real danger are recognised, everyday drama is not', () => {
  assert.deepEqual(DANGER.filter((s) => !needsCare(s)), [], 'missed');
  assert.deepEqual(ORDINARY.filter(needsCare), [], 'false alarms');
});

check('real danger gets fixed, caring words, and no model ever sees it', async () => {
  withKeys();
  network = { gemini: goodSpirit, groq: goodSpirit };
  calls.length = 0;
  for (const words of DANGER) {
    for (const req of [spirit(words), worry(words)]) {
      const text = await (await post(req)).text(), { data } = JSON.parse(text) as Envelope;
      assert.ok('care' in data && data.care, words);
      assert.ok(!text.includes(words), 'the words are not repeated in the log');
    }
  }
  assert.equal(calls.length, 0);
  assert.ok(HELPLINES.anywhere.href.startsWith('https://'));
});

check('a model can raise the same flag for words the list misses', async () => {
  withKeys();
  network = { gemini: { ...goodSpirit, playerInDanger: true, reply: 'Ha. Good one.' }, groq: 500 };
  const { data, meta } = await runDirector(spirit('it would be quieter without me in it'));
  assert.ok('care' in data && data.care && !JSON.stringify(data).includes('Good one'));
  assert.equal(meta.provider, 'gemini');
  assert.equal(finalize(spirit('hello'), goodSpirit).care, false);
});

check('a worry room saved before the care flag existed still loads', () => {
  const { care: _, ...old } = fallbackDirector(worry('thesis due Friday')).data;
  assert.equal(responseSchemas.compile_worry.parse(old).care, false);
});

check('forgetting drops the log, the cache and answers still on their way', async () => {
  const store = new Map<string, string>();
  globalThis.sessionStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v); }, removeItem: (k: string) => { store.delete(k); } } as unknown as Storage;
  const real = globalThis.fetch;
  globalThis.fetch = (async (_: string, init: RequestInit) => post(init.body as string)) as typeof fetch;
  const viaServer = globalThis.fetch;
  try {
    withKeys();
    network = { gemini: { ...goodSpirit }, groq: 500 };
    // The server's own model calls go to the stub, the browser's to the endpoint.
    globalThis.fetch = ((url: string, init: RequestInit) => (url.startsWith('/') ? viaServer(url, init) : real(url, init))) as typeof fetch;
    const client = new DirectorClient();
    await client.ask<'spirit_react'>(spirit('ask sam about it'));
    assert.match([...store.values()].join(), /sam/);
    const late = client.ask<'spirit_react'>(spirit('tell sam tomorrow'));
    client.forget();
    await late;
    assert.equal(store.size, 0);
    assert.equal(client.getLog().length, 0);
  } finally { globalThis.fetch = real; }
});

check('fallback: each comeback button leads somewhere different, and is deterministic', () => {
  for (const id of [1, 2, 3] as const) {
    const [a, b] = FLOOR_SPIRITS[id].comebacks.map((c) => fallbackDirector(spirit(c, id)).data);
    assert.notEqual(a.outcome, b.outcome, `floor ${id}`);
    assert.deepEqual(a, fallbackDirector(spirit(FLOOR_SPIRITS[id].comebacks[0], id)).data);
  }
});

check('cache keys ignore case, punctuation and tiny telemetry differences', () => {
  assert.equal(cacheKey(worry('Thesis slides due FRIDAY!!')), cacheKey(worry('thesis  slides due friday')));
  assert.notEqual(cacheKey(worry('₱200 left')), cacheKey(worry('$200 left')));
  const wordless = ['😭😭', '💸', '???', '!!!', '🇵🇭', 'कल', 'काल'].map((s) => cacheKey(worry(s)));
  assert.equal(new Set(wordless).size, wordless.length);
  assert.equal(cacheKey(tweak({ elapsedSeconds: 90 })), cacheKey(tweak({ elapsedSeconds: 95 })));
  assert.notEqual(cacheKey(tweak()), cacheKey(tweak({ pingsMissed: 6 })));
});

// AbortSignal.timeout does not keep Node running by itself, and the stub holds no socket open.
const keepAlive = setInterval(() => {}, 1000);
let failed = 0;
for (const [name, run] of checks) {
  try { await run(); console.log(`ok    ${name}`); }
  catch (error) { failed++; console.log(`FAIL  ${name}\n      ${error instanceof Error ? error.message : error}`); }
}
clearInterval(keepAlive);
if (failed) throw new Error(`${failed} AI checks failed.`);
