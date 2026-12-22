import { BEHAVIORS, CONDITIONS, DirectorSchema, TelemetrySchema } from '../src/game/schema.js';
const S = { type: 'string' }, N = { type: 'number' };
const obj = (p: Record<string, unknown>) => ({ type: 'object', properties: p, required: Object.keys(p), additionalProperties: false });
const JSON_SCHEMA = obj({ whisper: S,
  hollowMutation: obj({ name: S, behaviorMode: { type: 'string', enum: BEHAVIORS }, speedMultiplier: N, hearingMultiplier: N, lightSensitivity: N, mimicChance: N, reasonTag: S }),
  environmentShift: obj({ fogDensity: N, oilDrainMultiplier: N, windX: N, windY: N, tintHex: S }),
  mapActions: { type: 'array', minItems: 1, maxItems: 2, items: obj({ type: { type: 'string', enum: ['spawn_fake_beacon', 'spawn_echo_puddles', 'spawn_ink_snare', 'flood_bridge'] }, count: N, targetDistrict: S }) },
  activeBounty: obj({ id: S, title: S, conditionType: { type: 'string', enum: CONDITIONS }, rewardText: S, bonusOil: N, bonusScore: N }), tacticalTip: S, reasoning: S,
  relicChoices: { type: 'array', minItems: 2, maxItems: 2, items: obj({ id: S, name: S, boonText: S, curseText: S,
    statMods: obj({ oilMaxDelta: N, lightRadiusMult: N, moveSpeedMult: N, decoyChargesDelta: N, hollowDrawMult: N }) }) } });
const SYSTEM = `You direct WICKWARD, a lantern-lit stealth game. Counter the player's habits fairly: runners meet a better listener, decoy users a warier stalker, quiet players an ambusher or mimic. Struggling players (low oil) get mercy.
whisper: poetic omen, max 10 words. name: 1-2 words. reasonTag: under 6 words saying what it now does.
mapActions: 1-2 physical changes countering the habits. For flood_bridge set targetDistrict to a district name; otherwise use "". count 1-2.
activeBounty: a fair optional goal; bonusOil 15-35, bonusScore 150-400. tacticalTip: one short helpful routing sentence using oil, nextDistrict or a hazard.
reasoning: one line citing the telemetry numbers that caused your choices.
Ranges: speed .85-1.35, hearing .7-1.5, light .7-1.5, mimic 0-.45, fog .65-.96, drain .8-1.35, wind -1..1, tintHex a very dark color.
Exactly 2 different relics, each a real boon and real curse whose text matches statMods: oilMaxDelta -25..25, lightRadiusMult .75-1.3, moveSpeedMult .85-1.2, decoyChargesDelta -1..1, hollowDrawMult .8-1.3 (higher is worse).`;
async function post(url: string, headers: Record<string, string>, body: unknown) {
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body), signal: AbortSignal.timeout(4500) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}
async function gemini(user: string) {
  const key = process.env.GEMINI_API_KEY; if (!key) throw new Error('no key');
  const d = await post('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent', { 'x-goog-api-key': key }, {
    system_instruction: { parts: [{ text: SYSTEM }] }, contents: [{ role: 'user', parts: [{ text: user }] }],
    generationConfig: { responseMimeType: 'application/json', responseJsonSchema: JSON_SCHEMA, thinkingConfig: { thinkingLevel: 'MINIMAL' } } });
  return d.candidates[0].content.parts.map((p: { text?: string }) => p.text ?? '').join('');
}
async function groq(user: string) {
  const key = process.env.GROQ_API_KEY; if (!key) throw new Error('no key');
  const d = await post('https://api.groq.com/openai/v1/chat/completions', { Authorization: `Bearer ${key}` }, {
    model: 'openai/gpt-oss-20b', reasoning_effort: 'low', messages: [{ role: 'system', content: SYSTEM }, { role: 'user', content: user }],
    response_format: { type: 'json_schema', json_schema: { name: 'director', strict: true, schema: JSON_SCHEMA } } });
  return d.choices[0].message.content;
}
export async function POST(req: Request) {
  const input = TelemetrySchema.safeParse(await req.json().catch(() => null));
  if (!input.success) return Response.json({ error: 'bad telemetry' }, { status: 400 });
  const started = Date.now();
  for (const [provider, run, model] of [['gemini', gemini, 'gemini-3.5-flash-lite'], ['groq', groq, 'openai/gpt-oss-20b']] as const) {
    try {
      const body = DirectorSchema.parse(JSON.parse(await run(JSON.stringify(input.data))));
      return Response.json({ ...body, meta: { provider, model, latencyMs: Date.now() - started, telemetrySnapshot: input.data } });
    } catch (e) { console.warn(provider, String(e)); }
  }
  return Response.json({ error: 'director unavailable' }, { status: 503 });
}
