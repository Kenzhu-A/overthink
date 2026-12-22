import { NIGHT_TINTS } from './meta';
import type { State, Vec } from './types';
import { path as route, prng, radiusAt } from './worldGen';
const TAU = Math.PI * 2;
export function createRenderer(canvas: HTMLCanvasElement) {
  const g = canvas.getContext('2d')!, mask = document.createElement('canvas'), m = mask.getContext('2d')!;
  const grain = document.createElement('canvas'); grain.width = grain.height = 128;
  const gg = grain.getContext('2d')!, img = gg.createImageData(128, 128), rnd = prng(7);
  for (let i = 0; i < img.data.length; i += 4) { img.data.fill(rnd() * 255, i, i + 3); img.data[i + 3] = 14; }
  gg.putImageData(img, 0, 0);
  const paper = g.createPattern(grain, 'repeat')!;
  let W = 0, H = 0, dpr = 1, zoom = 1; const cam = { x: 0, y: 0 };
  const resize = () => {
    dpr = Math.min(2, devicePixelRatio || 1); W = innerWidth; H = innerHeight;
    canvas.width = W * dpr; canvas.height = H * dpr; canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
    mask.width = Math.ceil(W / 2); mask.height = Math.ceil(H / 2);
    zoom = Math.max(0.65, Math.min(1.5, Math.min(W, H) / 560));
  };
  const toScreen = (p: Vec) => ({ x: (p.x - cam.x) * zoom + W / 2, y: (p.y - cam.y) * zoom + H / 2 });
  const toWorld = (x: number, y: number) => ({ x: (x - W / 2) / zoom + cam.x, y: (y - H / 2) / zoom + cam.y });
  const dot = (x: number, y: number, r: number, c: string) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); };
  const ring = (x: number, y: number, r: number, c: string, w = 1.5) => { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.arc(x, y, r, 0, TAU); g.stroke(); };
  const line = (a: Vec, b: Vec, c: string, w: number) => { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke(); };
  function draw(s: State, dir: Vec) {
    const t = s.time, p = s.player, h = s.hollow, w = s.world;
    const goal = s.status === 'title' ? { x: Math.cos(t * 0.08) * 260, y: Math.sin(t * 0.08) * 260 } : { x: p.x + dir.x * 55, y: p.y + dir.y * 55 };
    cam.x += (goal.x - cam.x) * 0.07; cam.y += (goal.y - cam.y) * 0.07;
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.fillStyle = '#182838'; g.fillRect(0, 0, W, H);
    g.save();
    const k = s.shake * 9; g.translate(W / 2 + (Math.random() - 0.5) * k, H / 2 + (Math.random() - 0.5) * k);
    g.scale(zoom, zoom); g.translate(-cam.x, -cam.y); g.lineCap = 'round';
    for (let y = -800; y <= 800; y += 46) for (let x = -800; x <= 800; x += 130) {
      const ox = x + (y % 92 ? 65 : 0) + Math.sin(t * 0.6 + y) * 14;
      line({ x: ox, y }, { x: ox + 34, y: y + Math.sin(t + x) * 2 }, 'rgba(150,200,215,.08)', 1.5);
    }
    for (const b of w.bridges) {
      if (b.flooded) { g.setLineDash([8, 14]); line(b.a, b.b, 'rgba(160,215,220,.25)', b.half * 2); g.setLineDash([]); continue; }
      line(b.a, b.b, '#14110f', b.half * 2 + 8); line(b.a, b.b, '#3a322b', b.half * 2);
      g.setLineDash([3, 15]); line(b.a, b.b, '#1f1a17', b.half * 2); g.setLineDash([]);
    }
    for (const i of w.islands) {
      const path = (scale: number) => { g.beginPath(); for (let n = 0; n <= 48; n++) { const a = (n / 48) * TAU, r = radiusAt(i, a) * scale;
        g[n ? 'lineTo' : 'moveTo'](i.x + Math.cos(a) * r, i.y + Math.sin(a) * r); } g.closePath(); };
      for (let n = 0; n < 3; n++) { const f = (t * 0.12 + n / 3) % 1; path(1.02 + f * 0.22); g.strokeStyle = `rgba(160,215,220,${0.18 * (1 - f)})`; g.lineWidth = 1.5; g.stroke(); }
      path(1); g.fillStyle = '#1f2428'; g.fill(); g.strokeStyle = '#0b0f14'; g.lineWidth = 7; g.stroke();
      path(0.76); g.fillStyle = '#2f332e'; g.fill();
    }
    for (const r of w.reeds) { g.strokeStyle = '#697055'; g.lineWidth = 2; g.beginPath(); g.moveTo(r.x, r.y);
      const sway = Math.sin(t * 1.3 + r.x) * 7; g.quadraticCurveTo(r.x, r.y - r.h * 0.6, r.x + 5 + sway, r.y - r.h); g.stroke(); }
    for (const a of w.arches) { g.strokeStyle = '#595c58'; g.lineWidth = 10; g.beginPath(); g.moveTo(a.x - 26, a.y + 25); g.lineTo(a.x - 26, a.y - 10);
      g.arc(a.x, a.y - 10, 26, Math.PI, 0); g.lineTo(a.x + 26, a.y + 25); g.stroke(); }
    ring(0, 0, 45, s.phase === 3 ? '#ffdfa0' : '#8a6f4d', s.phase === 3 ? 6 + Math.sin(t * 6) * 3 : 4);
    g.strokeStyle = '#6b5640'; g.lineWidth = 7; g.strokeRect(-34, -30, 68, 4);
    for (const q of w.tiles) { g.fillStyle = q.broken ? 'rgba(10,14,20,.7)' : 'rgba(150,215,225,.2)'; g.fillRect(q.x - 20, q.y - 16, 40, 32);
      line({ x: q.x - 16, y: q.y - 9 }, { x: q.x + 4, y: q.y + 2 }, 'rgba(210,245,250,.6)', 1); line({ x: q.x + 4, y: q.y + 2 }, { x: q.x + (q.broken ? 18 : 2), y: q.y + 13 }, 'rgba(210,245,250,.6)', 1); }
    for (const v of w.walls) { dot(v.x, v.y, 14, '#4c504c'); ring(v.x, v.y, 14, '#14110f', 3); }
    for (const f of w.braziers) { dot(f.x, f.y, 15, '#3a2a20'); ring(f.x, f.y, 15, '#8a6f4d', 3); if (f.lit > 0) { dot(f.x, f.y - 7, 8 + Math.sin(t * 11), '#f6b756'); ring(f.x, f.y, 110, 'rgba(246,183,86,.3)'); } }
    for (const b of w.beacons) {
      dot(b.x, b.y + 12, 20, '#101317'); g.fillStyle = '#62665f'; g.fillRect(b.x - 10, b.y - 26, 20, 40); g.fillRect(b.x - 16, b.y - 32, 32, 8);
      dot(b.x, b.y - 12, 5, b.lit ? '#ffdfa0' : '#22262a');
    }
    for (const r of s.ripples) ring(r.x, r.y, 4 + (r.t / 1.2) * r.max, `rgba(190,230,230,${0.45 * (1 - r.t / 1.2)})`);
    const d = s.decoy;
    const dp = d && { x: d.from.x + (d.x - d.from.x) * d.fly, y: d.from.y + (d.y - d.from.y) * d.fly - Math.sin(d.fly * Math.PI) * 60 };
    if (dp) dot(dp.x, dp.y, 6, '#ffdfa0');
    g.globalAlpha = p.hidden ? 0.55 : 1;
    if (p.safe <= 0 || Math.floor(t * 10) % 2) {
      dot(p.x, p.y + 10, 11, 'rgba(0,0,0,.4)');
      g.fillStyle = '#0b0e13'; g.beginPath(); g.moveTo(p.x - 11, p.y + 11); g.quadraticCurveTo(p.x, p.y - 24, p.x + 11, p.y + 11); g.fill();
      dot(p.x, p.y - 11, 6, '#171b21'); dot(p.x + 11, p.y + Math.sin(t * 5), 4.5, '#f6b756');
    }
    g.globalAlpha = 1;
    for (const c of w.patches) for (let n = 0; n < 34; n++) { const a = n * 2.4, rr = Math.sqrt(n / 34) * c.r, x = c.x + Math.cos(a) * rr, y = c.y + Math.sin(a) * rr;
      line({ x, y }, { x: x + Math.sin(t * 1.6 + n) * 6, y: y - 26 }, 'rgba(137,150,100,.65)', 2.5); }
    g.restore();
    // darkness
    m.setTransform(0.5, 0, 0, 0.5, 0, 0); m.globalCompositeOperation = 'source-over'; m.clearRect(0, 0, W, H);
    m.globalAlpha = Math.min(0.97, s.env.fogDensity + (s.phase === 2 ? 0.02 : s.phase === 3 ? -0.06 : 0)); m.fillStyle = s.phase === 3 ? '#341110' : s.night > 1 ? NIGHT_TINTS[Math.min(4, s.night - 1)] : s.env.tintHex; m.fillRect(0, 0, W, H); m.globalAlpha = 1; m.globalCompositeOperation = 'destination-out';
    const oil = s.tel.oil, flick = oil < 30 ? (Math.random() < 0.1 ? 0.6 : 1) : 1;
    const lights: [Vec, number][] = [[p, (110 + oil * 1.3) * s.mods.light * flick * (1 + Math.sin(t * 9) * 0.02)]];
    w.beacons.forEach(b => lights.push([b, b.lit ? 230 : 45]));
    w.braziers.forEach(f => f.lit > 0 && lights.push([f, 170]));
    s.hazards.forEach(o => lights.push([o, o.type === 'fake' ? 90 : 48]));
    w.items.forEach(i => !i.taken && lights.push([i, 38]));
    if (dp) lights.push([dp, 100]);
    if (s.mimicking && Math.hypot(h.x - p.x, h.y - p.y) > 210) lights.push([h, 75 + Math.sin(t * 13) * 14]);
    const glow = (c: CanvasRenderingContext2D, at: Vec, r: number, inner: string) => {
      const q = toScreen(at), R = r * zoom, gr = c.createRadialGradient(q.x, q.y, 0, q.x, q.y, R);
      gr.addColorStop(0, inner); gr.addColorStop(1, 'rgba(246,183,86,0)'); c.fillStyle = gr; c.fillRect(q.x - R, q.y - R, R * 2, R * 2);
    };
    lights.forEach(([at, r]) => glow(m, at, r, '#000'));
    g.drawImage(mask, 0, 0, W, H);
    g.globalCompositeOperation = 'lighter'; lights.forEach(([at, r]) => glow(g, at, r * 0.75, 'rgba(246,183,86,.16)')); g.globalCompositeOperation = 'source-over';
    g.save(); g.translate(W / 2, H / 2); g.scale(zoom, zoom); g.translate(-cam.x, -cam.y);
    for (const i of w.items) if (!i.taken) { const y = i.y + Math.sin(t * 2 + i.x) * 4; dot(i.x, y, i.kind === 'urn' ? 8 : 4, i.kind === 'shard' ? '#72f0e0' : i.kind === 'wisp' ? '#ffdfa0' : '#d9a066'); ring(i.x, y, 9, 'rgba(246,183,86,.4)'); }
    for (let n = 0; n < 45; n++) dot(((n * 197) % 1400) - 700 + Math.sin(t + n) * 18 + s.env.windX * 30, 700 - ((n * 83 + t * (8 + (n % 7) - s.env.windY * 6)) % 1400), 1.3, 'rgba(246,183,86,.55)');
    g.lineCap = 'round';
    for (const o of s.hazards) {
      if (o.type === 'puddle') { dot(o.x, o.y, 28, 'rgba(8,12,28,.85)'); const f = (t * 0.7) % 1; ring(o.x, o.y, 8 + f * 24, `rgba(130,160,255,${1 - f})`, 2); }
      else if (o.type === 'snare') for (let n = 0; n < 6; n++) { const a = n * 1.05 + Math.sin(t * 2) * 0.2; line(o, { x: o.x + Math.cos(a) * 27, y: o.y + Math.sin(a) * 27 }, '#6a3d8f', 3); }
      else { const near = Math.hypot(o.x - p.x, o.y - p.y) < 90, x = o.x + (near && !o.found ? Math.sin(t * 40) * 2 : 0);
        g.fillStyle = o.found ? '#4a3563' : '#62665f'; g.fillRect(x - 10, o.y - 26, 20, 40); g.fillRect(x - 16, o.y - 32, 32, 8);
        if (o.found) { line({ x: x - 8, y: o.y - 24 }, { x: x + 5, y: o.y - 4 }, '#72f0e0', 2); line({ x: x + 5, y: o.y - 4 }, { x: x - 3, y: o.y + 13 }, '#72f0e0', 2); }
        else dot(x, o.y - 12, 5, Math.sin(t * 9) > 0 ? '#ffdfa0' : '#72f0e0'); }
    }
    if (s.reveal > 0) { g.globalAlpha = Math.min(1, s.reveal);
      w.items.forEach(i => !i.taken && i.kind === 'shard' && ring(i.x, i.y, 16, '#72f0e0', 3));
      w.tiles.forEach(q => !q.broken && ring(q.x, q.y, 14, '#ffdfa0')); w.walls.forEach(v => ring(v.x, v.y, 14, '#ffdfa0'));
      g.globalAlpha = 1; }
    for (const q of s.ripples) if (q.gold) ring(q.x, q.y, 4 + (q.t / 1.2) * q.max, `rgba(255,223,160,${1 - q.t / 1.2})`, 4);
    if (s.phase >= 2) ring(h.x, h.y - 6, 36 + Math.sin(t * 5) * 5, s.phase === 3 ? 'rgba(230,80,60,.6)' : 'rgba(114,240,224,.3)', 4);
    for (let n = 0; n < 7; n++) { const x = h.x + (n - 3) * 6, sw = Math.sin(t * 3 + n) * 10; g.strokeStyle = 'rgba(3,6,12,.85)'; g.lineWidth = 5;
      g.beginPath(); g.moveTo(x, h.y); g.quadraticCurveTo(x - h.vx * 0.2 + sw, h.y + 22, x - h.vx * 0.45 - sw, h.y + 46); g.stroke(); }
    dot(h.x, h.y - 6, 22, 'rgba(3,6,12,.92)');
    const eye = s.director ? { patrol: '#72f0e0', sound_hunter: '#ffb347', mimic_flicker: '#b48cff', ambush_beacon: '#ff5a5f' }[s.ai.behaviorMode] : '#72f0e0';
    if (s.director) ring(h.x, h.y - 6, 29, eye + '66', 4);
    for (const e of [-8, 8]) { ring(h.x + e, h.y - 9, 4.5, eye, 2); ring(h.x + e, h.y - 9, 8, 'rgba(114,240,224,.18)', 3); }
    let goal2: Vec | undefined = w.beacons.filter(b => !b.lit).sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y))[0];
    if (s.phase === 3) {
      const here = w.islands.reduce((best, v, n) => (Math.hypot(v.x - p.x, v.y - p.y) < Math.hypot(w.islands[best].x - p.x, w.islands[best].y - p.y) ? n : best), 0);
      const pts: Vec[] = [p, ...route(w, here).map(n => w.islands[n])];
      g.setLineDash([2, 18]); g.lineDashOffset = -t * 50; for (let n = 1; n < pts.length; n++) line(pts[n - 1], pts[n], 'rgba(255,200,100,.8)', 5); g.setLineDash([]);
      goal2 = pts.find((v, n) => n > 0 && Math.hypot(v.x - p.x, v.y - p.y) > 90) ?? { x: 0, y: 0 };
    }
    if (goal2 && s.status === 'playing') {
      const a = Math.atan2(goal2.y - p.y, goal2.x - p.x);
      g.strokeStyle = 'rgba(255,223,160,.65)'; g.lineWidth = 2; g.beginPath(); g.arc(p.x, p.y, 30, a - 0.3, a + 0.3); g.stroke();
      dot(p.x + Math.cos(a) * 34, p.y + Math.sin(a) * 34, 2.2 + Math.sin(t * 4) * 0.6, '#ffdfa0');
    }
    g.font = 'italic 14px Georgia'; g.textAlign = 'center'; g.fillStyle = '#ffdfa0';
    const near = w.beacons.find(b => !b.lit && Math.hypot(b.x - p.x, b.y - p.y) < 60) ? 'E: light the stone' : w.braziers.some(f => f.lit <= 0 && Math.hypot(f.x - p.x, f.y - p.y) < 48) ? 'E: light the brazier'
      : w.items.find(i => i.kind === 'relic' && !i.taken && Math.hypot(i.x - p.x, i.y - p.y) < 34) ? 'E: take the relic' : '';
    if (near && s.status === 'playing') g.fillText(near, p.x, p.y - 34);
    g.restore();
    for (let n = 0; n < 4; n++) { const x = ((t * (9 + n * 4 + s.env.windX * 8) + n * 430) % (W + 600)) - 300, y = H * (0.15 + n * 0.23);
      const gr = g.createRadialGradient(0, 0, 0, 0, 0, 260); gr.addColorStop(0, s.phase === 3 ? 'rgba(220,120,60,.14)' : 'rgba(120,150,180,.07)'); gr.addColorStop(1, 'rgba(120,150,180,0)');
      g.save(); g.translate(x, y); g.scale(1.6, 0.28); g.fillStyle = gr; g.fillRect(-260, -260, 520, 520); g.restore(); }
    g.fillStyle = paper; g.fillRect(0, 0, W, H);
  }
  resize();
  return { draw, resize, toWorld };
}
