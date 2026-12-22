// The view from the bedroom once the Morning Window is opened. Every lantern the player
// lit is a lit window somewhere in the city; the three spirits have come along to watch.
import { mix } from './color';
import type { Engine } from './engine';
import { lightSprite, type Atlas } from './sprites';
import { VIEW_H, VIEW_W } from './types';

type Ctx = CanvasRenderingContext2D;
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const ease = (v: number) => { const k = clamp01(v); return k * k * (3 - 2 * k); };

/** Seconds from first light to full morning. */
const DAWN = 11;
export const SILL_Y = 222;
const HORIZON = 186;
const BANDS = 14;

/** Sky colours at the top, the middle and the horizon. */
const NIGHT = ['#141a3a', '#2f2a56', '#6a4568'], FIRST_LIGHT = ['#3a3f74', '#b4647c', '#f5a86c'], MORNING = ['#6fa3cc', '#f0c3a0', '#ffe6ae'];
const between = (night: string, dawn: string, day: string, k: number) => (k < 0.5 ? mix(night, dawn, k * 2) : mix(dawn, day, k * 2 - 1));

const STARS = Array.from({ length: 34 }, (_, i) => [(i * 137) % VIEW_W, (i * 59) % 110] as const);
const CLOUDS = [[40, 70, 92], [210, 48, 70], [330, 92, 110], [120, 112, 60], [420, 66, 54]] as const;
const TOWERS = Array.from({ length: 16 }, (_, i) => ({ x: i * 31 - 6, w: 24 + ((i * 13) % 12), h: 26 + ((i * 47) % 58) }));
/** Towers tall enough, and far enough from the curtains, for a lit window to be seen. */
const IN_VIEW = TOWERS.filter((b) => b.x > 50 && b.x < 400 && b.h > 36);

export function drawSunrise(ctx: Ctx, atlas: Atlas, game: Engine) {
  const t = game.morning ?? 0, k = ease(t / DAWN);
  const rect = (x: number, y: number, w: number, h: number, c: string) => { ctx.fillStyle = c; ctx.fillRect(Math.round(x), Math.round(y), w, h); };
  const glow = (x: number, y: number, r: number, color: string, alpha: number) => {
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = alpha;
    ctx.drawImage(lightSprite(atlas, r, color), Math.round(x - r), Math.round(y - r));
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  };

  // Sky in flat bands with a dithered seam, like everything else painted here.
  const [top, middle, low] = [0, 1, 2].map((i) => between(NIGHT[i], FIRST_LIGHT[i], MORNING[i], k));
  const band = Math.ceil(HORIZON / BANDS);
  for (let i = 0; i <= BANDS; i++) {
    const f = i / BANDS, color = f < 0.5 ? mix(top, middle, f * 2) : mix(middle, low, f * 2 - 1);
    rect(0, i * band, VIEW_W, band + 1, color);
    if (i) for (let x = i % 2; x < VIEW_W; x += 2) rect(x, i * band - 1, 1, 1, color);
  }
  for (const [x, y] of STARS) { ctx.globalAlpha = clamp01(1 - k * 2.4) * (0.5 + 0.5 * Math.sin(t * 2 + x)); rect(x, y, 1, 1, '#f4f0ff'); }
  ctx.globalAlpha = 1;

  const sunY = HORIZON + 24 - k * 92;
  // The halo is strongest at first light and softens once the sky itself is bright.
  glow(240, sunY, 150, '#ffb45c', 0.18 + Math.sin(k * Math.PI) * 0.16);
  glow(240, sunY, 46, '#ffd27a', 0.3);
  for (const [r, color] of [[21, '#ffd98a'], [18, '#fff4cf']] as const)
    for (let y = -r; y <= r; y++) {
      const half = Math.round(Math.sqrt(r * r + r - y * y));
      rect(240 - half, sunY + y, half * 2, 1, color);
    }
  for (const [x, y, w] of CLOUDS) {
    const cx = ((x + t * 2.2) % (VIEW_W + 140)) - 70;
    rect(cx, y, w, 4, mix('#4a3f6e', '#fff0dc', k));
    rect(cx + w * 0.2, y - 3, w * 0.45, 3, mix('#5a4a7c', '#fff8ec', k));
    rect(cx + 6, y + 4, w - 18, 2, mix('#8a5470', '#f7b98c', k));
  }
  birds(rect, t);

  for (const b of TOWERS) rect(b.x + 14, HORIZON - b.h * 0.6 + 6, b.w - 4, VIEW_H, mix('#2a2448', '#c08f8c', k));
  const front = mix('#14122a', '#5b4258', k), dim = mix('#25203f', '#6f5468', k);
  for (const b of TOWERS) {
    const y = VIEW_H - 40 - b.h;
    rect(b.x, y, b.w, VIEW_H, front);
    for (let wy = y + 6; wy < SILL_Y; wy += 9) for (let wx = b.x + 4; wx < b.x + b.w - 4; wx += 7) rect(wx, wy, 3, 4, dim);
  }
  // One lit window per lantern, spread over the city and switched on one after another.
  for (let i = 0; i < Math.min(game.lit.size, IN_VIEW.length * 2); i++) {
    const on = clamp01((t - 1.5 - i * 0.45) * 2), b = IN_VIEW[(i * 3 + 1) % IN_VIEW.length], second = i >= IN_VIEW.length;
    if (!on) continue;
    const x = b.x + (second ? 11 : 4), y = VIEW_H - 40 - b.h + (second ? 24 : 6);
    glow(x + 1, y + 2, 16, '#ffc466', on * 0.55);
    ctx.globalAlpha = on;
    rect(x, y, 3, 4, '#ffe7a8');
    ctx.globalAlpha = 1;
  }

  sill(ctx, atlas, game, rect, t, k);
}

type Rect = (x: number, y: number, w: number, h: number, c: string) => void;

function birds(rect: Rect, t: number) {
  for (let i = 0; i < 3; i++) {
    const x = (t - 3.5) * 16 - i * 13, y = 84 - i * 5 - Math.sin(t * 0.8 + i) * 4, flap = Math.sin(t * 9 + i * 2) > 0 ? -1 : 1;
    if (x < -10 || x > VIEW_W) continue;
    rect(x - 3, y + flap, 3, 1, '#2a2040'); rect(x, y, 1, 1, '#2a2040'); rect(x + 1, y + flap, 3, 1, '#2a2040');
  }
}

/** Window frame, curtains, and who is sitting on the sill. */
function sill(ctx: Ctx, atlas: Atlas, game: Engine, rect: Rect, t: number, k: number) {
  const wood = mix('#3a2a26', '#533c2c', k), edge = mix('#57453c', '#b08a5e', k);
  rect(0, SILL_Y, VIEW_W, VIEW_H - SILL_Y, wood);
  rect(0, SILL_Y, VIEW_W, 2, edge);
  rect(0, SILL_Y + 5, VIEW_W, 1, mix('#2a1e1b', '#3d2c20', k));
  rect(0, 0, VIEW_W, 8, wood); rect(0, 8, VIEW_W, 1, edge);
  const cloth = mix('#4a3550', '#b87f8e', k), fold = mix('#3a2a42', '#99657a', k);
  for (const side of [0, 1])
    for (let i = 0; i < 15; i++) {
      const y = 9 + i * 14, wide = Math.round(40 - i * 1.1 + Math.sin(t * 0.9 + i * 0.35 + side) * (1 + i * 0.35));
      const x = side ? VIEW_W - wide : 0;
      rect(x, y, wide, 15, cloth);
      for (const f of [0.3, 0.62, 0.88]) rect(side ? VIEW_W - wide * f : wide * f, y, 2, 15, fold);
    }

  [178, 262, 286].forEach((x, i) => {
    const s = atlas.friend[Math.floor(t * 2 + i) % 2];
    ctx.drawImage(s, x, SILL_Y - s.height - 1 - Math.round(1 + Math.sin(t * 1.6 + i * 2)));
  });
  if (game.upgrades.plant) {
    rect(316, SILL_Y - 10, 12, 10, '#a5573f');
    for (const [x, y] of [[320, 20], [315, 16], [325, 17], [317, 13], [323, 12]]) rect(x + (y > 15 ? Math.sin(t * 1.2) : 0), SILL_Y - y, 5, 6, '#5f9a62');
  }
  const x = 232, y = SILL_Y;
  for (let i = 1; i <= 6; i++) rect(x + 5 + i * 2, y - 6 + Math.sin(t * 4 - i * 0.7) * (i / 3), 2, 2, i > 4 ? '#c9503f' : '#e8705a');
  ctx.drawImage(t % 4 > 3.8 ? atlas.blink : atlas.idle, x - 6, y - 14);
  rect(x - 4, y - 7, 8, 2, '#e8705a');
}
