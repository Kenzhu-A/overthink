import type { Relic } from './schema';
import type { State } from './types';
export type Play = 'daily' | 'deep' | 'blind';
export const MODES: [Play, string, string][] = [['daily', 'Daily Tide', 'Same islands for everyone today'], ['deep', 'Deep Descent', 'Endless, darker nights'], ['blind', 'Blind Wick', 'One wick, small lantern, double stamps']];
export const NIGHT_TINTS = ['#0d1522', '#120f24', '#1a0d1f', '#1c0a12', '#050608'];
export const today = () => new Date().toISOString().slice(0, 10);
export function risk(r: Relic): Relic { // Blind Wick: every curse bites 50% harder
  const m = r.statMods, low = (v: number) => (v < 1 ? 1 - (1 - v) * 1.5 : v);
  return { ...r, statMods: { oilMaxDelta: m.oilMaxDelta < 0 ? m.oilMaxDelta * 1.5 : m.oilMaxDelta, lightRadiusMult: low(m.lightRadiusMult), moveSpeedMult: low(m.moveSpeedMult),
    decoyChargesDelta: m.decoyChargesDelta, hollowDrawMult: m.hollowDrawMult > 1 ? 1 + (m.hollowDrawMult - 1) * 1.5 : m.hollowDrawMult } };
}
export interface Codex { relics: Record<string, string>; mutations: Record<string, string>; best: number; fastest: number; stamps: number; streak: number; longest: number; lastDaily: string; dailyBest: number; dailyDate: string }
const blank: Codex = { relics: {}, mutations: {}, best: 0, fastest: 0, stamps: 0, streak: 0, longest: 0, lastDaily: '', dailyBest: 0, dailyDate: '' };
export function loadCodex(): Codex {
  try { return { ...blank, ...JSON.parse(localStorage.getItem('ww:codex') || '{}') }; } catch { return { ...blank }; }
}
const save = (c: Codex) => { try { localStorage.setItem('ww:codex', JSON.stringify(c)); } catch { /* private mode */ } };
export function witness(kind: 'relics' | 'mutations', name: string, note: string) { const c = loadCodex(); c[kind] = { ...c[kind], [name]: note }; save(c); }
export const score = (s: State) => s.tel.beaconsLit * 100 + s.bonus + (s.status === 'won' ? Math.round(s.tel.oil) + s.player.wicks * 50 : 0);
const dayBefore = (d: string) => new Date(Date.parse(d) - 86400000).toISOString().slice(0, 10);
export const liveStreak = (c: Codex) => (c.lastDaily === today() || c.lastDaily === dayBefore(today()) ? c.streak : 0);
export function recordRun(s: State) {
  const c = loadCodex(), time = s.firstClear;
  c.best = Math.max(c.best, score(s));
  c.stamps += s.tel.beaconsLit * (s.play === 'blind' ? 2 : 1);
  if (time && (!c.fastest || time < c.fastest)) c.fastest = time;
  if (s.play === 'daily' && s.status === 'won') {
    if (c.dailyDate !== s.date) { c.dailyDate = s.date; c.dailyBest = 0; }
    if (!c.dailyBest || s.tel.time < c.dailyBest) c.dailyBest = Math.round(s.tel.time);
    if (c.lastDaily !== s.date) { c.streak = c.lastDaily === dayBefore(s.date) ? c.streak + 1 : 1; c.lastDaily = s.date; }
    c.longest = Math.max(c.longest, c.streak);
  }
  save(c);
}
export function shareText(s: State) {
  const lit = s.world.beacons.filter(b => b.lit).length;
  return `WICKWARD ${MODES.find(m => m[0] === s.play)![1]} ${s.date}\n${'🏮🏮🏮🏮🏮\n'.repeat(s.night - 1)}${'🏮'.repeat(lit)}${'⬛'.repeat(5 - lit)}\n🕯️ ${s.player.wicks} wicks · ⏱ ${Math.round(s.tel.time)}s`;
}
