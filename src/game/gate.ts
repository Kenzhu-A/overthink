// What a Thought Spirit's decision does to the room's tiles. Pure room edits, so the
// level verifier can prove the exit is reachable after every outcome.
import type { Outcome } from './aiContract';
import { Tile, type Entity, type Room, type SpiritMood, type Vec } from './types';

const set = (r: Room, x: number, y: number, t: number) => { r.tiles[y * r.w + x] = t; };

export const findSpirit = (r: Room): Entity | undefined => r.entities.find((e) => e.kind === 'spirit');

/** Clears the three doorway tiles. The spirit stays, no longer in the way. */
export function openGate(r: Room, mood: Exclude<SpiritMood, 'guarding'>) {
  for (let i = 0; i < r.tiles.length; i++) if (r.tiles[i] === Tile.Gate) r.tiles[i] = Tile.Empty;
  const spirit = findSpirit(r);
  if (spirit) spirit.mood = mood;
}

/** Tile the golden step occupies: the bottom of the doorway. */
export const goldCell = (r: Room): Vec => ({ x: r.gate!.x, y: r.gate!.floorRow - 1 });

export function reshapeGate(r: Room, outcome: Outcome) {
  openGate(r, 'friend');
  if (outcome === 'stepping_stone') {
    const c = goldCell(r);
    set(r, c.x, c.y, Tile.Gold);
    r.entities = r.entities.filter((e) => e.kind !== 'spirit'); // the spirit is the block now
  } else if (outcome === 'lower_bridge') {
    const { x, floorRow, trenchW } = r.gate!;
    for (let i = x + 1; i <= x + trenchW; i++) set(r, i, floorRow, Tile.Bridge);
  }
}

/**
 * Talking is optional: every lantern lit also opens the gate. So does throwing every
 * switch on floors 1 to 3; worry rooms only count lanterns, as their switches sit on the path.
 */
export function bypassProgress(r: Room): { done: number; total: number; what: string } {
  const lanterns = r.entities.filter((e) => e.kind === 'lantern');
  const switches = r.floor ? r.entities.filter((e) => e.kind === 'switch' || e.kind === 'muteSwitch') : [];
  const lit = lanterns.filter((e) => e.active).length, thrown = switches.filter((e) => e.used).length;
  return switches.length && thrown / switches.length > lit / lanterns.length
    ? { done: thrown, total: switches.length, what: 'SWITCHES' }
    : { done: lit, total: lanterns.length, what: 'LANTERNS' };
}
