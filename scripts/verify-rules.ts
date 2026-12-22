// Checks the replay rules and the save file: scoring, sharing, ghosts, and damaged storage.
import assert from 'node:assert/strict';
import { dailyWhisper, formatTime, newDaily, newEndless, shareText, summitOf, utcDay, type FloorResult } from '../src/game/climb';
import { Engine } from '../src/game/engine';
import { ghostAt, ghostTrackSchema, PathRecorder } from '../src/game/ghost';
import { startLoop } from '../src/game/loop';
import { saves } from '../src/game/save';

const store = new Map<string, string>();
globalThis.localStorage = {
  getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v); }, removeItem: (k: string) => { store.delete(k); },
} as Storage;

const floor = (over: Partial<FloorResult> = {}): FloorResult => ({ seconds: 40, lanterns: 2, lanternTotal: 2, stumbles: [0, 0, 0, 0], ...over });
const checks: [string, () => void][] = [];
const check = (name: string, run: () => void) => { checks.push([name, run]); };

check('the daily seed is the UTC date, whatever the local time zone', () => {
  assert.equal(utcDay(Date.parse('2026-03-01T23:59:59Z')), '2026-03-01');
  assert.equal(utcDay(Date.parse('2026-03-01T23:59:59-08:00')), '2026-03-02');
  const lines = [1, 2, 3].map((n) => dailyWhisper({ ...newDaily('2026-03-01'), floor: n }));
  assert.equal(new Set(lines).size, 3);
});

check('times never round up into an impossible minute', () => {
  assert.equal(formatTime(59.99, true), '0:59.9');
  assert.equal(formatTime(60), '1:00');
  assert.equal(formatTime(161.34, true), '2:41.3');
});

check('the share grid shows calm, stumbles and lanterns, and nothing else', () => {
  const text = shareText({ date: '2026-03-01', seconds: 125, floors: [floor(), floor({ stumbles: [0, 1, 3, 0], lanterns: 1 }), floor({ lanterns: 0 })] });
  assert.equal(text, 'OVERTHINK Daily Climb 2026-03-01\n2:05.0 · 3/6 lanterns\n🧺 🟩🟩🟩🟩 🏮🏮\n💬 🟩🟨🟧🟩 🏮▫️\n🌇 🟩🟩🟩🟩 ▫️▫️');
});

check('endless height and score only grow with progress', () => {
  const climb = { ...newEndless(), floor: 3, done: [floor(), floor({ lanterns: 1 })] };
  assert.deepEqual(summitOf(climb), { floor: 3, metres: 24, score: 390 });
  assert.deepEqual(summitOf(climb, 0.5, 1), { floor: 3, metres: 30, score: 500 });
});

check('a ghost follows the recorded path, and an hour of play still fits', () => {
  const walk = new PathRecorder();
  for (let f = 0; f < 60 * 10; f++) walk.step(1 / 60, f / 6, 200);
  const pose = ghostAt(walk.track(), 5)!;
  assert.ok(Math.abs(pose.x - 50) < 3 && pose.y === 200, JSON.stringify(pose));
  assert.equal(ghostAt(walk.track(), 11), null);
  const long = new PathRecorder();
  for (let f = 0; f < 60 * 3600; f++) long.step(1 / 60, f / 60, 0);
  ghostTrackSchema.parse(long.track());
  assert.ok(Math.abs(ghostAt(long.track(), 1800)!.x - 1800) < 6);
});

check('a trip back to a checkpoint is a blink, not a slide', () => {
  const walk = new PathRecorder();
  for (let f = 0; f < 20; f++) walk.step(1 / 60, f < 10 ? 500 : 40, 100);
  for (let t = 0; t < 0.3; t += 0.01) assert.ok([500, 40].includes(ghostAt(walk.track(), t)!.x));
});

check('the clock waits for a spirit to answer, and not a moment longer', () => {
  const game = new Engine();
  game.startDaily();
  game.paused = false;
  const secondOf = (talk: Engine['talk']) => {
    const before = game.hud().readout;
    game.talk = talk;
    for (let f = 0; f < 90; f++) game.update(1 / 60);
    return before !== game.hud().readout;
  };
  assert.equal(secondOf('waiting'), false);
  assert.equal(secondOf('answered'), true);
  assert.equal(secondOf(null), true);
});

check('a failed frame is skipped, and a room that keeps failing is left once', () => {
  let next: FrameRequestCallback = () => {}, ticks = 0, stuck = 0, broken = false;
  globalThis.requestAnimationFrame = (fn) => { next = fn; return 1; };
  const real = console.error, logged: unknown[] = [];
  console.error = (...args) => { logged.push(args); };
  startLoop(() => { ticks++; if (broken) throw new Error('test'); }, () => { stuck++; });
  const run = (frames: number) => { for (let f = 0; f < frames; f++) next(performance.now()); };
  broken = true; run(1); broken = false; run(5);
  assert.deepEqual([ticks, stuck], [6, 0]);
  broken = true; run(100);
  console.error = real;
  assert.deepEqual([ticks, stuck, logged.length], [106, 1, 2]);
});

check('damaged saves lose only the damaged part', () => {
  for (const bad of ['{oops', 'null', '[]', '42', '""']) {
    store.set('overthink.save.v1', bad);
    assert.deepEqual(saves.progress.read(), { version: 1, cleared: [], lanterns: [], scrap: 8, tools: [], notes: {}, pins: [] }, bad);
  }
  store.set('overthink.save.v1', JSON.stringify({ version: 1, cleared: [1, 'two', 2], lanterns: ['a', null], scrap: -4, tools: ['fast_mute', 'laser'], pins: [{ id: 'worry-x', spec: {} }] }));
  const { cleared, lanterns, scrap, tools, pins } = saves.progress.read();
  assert.deepEqual({ cleared, lanterns, scrap, tools, pins }, { cleared: [1, 2], lanterns: ['a'], scrap: 8, tools: ['fast_mute'], pins: [] });
  store.set('overthink.records.v1', JSON.stringify({ daily: { date: 'yesterday' }, endless: { floor: 4, metres: 40, score: 500 } }));
  assert.deepEqual(saves.records.read(), { daily: null, endless: { floor: 4, metres: 40, score: 500 }, paused: null });
});

check('a climb survives the trip through storage', () => {
  const paused = { ...newEndless(), floor: 5, scrap: 12, tools: ['lantern_flow' as const], done: [floor()] };
  saves.records.write({ daily: null, endless: null, paused });
  assert.deepEqual(saves.records.read().paused, paused);
});

check('full or blocked storage never throws', () => {
  globalThis.localStorage = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('full'); }, removeItem() { throw new Error('blocked'); } } as unknown as Storage;
  assert.equal(saves.settings.read().ghost, true);
  saves.settings.write({ muted: true, ghost: false });
  saves.settings.clear();
});

let failed = 0;
for (const [name, run] of checks) {
  try { run(); console.log(`ok    ${name}`); }
  catch (error) { failed++; console.log(`FAIL  ${name}\n      ${error instanceof Error ? error.message : error}`); }
}
if (failed) throw new Error(`${failed} rule checks failed.`);
