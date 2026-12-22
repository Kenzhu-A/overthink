import { mix } from './color';
import { drawExitGlint, drawFireflies, drawGhost, drawKeycaps, keyHeight } from './cues';
import { WHISPER_SECONDS, type Engine } from './engine';
import { drawText, textWidth, wrapText } from './font';
import { bypassProgress, goldCell } from './gate';
import { isBlocking, tileAt } from './physics';
import { buildAtlas, lightSprite, skinFor, type Atlas } from './sprites';
import { drawSunrise } from './sunrise';
import { TILE, Tile, VIEW_H, VIEW_W, type Entity, type NoteKey, type Theme } from './types';

const SKY: Record<Theme, [string, string]> = {
  hub: ['#131624', '#1b1a2c'],
  messy: ['#1f2233', '#2b2638'],
  unread: ['#162536', '#1d3a4c'],
  deadline: ['#2a1820', '#3a1c22'],
  worry: ['#1f2233', '#2b2638'],
};
/** Ambient darkness multiplied over the scene before lights cut into it. */
const DARK: Record<Theme, number> = { hub: 0.66, messy: 0.42, unread: 0.4, deadline: 0.36, worry: 0.38 };

/** Where the Director's notes are pinned: by the lamp, radio, window and corkboard. */
const NOTE_SPOTS: Record<NoteKey, { x: number; y: number }> = {
  1: { x: 201, y: 186 }, 2: { x: 128, y: 184 }, 3: { x: 290, y: 108 }, worry: { x: 356, y: 172 },
};

const PROMPTS: Partial<Record<Entity['kind'], string>> = {
  lantern: 'LIGHT', valve: 'VENT', switch: 'BREAK IT DOWN', muteSwitch: 'MUTE', sign: 'LATER',
  elevator: 'ELEVATOR', worryBoard: 'WORRY BOARD', window: 'OPEN THE WINDOW', spirit: 'TALK',
};

interface Light { x: number; y: number; r: number; color: string; glow: number }

export class Renderer {
  private ctx: CanvasRenderingContext2D;
  private atlas: Atlas = buildAtlas();
  private dark = document.createElement('canvas');
  private trail = { x: 0, y: 0 };

  constructor(canvas: HTMLCanvasElement) {
    canvas.width = VIEW_W;
    canvas.height = VIEW_H;
    this.ctx = canvas.getContext('2d')!;
    this.ctx.imageSmoothingEnabled = false;
    this.dark.width = VIEW_W;
    this.dark.height = VIEW_H;
  }

  private rect(x: number, y: number, w: number, h: number, c: string) {
    this.ctx.fillStyle = c;
    this.ctx.fillRect(Math.round(x), Math.round(y), w, h);
  }
  private img(s: HTMLCanvasElement, x: number, y: number) { this.ctx.drawImage(s, Math.round(x), Math.round(y)); }

  draw(game: Engine, dt: number) {
    // Start clean, even if the last frame stopped halfway.
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.ctx.globalAlpha = 1;
    this.ctx.globalCompositeOperation = 'source-over';
    if (game.morning !== null) { drawSunrise(this.ctx, this.atlas, game); return; }
    const { ctx } = this, room = game.room, p = game.player;
    const clamp = (v: number, max: number) => Math.max(0, Math.min(v, Math.max(0, max)));
    const tx = clamp(p.x + p.w / 2 + p.facing * 24 - (VIEW_W - game.covered) / 2, room.w * TILE - VIEW_W + game.covered);
    const ty = clamp(p.y - VIEW_H * 0.58, room.h * TILE - VIEW_H);
    const k = game.snapCamera ? 1 : 1 - Math.exp(-dt * 6);
    game.snapCamera = false;
    game.camera.x += (tx - game.camera.x) * k;
    game.camera.y += (ty - game.camera.y) * k;
    const cx = Math.round(game.camera.x), cy = Math.round(game.camera.y);
    const s = game.shake > 0 ? 2 : 0;
    const sx = Math.round((Math.random() - 0.5) * s), sy = Math.round((Math.random() - 0.5) * s);

    this.background(game, cx, cy);
    ctx.save();
    ctx.translate(sx - cx, sy - cy);
    if (room.id === 'hub') this.hubDecor(game);
    this.tiles(game, cx, cy);
    this.ghosts(game);
    for (const e of room.entities) this.entity(game, e);
    this.hero(game, dt);
    this.pings(game);
    if (room.heat) this.heat(game, cx, cy);
    ctx.restore();

    this.lighting(game, cx - sx, cy - sy);

    ctx.save();
    ctx.translate(sx - cx, sy - cy);
    for (const q of game.particles) {
      ctx.globalAlpha = Math.min(1, (q.life / q.max) * 1.5);
      this.rect(q.x, q.y, q.size, q.size, q.color);
    }
    ctx.globalAlpha = 1;
    drawGhost(ctx, this.atlas, game);
    if (!game.paused) drawExitGlint(ctx, this.atlas, game);
    drawFireflies(ctx, this.atlas, game);
    this.overlays(game);
    if (room.id === 'hub') this.notes(game);
    ctx.restore();
    this.whisper(game);

    if (game.fade > 0) {
      ctx.globalAlpha = game.fade;
      this.rect(0, 0, VIEW_W, VIEW_H, '#07070c');
      ctx.globalAlpha = 1;
    }
  }

  private background(game: Engine, cx: number, cy: number) {
    const { ctx } = this, room = game.room;
    let [a, b] = room.palette ? [room.palette.bg, mix(room.palette.bg, room.palette.accent, 0.14)] : room.sky ?? SKY[room.theme];
    if (room.theme === 'deadline') {
      const climb = 1 - clamp01(cy / (room.h * TILE - VIEW_H));
      a = mix(a, '#f8c86c', Math.max(0, climb - 0.45) * 1.6);
      b = mix(b, '#8a4a44', climb);
    }
    if (room.id === 'hub') {
      const warm = game.cleared.size / 3;
      a = mix(a, '#3a2a30', warm);
      b = mix(b, '#4a3432', warm);
    }
    const g = ctx.createLinearGradient(0, 0, 0, VIEW_H);
    g.addColorStop(0, a);
    g.addColorStop(1, b);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    if (room.id === 'hub') return;

    // Two parallax layers of silhouettes: shelves, towers of boxes, pipes.
    for (let layer = 0; layer < 2; layer++) {
      const f = layer ? 0.5 : 0.25;
      ctx.globalAlpha = layer ? 0.22 : 0.13;
      for (let i = 0; i < 40; i++) {
        const w = 18 + ((i * 37) % 30), h = 40 + ((i * 53) % 110);
        const x = i * 58 + layer * 29 - cx * f, y = VIEW_H - h + (room.theme === 'deadline' ? ((i * 71) % 90) : 20 - layer * 10);
        if (x + w < 0 || x > VIEW_W) continue;
        this.rect(x, y, w, VIEW_H, '#05050a');
        if (room.theme === 'unread' && i % 3 === 0) this.rect(x + 6, y + 8, 3, 3, Math.sin(game.time * 2 + i) > 0 ? '#6de4ff' : '#2b4a60');
        else for (let j = 10; j < h; j += 16) this.rect(x + 3, y + j, w - 6, 1, '#8a84a8');
      }
    }
    ctx.globalAlpha = 1;
  }

  private hubDecor(game: Engine) {
    const up = game.upgrades, t = game.time, floor = 14 * TILE;
    // Window: night until floor 3 is cleared.
    this.rect(206, 100, 70, 54, '#57453c');
    this.rect(210, 104, 62, 46, up.window ? '#f8c86c' : '#1c2340');
    if (up.window) { this.rect(210, 132, 62, 18, '#f29a5a'); this.rect(232, 124, 18, 14, '#fff1c4'); }
    else { this.rect(255, 110, 6, 10, '#cfd4f0'); this.rect(253, 112, 10, 6, '#cfd4f0'); this.rect(257, 111, 6, 6, '#1c2340'); for (const [x, y] of [[216, 112], [230, 124], [246, 109], [222, 136]]) this.rect(x, y, 1, 1, '#cfd4f0'); }
    this.rect(240, 104, 2, 46, '#57453c'); this.rect(210, 126, 62, 2, '#57453c');
    // Overstuffed shelves and notes stuck to the wall.
    for (const [x, y] of [[36, 120], [108, 138], [340, 116]] as const) {
      this.rect(x, y, 46, 3, '#6d5338');
      [['#66527a', 9], ['#44667a', 12], ['#8a5f5a', 7], ['#c8c2b4', 10], ['#596389', 11]].forEach(([c, h], i) => this.rect(x + 3 + i * 8, y - Number(h), 6, Number(h), String(c)));
    }
    for (const [x, y] of [[96, 98], [180, 112], [300, 132], [390, 100]] as const) this.rect(x, y, 9, 10, '#a89f86');
    // Bed
    this.rect(28, floor - 14, 62, 10, '#5d5386'); this.rect(28, floor - 17, 18, 6, '#d8cbb0'); this.rect(46, floor - 16, 44, 4, '#7a6db0');
    this.rect(24, floor - 28, 5, 28, '#6d5338'); this.rect(89, floor - 18, 4, 18, '#6d5338'); this.rect(28, floor - 4, 62, 2, '#3d2e22');
    // Desk and lamp
    this.rect(146, floor - 20, 52, 4, '#7a5c40'); this.rect(150, floor - 16, 3, 16, '#5d452f'); this.rect(191, floor - 16, 3, 16, '#5d452f');
    this.rect(183, floor - 32, 2, 12, '#8d879a'); this.rect(177, floor - 37, 13, 6, up.lamp ? '#ffd27a' : '#3d3850');
    this.rect(160, floor - 23, 14, 3, '#c8c2b4'); this.rect(162, floor - 25, 12, 2, '#8d879a');
    // Phone on the desk, buzzing until silenced.
    const buzz = !up.quietPhone && Math.sin(t * 2.2) > 0.85;
    this.rect(150 + (buzz ? 1 : 0), floor - 23, 6, 3, '#232039');
    if (buzz) drawText(this.ctx, '!', 152, floor - 33, '#6de4ff');
    if (up.plant) {
      this.rect(100, floor - 10, 12, 10, '#a5573f');
      for (const [x, y] of [[104, 20], [99, 16], [109, 17], [101, 13], [107, 12]]) this.rect(x, floor - y, 5, 6, '#5f9a62');
    }
    if (up.radio) {
      this.rect(118, floor - 14, 22, 14, '#8a5f5a'); this.rect(121, floor - 11, 8, 8, '#2b2233'); this.rect(132, floor - 10, 5, 2, '#ffd27a');
      this.rect(136, floor - 22, 1, 8, '#b9b2c9');
      const n = (t * 0.6) % 1;
      drawText(this.ctx, "'", 126 + Math.sin(n * 6) * 3, floor - 22 - n * 18, '#f8c86c', false);
    }
    // Clutter on the floor clears away as floors are cleared.
    const junk: [number, number][] = [[64, 3], [216, 1], [280, 0], [352, 2], [112, 1], [296, 3]];
    junk.slice(0, 6 - game.cleared.size * 2).forEach(([x, v]) => this.img(this.atlas.clutter[v], x, floor - 15));
    if (game.cleared.size === 3) { this.rect(148, floor - 35, 8, 7, '#ffd27a'); this.rect(151, floor - 28, 2, 4, '#e0a050'); this.rect(147, floor - 24, 10, 2, '#e0a050'); }
  }

  private tiles(game: Engine, cx: number, cy: number) {
    const room = game.room, a = this.atlas, skin = skinFor(a, room), morph = game.morph;
    for (let y = Math.floor(cy / TILE) - 1; y <= (cy + VIEW_H) / TILE; y++)
      for (let x = Math.floor(cx / TILE) - 1; x <= (cx + VIEW_W) / TILE; x++) {
        if (x < 0 || y < 0 || x >= room.w || y >= room.h) continue;
        const t = room.tiles[y * room.w + x], px = x * TILE, py = y * TILE, v = (x * 7 + y * 13) % 3;
        if (t === Tile.Solid) {
          this.img(skin.solid[v], px, py);
          if (y > 0 && !isBlocking(tileAt(room, x, y - 1))) this.img(skin.cap, px, py);
        } else if (t === Tile.Plat) this.img(skin.plat, px, py);
        else if (t === Tile.Clutter) this.img(a.clutter[(x * 3 + y) % 4], px, py);
        else if (t === Tile.Scrap) this.img(a.scrap, px, py);
        else if (t === Tile.Gate) this.img(a.gate, px, py);
        else if (t === Tile.Gold) { if (morph?.kind !== 'curl' || morph.t > CURL_SECONDS) this.img(a.gold, px, py); }
        else if (t === Tile.Bridge) {
          // Planks fall into place one after another.
          const age = morph?.kind === 'bridge' ? clamp01((morph.t - (x - room.gate!.x) * 0.12) / 0.45) : 1;
          this.img(a.bridge, px, py - Math.round((1 - age * age) * 110));
        }
      }
    if (morph?.kind === 'curl' && morph.t <= CURL_SECONDS) this.curl(game, morph.t / CURL_SECONDS, morph.from);
  }

  /** The spirit tumbles into the doorway, shrinking and warming until it is a block. */
  private curl(game: Engine, k: number, from: { x: number; y: number }) {
    const { ctx, atlas: a } = this, cell = goldCell(game.room);
    const x = from.x + (cell.x * TILE + 8 - from.x) * k, y = from.y - 10 + (cell.y * TILE + 18 - from.y) * k - Math.sin(k * Math.PI) * 22;
    ctx.save();
    ctx.translate(Math.round(x), Math.round(y));
    ctx.rotate(Math.round(k * 8) * (Math.PI / 4));
    const s = k > 0.75 ? a.gold : k > 0.35 ? a.friend[0] : a.spirit[0];
    ctx.drawImage(s, -s.width / 2, -s.height / 2);
    ctx.restore();
  }

  private ghosts(game: Engine) {
    const { ctx } = this;
    for (const g of game.room.ghosts) {
      const x = g.x * TILE, y = g.y * TILE, w = g.w * TILE;
      if (g.gone > 0) {
        ctx.globalAlpha = 0.15;
        for (let i = 0; i < w; i += 6) this.rect(x + i, y, 2, 1, '#6de4ff');
      } else {
        const flicker = g.charge > 0.5 && Math.sin(g.charge * g.charge * 14) > 0;
        const standing = game.player.grounded && Math.abs(game.player.y + 14 - y) < 1;
        ctx.globalAlpha = flicker ? 0.2 : g.firm > 0 ? 0.95 : standing ? 0.75 : 0.45;
        this.rect(x, y, w, 6, '#2b6a80');
        for (let i = 0; i < w; i += 7) { this.rect(x + i, y, 4, 1, '#bdf4ff'); this.rect(x + i + 2, y + 5, 4, 1, '#6de4ff'); }
        if (g.firm <= 0) drawText(ctx, 'NO REPLY', x + w / 2 - 15, y + 9, '#5d93a8', false);
        if (g.charge > 0) this.rect(x, y - 3, Math.ceil(w * Math.max(0, 1 - g.charge / game.ghostHold)), 1, '#e9fdff');
      }
      ctx.globalAlpha = 1;
    }
  }

  private entity(game: Engine, e: Entity) {
    const a = this.atlas, t = game.time;
    const at = (s: HTMLCanvasElement, lift = 0) => this.img(s, e.x - s.width / 2, e.y - s.height - lift);
    switch (e.kind) {
      case 'lantern': at(e.active ? a.lanternOn : a.lanternOff, 2 + Math.round(Math.sin(t * 2 + e.x))); break;
      case 'valve': at(a.valve[e.active ? 1 : 0]); break;
      case 'switch': at(e.active ? a.switchDown : a.switchUp); break;
      case 'muteSwitch': at(e.active ? a.muteOn : a.muteOff); break;
      case 'sign': at(a.sign); drawText(this.ctx, 'LATER', e.x - 9, e.y - 14, e.active ? '#6fcf8a' : '#3d2e22', false); break;
      case 'elevator': at(a.elevator); break;
      case 'worryBoard': {
        at(a.board, 30);
        this.ctx.globalAlpha = 0.25 + 0.2 * Math.sin(t * 2.5);
        this.ctx.strokeStyle = '#ffd27a';
        this.ctx.strokeRect(e.x - 21.5, e.y - 59.5, 43, 31);
        this.ctx.globalAlpha = 1;
        game.pins.forEach((p, i) => {
          this.rect(e.x - 17 + i * 9, e.y - 40, 7, 7, p.spec.accentHex);
          this.rect(e.x - 14 + i * 9, e.y - 40, 1, 2, p.cleared ? '#6fcf8a' : '#b4544c');
        });
        break;
      }
      case 'spirit': {
        const drift = e.mood === 'aside' ? 18 : e.mood === 'friend' ? 12 : 4;
        this.ctx.globalAlpha = e.mood === 'aside' ? 0.7 : 1;
        at((e.mood === 'friend' ? a.friend : a.spirit)[Math.floor(t * 2) % 2], drift + Math.round(Math.sin(t * 1.6) * 2));
        this.ctx.globalAlpha = 1;
        break;
      }
      case 'exit': at(game.room.theme === 'deadline' ? a.morningDoor : a.door); break;
      case 'checkpoint': at(e.active ? a.flagOn : a.flag); break;
    }
  }

  private hero(game: Engine, dt: number) {
    const p = game.player, a = this.atlas, t = game.time;
    let s = a.idle;
    if (!p.grounded) s = a.air;
    else if (Math.abs(p.vx) > 12) s = a.run[Math.floor(t * 11) % 4];
    else if (t % 3.4 > 3.25) s = a.blink;
    const x = Math.round(p.x + p.w / 2), y = Math.round(p.y + p.h);
    // Scarf trails behind with a little lag and flutter.
    const k = Math.min(1, dt * 12);
    this.trail.x += (-p.facing * (3 + Math.abs(p.vx) / 22) - this.trail.x) * k;
    this.trail.y += (Math.max(-5, Math.min(5, -p.vy / 40)) + 2 - this.trail.y) * k;
    for (let i = 1; i <= 5; i++)
      this.rect(x - 1 + (this.trail.x * i) / 3, y - 6 + (this.trail.y * i) / 4 + Math.sin(t * 9 - i) * (i / 5), 2, 2, i > 3 ? '#c9503f' : '#e8705a');
    this.ctx.save();
    this.ctx.translate(x, y);
    this.ctx.scale(p.facing, 1);
    this.ctx.drawImage(s, -6, -14);
    this.ctx.restore();
    this.rect(x - 4, y - 7, 8, 2, '#e8705a');
  }

  private pings(game: Engine) {
    for (const g of game.room.pings) {
      if (!g.alive) continue;
      this.ctx.globalAlpha = g.silenced ? 0.35 : 1;
      this.img(this.atlas.ping[Math.floor(game.time * 10 + g.phase) % 2], g.pos.x - 6, g.pos.y - 4);
      this.ctx.globalAlpha = 1;
    }
  }

  private heat(game: Engine, cx: number, cy: number) {
    const top = game.heatY, t = game.time, text = game.room.heat?.label;
    if (top > cy + VIEW_H) return;
    for (let x = cx; x < cx + VIEW_W; x += 2) {
      const wave = Math.round(Math.sin(x * 0.09 + t * 3) * 2 + Math.sin(x * 0.23 - t * 4));
      this.ctx.globalAlpha = 0.9;
      this.rect(x, top + wave, 2, 2, '#ffd27a');
      this.rect(x, top + wave + 2, 2, 5, '#f26d3d');
      this.ctx.globalAlpha = 0.78;
      this.rect(x, top + wave + 7, 2, Math.max(0, cy + VIEW_H - top), '#8f2f2c');
    }
    for (let i = 0; i < 24; i++) {
      const bx = (i * 97) % 448 + 16, age = (t * 0.5 + i * 0.37) % 1;
      this.ctx.globalAlpha = 1 - age;
      this.rect(bx, top + 26 - age * 30, i % 3 ? 2 : 3, i % 3 ? 2 : 3, '#ffb35c');
    }
    this.ctx.globalAlpha = 1;
    if (text && !game.whisper) for (let x = Math.floor(cx / 110) * 110; x < cx + VIEW_W; x += 110) drawText(this.ctx, text, x, top + 14 + Math.sin(t * 2 + x) * 2, '#ffd27a');
  }

  private lighting(game: Engine, cx: number, cy: number) {
    const room = game.room, p = game.player, t = game.time, up = game.upgrades;
    const lights: Light[] = [{ x: p.x + 5, y: p.y + 6, r: 52, color: '#ffe2b0', glow: 0.07 }];
    for (const e of room.entities) {
      if (e.kind === 'lantern') lights.push(e.active
        ? { x: e.x, y: e.y - 11, r: 72 + Math.round(Math.sin(t * 7) * 1), color: '#ffc466', glow: 0.22 }
        : { x: e.x, y: e.y - 11, r: 24, color: '#9c8ad6', glow: 0.08 });
      else if (e.kind === 'spirit') lights.push({ x: e.x, y: e.y - 10, r: e.mood === 'friend' ? 56 : 40, color: e.mood === 'friend' ? '#ffd27a' : '#a795e0', glow: 0.18 });
      else if (e.kind === 'exit') lights.push({ x: e.x, y: e.y - 18, r: 56, color: room.theme === 'deadline' ? '#f8c86c' : '#a795e0', glow: 0.18 });
      else if (e.kind === 'valve' || e.kind === 'switch') lights.push({ x: e.x, y: e.y - 8, r: e.active ? 56 : 30, color: e.active ? '#bfe8ff' : '#e8b85a', glow: 0.14 });
      else if (e.kind === 'worryBoard') lights.push({ x: e.x, y: e.y - 44, r: 44, color: '#ffd27a', glow: 0.14 });
      else if (e.kind === 'checkpoint' && e.active) lights.push({ x: e.x, y: e.y - 10, r: 36, color: '#ffd27a', glow: 0.12 });
      else if (e.kind === 'elevator') lights.push({ x: e.x, y: e.y - 36, r: 30, color: '#ffd27a', glow: 0.1 });
    }
    for (const g of room.pings) if (g.alive) lights.push({ x: g.pos.x, y: g.pos.y, r: 24, color: '#6de4ff', glow: 0.14 });
    if (room.gate) {
      const c = goldCell(room);
      if (tileAt(room, c.x, c.y) === Tile.Gold) lights.push({ x: c.x * TILE + 8, y: c.y * TILE + 8, r: 64 + Math.round(Math.sin(t * 5) * 2), color: '#ffc466', glow: 0.26 });
    }
    let dark = DARK[room.theme];
    if (room.id === 'hub') {
      if (up.lamp) { lights.push({ x: 183, y: 190, r: 150, color: '#ffb45c', glow: 0.2 }); dark -= 0.22; }
      else lights.push({ x: 241, y: 127, r: 60, color: '#8fa0e0', glow: 0.1 });
      if (up.window) { lights.push({ x: 241, y: 140, r: 170, color: '#ffd27a', glow: 0.22 }); dark -= 0.3; }
    }
    if (room.heat) for (let x = 40; x < room.w * TILE; x += 100) lights.push({ x, y: game.heatY, r: 96, color: '#f26d3d', glow: 0.22 });

    const d = this.dark.getContext('2d')!;
    d.globalCompositeOperation = 'source-over';
    d.clearRect(0, 0, VIEW_W, VIEW_H);
    d.fillStyle = `rgba(6,6,16,${Math.max(0.05, dark)})`;
    d.fillRect(0, 0, VIEW_W, VIEW_H);
    d.globalCompositeOperation = 'destination-out';
    const seen = lights.filter((l) => l.x + l.r > cx && l.x - l.r < cx + VIEW_W && l.y + l.r > cy && l.y - l.r < cy + VIEW_H);
    for (const l of seen) d.drawImage(lightSprite(this.atlas, l.r), Math.round(l.x - cx - l.r), Math.round(l.y - cy - l.r));
    const { ctx } = this;
    ctx.drawImage(this.dark, 0, 0);
    ctx.globalCompositeOperation = 'lighter';
    for (const l of seen) {
      ctx.globalAlpha = l.glow;
      ctx.drawImage(lightSprite(this.atlas, l.r, l.color), Math.round(l.x - cx - l.r), Math.round(l.y - cy - l.r));
    }
    // Sunbeams from the opened window.
    if (room.id === 'hub' && up.window) {
      ctx.globalAlpha = 0.07;
      ctx.fillStyle = '#ffd27a';
      for (let i = 0; i < 3; i++) {
        const x = 212 + i * 20 - cx;
        ctx.beginPath(); ctx.moveTo(x, 106 - cy); ctx.lineTo(x + 12, 106 - cy); ctx.lineTo(x - 40, 224 - cy); ctx.lineTo(x - 70, 224 - cy); ctx.fill();
      }
    }
    // Falling dust everywhere; golden motes only inside light.
    for (let i = 0; i < 34; i++) {
      const x = mod(i * 67 + Math.sin(t * 0.5 + i) * 8 - cx * 0.9, VIEW_W), y = mod(i * 41 + t * (5 + (i % 5)) - cy, VIEW_H);
      ctx.globalAlpha = 0.18;
      this.rect(x, y, 1, 1, '#b8a890');
    }
    for (const [j, l] of seen.entries()) {
      if (l.r < 40) continue;
      for (let i = 0; i < 6; i++) {
        const a = i * 1.9 + j + t * 0.25, rad = l.r * 0.55 * (0.3 + ((i * 29) % 10) / 14);
        ctx.globalAlpha = 0.35 + 0.3 * Math.sin(t * 2 + i);
        this.rect(l.x - cx + Math.cos(a) * rad, l.y - cy + Math.sin(a * 1.3) * rad, 1, 1, '#ffe7a8');
      }
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  /** The Director's notes: a pinned scrap of paper that unfolds when it is new or you stand by it. */
  private notes(game: Engine) {
    const near = (Object.keys(game.notes) as unknown as NoteKey[])
      .map((key) => ({ key, away: Math.abs(NOTE_SPOTS[key].x - game.player.x) }))
      .filter((n) => n.away < 16).sort((a, b) => a.away - b.away)[0]?.key;
    const open = near ?? game.freshNote?.key;
    for (const key of Object.keys(game.notes) as unknown as NoteKey[]) {
      const { x, y } = NOTE_SPOTS[key];
      this.img(this.atlas.note, x - 4, y);
      if (String(key) !== String(open)) continue;
      const lines = wrapText(game.notes[key]!, 30), w = Math.max(...lines.map(textWidth)) + 8, h = lines.length * 7 + 6;
      const left = Math.max(4, Math.min(x - w / 2, VIEW_W - w - 4)), top = y - h - 4;
      this.rect(left, top, w, h, '#f8e3a0');
      this.rect(left, top + h - 1, w, 1, '#a58a4a');
      lines.forEach((line, i) => drawText(this.ctx, line, left + 4, top + 4 + i * 7, '#4a3524', false));
    }
  }

  private whisper(game: Engine) {
    const w = game.whisper;
    if (!w || game.paused) return;
    this.ctx.globalAlpha = Math.min(clamp01(w.t / 1.2), clamp01((WHISPER_SECONDS - w.t) / 1.8)) * 0.85;
    drawText(this.ctx, w.text, VIEW_W / 2 - textWidth(w.text) / 2, VIEW_H - 22 - w.t * 0.8, '#d8d0ee');
    this.ctx.globalAlpha = 1;
  }

  private overlays(game: Engine) {
    const { ctx } = this, room = game.room, p = game.player;
    const label = (text: string, x: number, y: number, color = '#e8e2d4') => {
      const w = textWidth(text);
      const lx = Math.max(game.camera.x + 3, Math.min(x - w / 2, game.camera.x + VIEW_W - w - 3));
      this.rect(lx - 2, y - 2, w + 4, 9, '#0e0f1acc');
      drawText(ctx, text, lx, y, color, false);
    };
    for (const l of room.labels) {
      const mx = (l.x + l.w / 2) * TILE;
      if (Math.abs(mx - p.x) > 44 || Math.abs((l.y + l.h) * TILE - p.y) > 56) continue;
      let any = false;
      for (let x = l.x; x < l.x + l.w; x++) for (let y = l.y; y < l.y + l.h; y++) if (tileAt(room, x, y) === Tile.Clutter) any = true;
      if (any) label(l.text, mx, l.y * TILE - 10, '#c9ab74');
    }
    for (const b of game.badges) label(b.text, b.x, b.y, '#6de4ff');
    if (room.pingText) for (const g of room.pings)
      if (g.alive && !g.silenced && Math.hypot(g.pos.x - p.x, g.pos.y - p.y) < 90) label(room.pingText, g.pos.x, g.pos.y - 13, '#6de4ff');

    const near = game.paused ? undefined : game.nearby();
    if (!game.paused) drawKeycaps(ctx, this.atlas, game, near);
    if (near) {
      const lift = keyHeight(near), text = PROMPTS[near.kind] ?? '', key = this.atlas.keycap;
      const w = key.width + 4 + textWidth(text), y = Math.round(near.y - lift + Math.sin(game.time * 2.6));
      const left = Math.round(Math.max(game.camera.x + 3, Math.min(near.x - w / 2, game.camera.x + VIEW_W - w - 3)));
      this.rect(left - 2, y - 3, w + 5, 11, '#0e0f1acc');
      this.img(key, left - 1, y - 4);
      drawText(ctx, text, left + key.width + 3, y, '#ffd27a', false);
      if (near.kind === 'spirit' && room.spirit) {
        label(room.spirit.line, near.x, near.y - lift - 12, '#c9bdf0');
        const { done, total, what } = bypassProgress(room);
        if (near.mood === 'guarding') label(`OR ${what} ${done}/${total}`, near.x, near.y + 5, '#8d879a');
      }
    }

    if (game.pulse) {
      const r = 8 + (game.pulse.t / 0.6) * 72;
      ctx.globalAlpha = 1 - game.pulse.t / 0.6;
      for (let i = 0; i < 90; i++) {
        const a = (i / 90) * Math.PI * 2;
        this.rect(game.pulse.x + Math.cos(a) * r, game.pulse.y + Math.sin(a) * r, 2, 2, '#6de4ff');
      }
      ctx.globalAlpha = 1;
    }

    if (!game.paused && !game.talk && room.id !== 'hub') {
      const c = game.cursorCell();
      const solid = isBlocking(tileAt(room, c.x, c.y)), ok = game.canPlace(c.x, c.y) && game.scrap > 0;
      if (ok) { ctx.globalAlpha = 0.3; this.img(this.atlas.scrap, c.x * TILE, c.y * TILE); }
      if (ok || (solid && game.mouseRecent())) {
        ctx.globalAlpha = 0.8;
        for (const [dx, dy] of [[0, 0], [12, 0], [0, 15], [12, 15]]) this.rect(c.x * TILE + dx, c.y * TILE + dy, 4, 1, '#fbe3a0');
        for (const [dx, dy] of [[0, 1], [15, 1], [0, 12], [15, 12]]) this.rect(c.x * TILE + dx, c.y * TILE + dy, 1, 3, '#fbe3a0');
      }
      ctx.globalAlpha = 1;
    }
  }
}

const CURL_SECONDS = 0.6;
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const mod = (v: number, m: number) => ((v % m) + m) % m;
