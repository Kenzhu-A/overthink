// Small in-world hints and rewards, drawn over the lit scene: the "Best" ghost, the glint
// towards the exit, floating E keys and the fireflies around a new bedroom upgrade.
import { CELEBRATION_SECONDS, type Engine } from './engine';
import { drawText } from './font';
import { lightSprite, type Atlas } from './sprites';
import type { Entity } from './types';

type Ctx = CanvasRenderingContext2D;
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

function dot(ctx: Ctx, x: number, y: number, size: number, color: string) {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), size, size);
}

function glow(ctx: Ctx, atlas: Atlas, x: number, y: number, r: number, color: string, alpha: number) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = alpha;
  ctx.drawImage(lightSprite(atlas, r, color), Math.round(x - r), Math.round(y - r));
  ctx.restore();
}

/** Your best climb, walking beside this one. Fades out when it would cover the player. */
export function drawGhost(ctx: Ctx, atlas: Atlas, game: Engine) {
  const pose = game.ghostPose();
  if (!pose) return;
  const { player: p, time } = game, { ghost } = atlas;
  const away = Math.hypot(pose.x - (p.x + p.w / 2), pose.y - (p.y + p.h));
  const alpha = clamp01((away - 6) / 28);
  if (!alpha) return;
  const sprite = Math.abs(pose.vy) > 40 ? ghost.air : Math.abs(pose.vx) > 12 ? ghost.run[Math.floor(time * 11) % 4] : ghost.idle;
  ctx.save();
  ctx.translate(Math.round(pose.x), Math.round(pose.y));
  ctx.globalAlpha = alpha * (0.34 + 0.05 * Math.sin(time * 3));
  ctx.save();
  if (pose.vx < -1) ctx.scale(-1, 1);
  ctx.drawImage(sprite, -6, -14);
  ctx.restore();
  ctx.globalAlpha = alpha * 0.55;
  drawText(ctx, 'BEST', -7, -22, '#6de4ff', false);
  ctx.restore();
}

/** Once every lantern here is lit, a few warm sparks drift from the player towards the exit. */
export function drawExitGlint(ctx: Ctx, atlas: Atlas, game: Engine) {
  const { room, player: p, time } = game;
  const lanterns = room.entities.filter((e) => e.kind === 'lantern'), exit = room.entities.find((e) => e.kind === 'exit');
  if (!exit || !lanterns.length || lanterns.some((e) => !e.active)) return;
  const twinkle = 0.5 + 0.5 * Math.sin(time * 2.4);
  star(ctx, exit.x, exit.y - 40, 2 + Math.round(twinkle * 2), 0.45 + twinkle * 0.4);
  glow(ctx, atlas, exit.x, exit.y - 40, 16, '#ffd27a', 0.18 + twinkle * 0.14);

  const x = p.x + p.w / 2, y = p.y + p.h / 2, dx = exit.x - x, dy = exit.y - 16 - y, away = Math.hypot(dx, dy);
  if (away < 70) return;
  const [ux, uy] = [dx / away, dy / away];
  for (let i = 0; i < 4; i++) {
    const k = (time * 0.45 + i / 4) % 1, far = 18 + k * 34, wave = Math.sin(k * 6 + i) * 2;
    ctx.globalAlpha = Math.sin(k * Math.PI) * 0.8;
    dot(ctx, x + ux * far - uy * wave, y + uy * far + ux * wave, k > 0.6 ? 2 : 1, '#ffe7a8');
  }
  ctx.globalAlpha = 1;
  star(ctx, x + ux * 56, y + uy * 56, 2 + Math.round(twinkle), 0.35 + twinkle * 0.4);
  glow(ctx, atlas, x + ux * 56, y + uy * 56, 12, '#ffd27a', 0.22);
}

/** A four-pointed pixel sparkle. */
function star(ctx: Ctx, x: number, y: number, arm: number, alpha: number) {
  ctx.globalAlpha = alpha;
  ctx.fillStyle = '#fff1c4';
  ctx.fillRect(Math.round(x) - arm, Math.round(y), arm * 2 + 1, 1);
  ctx.fillRect(Math.round(x), Math.round(y) - arm, 1, arm * 2 + 1);
  ctx.globalAlpha = 1;
}

const KEY_RANGE = 84;
/** How high above its feet each kind of thing wears its E key. */
const LIFT: Partial<Record<Entity['kind'], number>> = { worryBoard: 72, elevator: 52, window: 66 };
export const keyHeight = (e: Entity) => LIFT[e.kind] ?? (e.mood === 'aside' ? 46 : 30);

/** Faint floating E keys on things within a few steps. The closest one gets a full label instead. */
export function drawKeycaps(ctx: Ctx, atlas: Atlas, game: Engine, labelled?: Entity) {
  const p = game.player, x = p.x + p.w / 2, y = p.y + p.h;
  for (const e of game.room.entities) {
    if (e === labelled || !game.usable(e)) continue;
    const away = Math.hypot(e.x - x, e.y - y);
    if (away > KEY_RANGE) continue;
    ctx.globalAlpha = 0.65 * clamp01((KEY_RANGE - away) / 30);
    ctx.drawImage(atlas.keycap, Math.round(e.x) - 5, Math.round(e.y - keyHeight(e) - 2 + Math.sin(game.time * 2.2 + e.x) * 1.5));
  }
  ctx.globalAlpha = 1;
}

const FLIES = 22;

/** A small cloud of fireflies that gathers at the new upgrade, then wanders off. */
export function drawFireflies(ctx: Ctx, atlas: Atlas, game: Engine) {
  if (!game.celebration) return;
  const { spots, t } = game.celebration, leaving = clamp01((CELEBRATION_SECONDS - t) / 2.5);
  for (let i = 0; i < FLIES; i++) {
    const age = t - i * 0.11, home = spots[i % spots.length];
    if (age < 0) continue;
    const turn = i * 2.4 + age * (0.5 + (i % 4) * 0.12), wide = Math.min(44, 5 + age * 7);
    const x = home.x + Math.cos(turn) * wide * 1.25 + Math.sin(age * 1.3 + i) * 5;
    const y = home.y - Math.min(26, age * 5) + Math.sin(turn * 1.2) * wide * 0.5;
    const shine = clamp01(age * 2) * leaving * (0.45 + 0.55 * Math.abs(Math.sin(age * 1.8 + i * 1.7)));
    glow(ctx, atlas, x, y, 8, '#ffc466', shine * 0.4);
    ctx.globalAlpha = shine;
    dot(ctx, x, y, i % 3 ? 1 : 2, '#fff1c4');
  }
  ctx.globalAlpha = 1;
}
