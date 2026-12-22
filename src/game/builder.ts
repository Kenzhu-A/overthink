import type { Hazard } from './aiContract';
import { FLOOR_SPIRITS } from './spirits';
import { TILE, Tile, type Entity, type EntityKind, type FloorId, type Room, type RoomId, type Theme, type Vec } from './types';

/** Tiny fluent builder so every room is described in exact tile coordinates. */
export class Builder {
  room: Room;
  private n = 0;

  constructor(id: RoomId, theme: Theme, name: string, floor: FloorId | 0, w: number, h: number) {
    this.room = {
      id, theme, name, floor, w, h, tiles: new Uint8Array(w * h),
      entities: [], ghosts: [], pings: [], labels: [], spawn: { x: 40, y: 40 }, buildHints: [], hazards: [],
      spirit: floor ? FLOOR_SPIRITS[floor] : undefined,
    };
  }
  fill(x: number, y: number, w: number, h: number, t: number) {
    for (let j = y; j < y + h; j++)
      for (let i = x; i < x + w; i++)
        if (i >= 0 && j >= 0 && i < this.room.w && j < this.room.h) this.room.tiles[j * this.room.w + i] = t;
    return this;
  }
  solid(x: number, y: number, w: number, h = 1) { return this.fill(x, y, w, h, Tile.Solid); }
  plat(x: number, y: number, w: number) { return this.fill(x, y, w, 1, Tile.Plat); }
  clutter(x: number, y: number, w: number, h: number, text: string) {
    this.room.labels.push({ x, y, w, h, text });
    return this.fill(x, y, w, h, Tile.Clutter);
  }
  ghost(x: number, y: number, w: number) {
    this.room.ghosts.push({ x, y, w, charge: 0, gone: 0, firm: 0 });
    return this;
  }
  /** `row` is the tile row the entity occupies; it stands on the row below. */
  put(kind: EntityKind, x: number, row: number, extra: Partial<Entity> = {}) {
    this.room.entities.push({ id: `${this.room.id}-${kind}-${this.n++}`, kind, x: x * TILE + 8, y: (row + 1) * TILE, ...extra });
    return this;
  }
  /** `swing` is how far it patrols from its home, in pixels. */
  ping(x: number, y: number, swing: Vec = { x: 28, y: 14 }) {
    const pos = { x: x * TILE, y: y * TILE };
    this.room.pings.push({ id: `${this.room.id}-ping-${this.n++}`, home: { ...pos }, pos, swing, vel: { x: 0, y: 0 }, phase: this.n * 1.7, alive: true, respawn: 0, silenced: 0 });
    return this;
  }
  spawn(x: number, row: number) { this.room.spawn = { x: x * TILE + 8, y: (row + 1) * TILE }; return this; }
  hint(...cells: [number, number][]) { this.room.buildHints.push(...cells.map(([x, y]) => ({ x, y }))); return this; }
  /** Side walls and ceiling. */
  shell() { return this.solid(0, 0, this.room.w).solid(0, 0, 1, this.room.h).solid(this.room.w - 1, 0, 1, this.room.h); }
  /** Cuts the room to `w` columns, keeping what is left of the cut. */
  trim(w: number) {
    const { tiles, w: from, h } = this.room;
    this.room.tiles = new Uint8Array(w * h).map((_, i) => tiles[Math.floor(i / w) * from + (i % w)]);
    this.room.w = w;
    return this;
  }
  hazards(...list: Hazard[]) { this.room.hazards = list; return this; }
  /**
   * Spirit, sealed 3-tall doorway, a trench only 2 deep (walk through it, jump it,
   * or cross on the spirit's bridge) and the exit door, left to right.
   */
  exitGate(x: number, floorRow: number, trenchW: number) {
    this.room.gate = { x, floorRow, trenchW };
    return this.solid(x, 0, 1, floorRow - 3)
      .fill(x, floorRow - 3, 1, 3, Tile.Gate)
      .solid(x + 1, floorRow + 2, trenchW)
      .fill(x + 1, floorRow, trenchW, 2, Tile.Empty)
      .put('spirit', x - 2, floorRow - 1, { id: `${this.room.id}-spirit`, mood: 'guarding' })
      .put('exit', x + trenchW + 2, floorRow - 1);
  }
}
