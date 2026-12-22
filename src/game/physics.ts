// Pure player movement, shared by the engine and the level verifier.
import { TILE, Tile, type MoveInput, type Player, type Room } from './types';

export const PHYS = {
  speed: 108,
  accel: 900,
  airAccel: 700,
  decel: 1100,
  gravity: 900,
  jumpV: 318,      // apex ≈ 3.4 tiles: clears 3, never 4
  jumpCut: 0.5,
  maxFall: 330,
  coyote: 0.1,
  buffer: 0.12,
};

export function tileAt(room: Room, tx: number, ty: number): number {
  if (tx < 0 || tx >= room.w) return Tile.Solid;
  if (ty < 0) return Tile.Solid;
  if (ty >= room.h) return Tile.Empty;
  return room.tiles[ty * room.w + tx];
}

export const isBlocking = (t: number) => t === Tile.Solid || t === Tile.Clutter || t === Tile.Scrap || t === Tile.Gate || t === Tile.Gold;
/** One-way floors: land on top, jump up through. */
export const isPlatform = (t: number) => t === Tile.Plat || t === Tile.Bridge;

export function makePlayer(x: number, y: number): Player {
  return { x: x - 5, y: y - 14, vx: 0, vy: 0, w: 10, h: 14, facing: 1, grounded: false, coyote: 0, buffer: 0, jumping: false };
}

function overlapsSolid(room: Room, x: number, y: number, w: number, h: number) {
  for (let ty = Math.floor(y / TILE); ty <= Math.floor((y + h - 0.01) / TILE); ty++)
    for (let tx = Math.floor(x / TILE); tx <= Math.floor((x + w - 0.01) / TILE); tx++)
      if (isBlocking(tileAt(room, tx, ty))) return true;
  return false;
}

const approach = (v: number, target: number, step: number) =>
  v < target ? Math.min(v + step, target) : Math.max(v - step, target);

export interface StepResult { jumped: boolean; landed: boolean }

export function stepPlayer(p: Player, input: MoveInput, room: Room, dt: number): StepResult {
  const res: StepResult = { jumped: false, landed: false };
  const dir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
  if (dir) p.facing = dir > 0 ? 1 : -1;
  const rate = dir ? (p.grounded ? PHYS.accel : PHYS.airAccel) : PHYS.decel;
  p.vx = approach(p.vx, dir * PHYS.speed, rate * dt);

  p.coyote = p.grounded ? PHYS.coyote : Math.max(0, p.coyote - dt);
  p.buffer = input.jumpPressed ? PHYS.buffer : Math.max(0, p.buffer - dt);
  if (p.buffer > 0 && p.coyote > 0) {
    p.vy = -PHYS.jumpV;
    p.jumping = true;
    p.grounded = false;
    p.buffer = 0;
    p.coyote = 0;
    res.jumped = true;
  }
  if (p.jumping && !input.jumpHeld && p.vy < 0) {
    p.vy *= PHYS.jumpCut;
    p.jumping = false;
  }
  p.vy = Math.min(PHYS.maxFall, p.vy + PHYS.gravity * dt);

  // Horizontal
  const nx = p.x + p.vx * dt;
  if (overlapsSolid(room, nx, p.y, p.w, p.h)) {
    p.x = p.vx > 0
      ? Math.floor((nx + p.w) / TILE) * TILE - p.w
      : (Math.floor(nx / TILE) + 1) * TILE;
    p.vx = 0;
  } else p.x = nx;

  // Vertical
  const wasGrounded = p.grounded;
  const prevBottom = p.y + p.h;
  let ny = p.y + p.vy * dt;
  p.grounded = false;
  if (p.vy >= 0) {
    const bottom = ny + p.h;
    const x0 = Math.floor(p.x / TILE);
    const x1 = Math.floor((p.x + p.w - 0.01) / TILE);
    let floorY = Infinity;
    for (let ty = Math.floor((prevBottom - 0.01) / TILE); ty <= Math.floor(bottom / TILE); ty++) {
      const top = ty * TILE;
      if (top < prevBottom - 0.5) continue;
      for (let tx = x0; tx <= x1; tx++) {
        const t = tileAt(room, tx, ty);
        if ((isBlocking(t) || isPlatform(t)) && bottom >= top) floorY = Math.min(floorY, top);
      }
      for (const g of room.ghosts) {
        if (g.gone > 0 || g.y !== ty || bottom < top) continue;
        if (p.x + p.w > g.x * TILE && p.x < (g.x + g.w) * TILE) floorY = Math.min(floorY, top);
      }
      if (floorY < Infinity) break;
    }
    if (floorY < Infinity) {
      ny = floorY - p.h;
      p.vy = 0;
      p.grounded = true;
      p.jumping = false;
      res.landed = !wasGrounded;
    }
  } else if (overlapsSolid(room, p.x, ny, p.w, p.h)) {
    ny = (Math.floor(ny / TILE) + 1) * TILE;
    p.vy = 0;
  }
  p.y = ny;
  return res;
}
