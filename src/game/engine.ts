import { audio } from './audio';
import { recordRun, risk, today, witness, type Play } from './meta';
import { applyActions } from './hazards';
import { builtInRelics, consult } from './director';
import type { Input, State, Vec } from './types';
import { ARCHETYPES, flood, makeWorld, prng, walkable } from './worldGen';
const DT = 1 / 60, dist = (a: Vec, b: Vec) => Math.hypot(a.x - b.x, a.y - b.y);
export class Engine {
  state: State; input: Input = { x: 0, y: 0, sprint: false, aim: { x: 0, y: 0 }, toss: false, interact: false, flare: false };
  private acc = 0; private stepT = 0;
  private mimicT = 0;
  constructor() { this.state = this.fresh(); }
  private seed = 0;
  private fresh(play: Play = 'daily'): State {
    const date = today(), seed = (this.seed = play === 'daily' ? Number(date.replace(/-/g, '')) : Math.floor(Math.random() * 1e9));
    const world = makeWorld(seed), h = world.islands[2];
    return { phase: 1, shards: 0, extract: 0, bonus: 0, flareCd: 0, reveal: 0, visited: [false, false, false, false, false, true], play, date, night: 1, firstClear: 0, log: [], status: 'title', world, ai: { behaviorMode: 'patrol', speed: 68, hearingRadius: 260, lightSensitivity: 1, aggression: 0.2 },
      player: { x: 0, y: 30, wicks: 3, safe: 0, moving: false, hidden: false },
      hollow: { x: h.x, y: h.y, vx: 0, vy: 0, target: { x: 0, y: 0 }, stun: 3 },
      decoy: null, charges: 2, due: false, tip: '', alert: 0, ripples: [], tel: { time: 0, beaconsLit: 0, oil: 100, hits: 0, sprintTime: 0, decoys: 0, distSum: 0, flares: 0, closest: 9999 }, mods: { oilMax: 100, light: 1, speed: 1, draw: 1 },
      env: { fogDensity: 0.94, oilDrainMultiplier: 1, windX: 0, windY: 0, tintHex: '#0d1522' }, hazards: [], sunk: null, bounty: null, toast: null, director: null, mimic: 0, mimicking: false, pending: 0, ignite: 0, inbox: [], offer: null, relics: 0,
      whisper: 'Wake the five stones.', whisperId: 1, shake: 0, hitstop: 0, time: 0 };
  }
  start(play: Play) { this.state = this.fresh(play); this.state.status = 'playing';
    if (play === 'blind') { this.state.player.wicks = 1; this.state.mods.light = 0.7; this.state.ai.speed = 82; } this.input.toss = this.input.interact = this.input.flare = false; this.acc = 0; this.say(`${ARCHETYPES[this.state.world.arch]}. Wake the stones, then return.`); }
  private say(t: string) { this.state.whisper = t; this.state.whisperId++; }
  private ask(district: number) {
    const s = this.state, t = s.tel; s.pending++; s.ignite = 1.2; s.due = true;
    const profile = `sprinting ${Math.round((100 * t.sprintTime) / t.time)}% of the time, ${t.decoys} chimes, oil ${Math.round(t.oil)}, ${t.hits} hits`;
    void consult({ mode: s.ai.behaviorMode, nightNumber: s.night, districtName: s.world.beacons[district].name, beaconsLit: t.beaconsLit,
      oilPercent: Math.round((t.oil / s.mods.oilMax) * 100), sprintRatio: +(t.sprintTime / t.time).toFixed(2), decoysUsed: t.decoys,
      avgDistanceToHollow: Math.round(t.distSum / (t.time * 60)), relicsHeld: s.relics, flaresFired: t.flares, closestCall: Math.round(t.closest), nextDistrict: s.world.beacons.find(b => !b.lit)?.name ?? 'Ferry Gate', runSeed: this.seed,
      lastActionSummary: `Lit ${s.world.beacons[district].name}; hit ${t.hits} times.` }, district).then(a => { s.pending--; s.inbox.push({ ...a, profile }); });
  }
  private adapt() {
    const s = this.state, { r, meta, profile } = s.inbox.shift()!, m = r.hollowMutation, n = Math.min(s.tel.beaconsLit, 5);
    Object.assign(s.ai, { behaviorMode: m.behaviorMode, speed: Math.min(125 + 6 * s.night, ((68 + 7 * n) * m.speedMultiplier + 6 * (s.night - 1)) * (s.play === 'blind' ? 1.2 : 1)),
      hearingRadius: 260 * m.hearingMultiplier * (1 + 0.08 * (s.night - 1)), lightSensitivity: m.lightSensitivity, aggression: Math.min(1, 0.2 + 0.14 * n) });
    s.mimic = m.mimicChance; s.env = r.environmentShift; 
    const change = applyActions(s, r.mapActions), ai = meta.provider !== 'fallback', bounty = { ...r.activeBounty, state: 'active' as const, progress: 0 };
    if (bounty.conditionType === 'collect_oil_urn' && !s.world.items.some(o => o.kind === 'urn' && !o.taken)) Object.assign(bounty, { conditionType: 'hide_in_reeds', title: 'Hide in the reeds' });
    s.bounty = bounty; s.director = { r, meta, change, t: 3.5 };
    s.log.push({ night: s.night, name: m.name, tag: m.reasonTag, mode: m.behaviorMode, profile, ai, reasoning: r.reasoning, change });
    witness('mutations', m.name, m.reasonTag + (ai ? '' : ' (offline)'));
    if (s.due) this.deal(r.relicChoices, r.tacticalTip, ai);
    this.say(r.whisper); audio.setDread(0);
  }
  private deal(relics: ReturnType<typeof builtInRelics>, tip: string, ai: boolean) {
    const s = this.state;
    s.due = false; s.tip = tip; s.offer = s.play === 'blind' ? relics.map(risk) : relics;
    s.offer.forEach(o => witness('relics', o.name, `${o.boonText}; ${o.curseText}` + (ai ? '' : ' (built-in)')));
    audio.setDread(0);
  }
  private win(type: string) {
    const s = this.state, b = s.bounty; if (!b || b.state !== 'active' || b.conditionType !== type) return;
    b.state = 'done'; s.tel.oil = Math.min(s.mods.oilMax, s.tel.oil + b.bonusOil); s.bonus += b.bonusScore; audio.chime();
    s.toast = { text: `Bounty complete: +${Math.round(b.bonusOil)} oil, +${b.bonusScore} score`, t: 3 };
    [90, 180, 260].forEach(max => s.ripples.push({ x: s.player.x, y: s.player.y, t: 0, max, gold: true }));
    const last = s.log[s.log.length - 1]; if (last) last.result = `Completed "${b.title}"`;
  }
  pick(i: number) {
    const s = this.state, relic = s.offer?.[i]; if (!relic) return;
    const m = relic.statMods, c = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
    s.mods = { oilMax: c(s.mods.oilMax + m.oilMaxDelta, 60, 150), light: c(s.mods.light * m.lightRadiusMult, 0.6, 1.7),
      speed: c(s.mods.speed * m.moveSpeedMult, 0.75, 1.5), draw: c(s.mods.draw * m.hollowDrawMult, 0.6, 1.8) };
    s.tel.oil = Math.min(s.tel.oil, s.mods.oilMax); s.charges = c(s.charges + m.decoyChargesDelta, 0, 4);
    s.relics++; s.offer = null; s.player.safe = 1; this.input.toss = this.input.interact = false;
  }
  private flare() {
    const s = this.state, p = s.player, h = s.hollow, max = s.mods.oilMax;
    if (s.flareCd > 0 || s.tel.oil < max * 0.2) return;
    s.tel.oil -= max * 0.15; s.tel.flares++;
    s.hazards.forEach(o => { if (dist(o, p) < 320) o.found = true; }); s.hazards = s.hazards.filter(o => !(o.type === 'snare' && o.found)); s.flareCd = 4; s.reveal = 3; s.hitstop = 0.1; s.shake = 0.6; audio.flare();
    s.ripples.push({ x: p.x, y: p.y, t: 0, max: 320, gold: true });
    const d = dist(h, p) || 1;
    if (d < 320) { h.x += ((h.x - p.x) / d) * 160; h.y += ((h.y - p.y) / d) * 160; h.vx = h.vy = 0; h.stun = 2.5; this.win('stun_hollow_once'); }
  }
  private clearNight() {
    const s = this.state, tel = s.tel;
    s.bonus += Math.ceil(s.extract) * 10; audio.chime();
    if (!s.firstClear) s.firstClear = Math.round(tel.time);
    if (s.play !== 'deep') { s.status = 'won'; return; }
    s.due = false; s.hazards = []; s.sunk = null; s.bounty = null; s.night++; s.world = makeWorld(this.seed, s.night); s.phase = 1; s.shards = 0; s.decoy = null; s.visited = [false, false, false, false, false, true];
    Object.assign(s.player, { x: 0, y: 30, safe: 2 }); Object.assign(s.hollow, { x: s.world.islands[2].x, y: s.world.islands[2].y, stun: 4 });
    tel.oil = s.mods.oilMax; this.say(`Night ${s.night}. ${ARCHETYPES[s.world.arch]}.`);
  }
  advance(real: number) {
    if (this.state.offer) return;
    this.acc += Math.min(real, 0.1);
    while (this.acc >= DT) { this.tick(); this.acc -= DT; }
  }
  private tick() {
    const s = this.state; s.time += DT; s.shake = Math.max(0, s.shake - DT * 2.5);
    s.ripples.forEach(r => (r.t += DT)); s.ripples = s.ripples.filter(r => r.t < 1.2);
    if (s.status !== 'playing' || s.offer) return;
    if (s.hitstop > 0) { s.hitstop -= DT; return; }
    const p = s.player, h = s.hollow, i = this.input, tel = s.tel;
    tel.time += DT; p.safe -= DT; s.ignite -= DT; tel.distSum += dist(h, p);
    if (s.inbox.length && s.ignite <= 0 && s.phase < 3) { this.adapt(); return; }
    if (s.due && s.ignite <= 0 && s.phase < 3) {
      const next = s.world.beacons.find(b => !b.lit)?.name ?? 'the ferry';
      this.deal(builtInRelics(tel.beaconsLit), `Next: ${next}. Oil ${Math.round(tel.oil)}.`, false); return;
    }
    if ((this.mimicT -= DT) <= 0) { this.mimicT = 4; s.mimicking = Math.random() < s.mimic; }
    const len = Math.hypot(i.x, i.y); p.moving = len > 0.1;
    const run = p.moving && i.sprint, w = s.world;
    p.hidden = !run && w.patches.some(r => dist(p, r) < r.r);
    w.islands.forEach((v, n) => { if (dist(p, v) < v.r * 1.15) s.visited[n] = true; });
    s.flareCd -= DT; s.reveal -= DT; w.braziers.forEach(b => (b.lit -= DT));
    if (i.flare) this.flare();
    tel.closest = Math.min(tel.closest, dist(h, p));
    if (s.director) s.director.t -= DT;
    if (s.toast) s.toast.t -= DT;
    if (s.sunk && (s.sunk.t -= DT) <= 0) { w.bridges[s.sunk.i].flooded = false; s.sunk = null; this.say('The bridge surfaces.'); }
    const fake = s.hazards.find(o => o.type === 'fake' && !o.found && dist(o, p) < 26);
    if (fake) { fake.found = true; tel.oil -= s.mods.oilMax * 0.12; h.target = { x: p.x, y: p.y }; s.alert = 4; s.shake = 0.7; audio.hit(); this.say('A false stone. It drinks your oil.'); }
    if (run && s.bounty?.conditionType === 'no_sprint_to_next_beacon' && s.bounty.state === 'active') s.bounty.state = 'failed';
    if (s.bounty && p.hidden && (s.bounty.progress += DT) > 2) this.win('hide_in_reeds');
    if (s.decoy && s.decoy.fly >= 1 && dist(h, s.decoy) < 90) this.win('use_decoy_distract');
    i.flare = false;
    if (run) for (const q of w.tiles) if (!q.broken && dist(p, q) < 24) {
      q.broken = true; s.ripples.push({ x: q.x, y: q.y, t: 0, max: 300 }); h.target = { x: q.x, y: q.y }; s.alert = 4; audio.bell(); this.say('Glass shrieks. It heard.');
    }
    if (p.moving) {
      const inside = (type: string) => s.hazards.some(o => o.type === type && dist(o, p) < 30);
      const v = ((run ? 215 : 135 * (inside('snare') ? 0.65 : 1)) * s.mods.speed * DT) / Math.max(1, len);
      if (walkable(s.world, { x: p.x + i.x * v, y: p.y })) p.x += i.x * v;
      if (walkable(s.world, { x: p.x, y: p.y + i.y * v })) p.y += i.y * v;
      if ((this.stepT -= DT) <= 0) { this.stepT = run ? 0.24 : 0.42; s.ripples.push({ x: p.x, y: p.y, t: 0, max: (run ? 110 : 38) * (inside('puddle') ? 2 : 1) }); audio.step(); }
      if (run) tel.sprintTime += DT;
    }
    tel.oil = Math.max(0, tel.oil - DT * (run ? 1.6 : 0.6) * s.env.oilDrainMultiplier);
    for (const it of s.world.items) {
      if (it.taken || dist(p, it) > 30 || (it.kind === 'relic' && !i.interact)) continue;
      it.taken = true; audio.bell();
      tel.oil = Math.min(s.mods.oilMax, tel.oil + (it.kind === 'wisp' ? 25 : it.kind === 'urn' ? s.mods.oilMax * 0.2 : it.kind === 'shard' ? 0 : 15));
      if (it.kind === 'urn') this.win('collect_oil_urn');
      if (it.kind === 'urn') s.ripples.push({ x: it.x, y: it.y, t: 0, max: 70, gold: true });
      if (it.kind === 'shard') { s.shards++; this.say('A rune shard hums in your palm.'); }
      if (it.kind === 'relic') { s.charges = Math.min(3, s.charges + 1); this.say('A small brass chime, still warm.'); }
    }
    if (i.interact) {
      for (const f of w.braziers) if (f.lit <= 0 && dist(p, f) < 48) {
        f.lit = 20; s.shake = 0.4; audio.flare(); s.ripples.push({ x: f.x, y: f.y, t: 0, max: 200, gold: true });
        if (dist(h, f) < 230) { h.stun = 3; this.win('stun_hollow_once'); }
      }
      const b = s.world.beacons.find(b => !b.lit && dist(p, b) < 60);
      if (b && s.shards < 2 && w.beacons.filter(x => x.lit).length >= 3) this.say('The stone wants two rune shards.');
      else if (b) {
        b.lit = true; tel.beaconsLit++; tel.oil = Math.min(s.mods.oilMax, tel.oil + 30); s.charges = Math.max(2, s.charges);
        s.hitstop = 0.12; s.shake = 0.5; h.stun = 2; audio.chime(); s.ripples.push({ x: b.x, y: b.y, t: 0, max: 260 });
        this.say(`${b.name} wakes.`);
        this.win('no_sprint_to_next_beacon');
        const count = w.beacons.filter(x => x.lit).length;
        if (count === 5) { s.phase = 3; s.extract = 25; s.offer = null; s.inbox = []; h.stun = 2; this.say('Dawn breaks. Run for the ferry.'); }
        else {
          this.ask(w.beacons.indexOf(b));
          if (count === 3) { s.phase = 2; flood(w, prng(this.seed + s.night)()); s.shake = 0.9; this.say('The tide shifts. A bridge goes under.'); }
        }
      }
    }
    if (i.toss && s.charges > 0) {
      s.charges--; tel.decoys++; audio.bell();
      const dx = i.aim.x - p.x, dy = i.aim.y - p.y, k = Math.min(1, 280 / (Math.hypot(dx, dy) || 1));
      s.decoy = { x: p.x + dx * k, y: p.y + dy * k, from: { x: p.x, y: p.y }, fly: 0, t: 5 };
    }
    i.toss = i.interact = false;
    const dc = s.decoy;
    if (dc) {
      if (dc.fly < 1) dc.fly = Math.min(1, dc.fly + DT * 2.2);
      else { dc.t -= DT; if (Math.floor(dc.t * 1.5) !== Math.floor((dc.t + DT) * 1.5)) s.ripples.push({ x: dc.x, y: dc.y, t: 0, max: 100 }); }
      if (dc.t <= 0) s.decoy = null;
    }
    const ai = s.ai, d = dist(h, p);
    const sees = !p.hidden && d < (90 + tel.oil * 1.1) * ai.lightSensitivity * s.mods.draw * s.mods.light;
    const hears = !p.hidden && p.moving && d < ai.hearingRadius * (s.hazards.some(o => o.type === 'puddle' && dist(o, p) < 30) ? 2 : 1) * s.mods.draw * (run ? 1.6 : ai.behaviorMode === 'sound_hunter' ? 0.8 : 0.45);
    let boost = 0.7;
    s.alert -= DT;
    if (s.phase === 3 && !p.hidden) { h.target = { x: p.x, y: p.y }; boost = 1.35; }
    else if (s.alert > 0) boost = 1.4;
    else if (s.decoy && s.decoy.fly >= 1) { h.target = s.decoy; boost = 1.1; }
    else if (sees || hears) { h.target = { x: p.x, y: p.y }; boost = 1 + ai.aggression * 0.3; }
    else if (dist(h, h.target) < 30 || (ai.behaviorMode === 'ambush_beacon' && Math.random() < 0.01)) {
      const unlit = s.world.beacons.filter(b => !b.lit).sort((a, b) => dist(a, p) - dist(b, p));
      const isl = s.world.islands[Math.floor(Math.random() * 5)];
      h.target = ai.behaviorMode === 'ambush_beacon' && unlit[0] ? { x: unlit[0].x + 50, y: unlit[0].y }
        : ai.behaviorMode === 'patrol' ? { x: isl.x, y: isl.y }
        : { x: p.x + (Math.random() - 0.5) * 300, y: p.y + (Math.random() - 0.5) * 300 };
    }
    h.stun -= DT;
    const td = dist(h, h.target) || 1, sp = h.stun > 0 ? 0 : ai.speed * boost;
    h.vx += (((h.target.x - h.x) / td) * sp - h.vx) * DT * 3; h.vy += (((h.target.y - h.y) / td) * sp - h.vy) * DT * 3;
    h.x += h.vx * DT; h.y += h.vy * DT;
    for (const f of w.braziers) { const r = dist(h, f) || 1; if (f.lit > 0 && r < 110) { h.x = f.x + ((h.x - f.x) / r) * 110; h.y = f.y + ((h.y - f.y) / r) * 110; } }
    audio.setDread(Math.max(0, 1 - d / 420));
    if (dist(h, p) < (p.hidden ? 14 : 26) && p.safe <= 0 && h.stun <= 0) {
      p.wicks--; tel.hits++; p.safe = 2.5; h.stun = 2; s.hitstop = 0.18; s.shake = 1; audio.hit();
      this.say('The cold takes a wick from you.');
    }
    if (s.phase === 3) { s.extract -= DT; if (Math.hypot(p.x, p.y) < 45) this.clearNight(); else if (s.extract <= 0) s.status = 'lost'; }
    if (s.status === 'playing' && (p.wicks <= 0 || tel.oil <= 0)) s.status = 'lost';
    if (s.status !== 'playing') { audio.setDread(0); recordRun(s); }
  }
}
