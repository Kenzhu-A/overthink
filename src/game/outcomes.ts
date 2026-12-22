// Applies AI decisions to the running game. Each function returns one plain sentence
// saying exactly what changed, which the AI Log shows as the receipt.
import type { SpiritReaction, WorldTweak } from './aiContract';
import type { Engine } from './engine';
import { findSpirit, goldCell, reshapeGate } from './gate';
import { TILE, Tile, type Tool } from './types';

export const COOL_TILES = 6;
export const COOL_SECONDS = 12;
export const SCRAP_GIFT = 8;

const TOOL_BY_LABEL: Partial<Record<SpiritReaction['buffLabel'], Tool>> = {
  'Faster Mute': 'fast_mute',
  '2x Lantern Flow': 'lantern_flow',
};

function grantTool(game: Engine, label: SpiritReaction['buffLabel']): string {
  const tool = TOOL_BY_LABEL[label];
  if (!tool || game.tools.has(tool)) {
    const before = game.scrap;
    game.addScrap(SCRAP_GIFT);
    return `Gate opened. Scrap ${before} → ${game.scrap}.`;
  }
  const before = game.muteSeconds;
  game.tools.add(tool);
  return tool === 'fast_mute'
    ? `Gate opened. Mute recharge ${before}s → ${game.muteSeconds}s, ${game.toolLifetime}.`
    : `Gate opened. Flow refills twice as fast and lit lanterns restore it, ${game.toolLifetime}.`;
}

function coolPressure(game: Engine): string {
  const { room } = game, done: string[] = [];
  if (room.heat) { game.pushHeat(COOL_TILES, COOL_SECONDS); done.push(`heat pushed down ${COOL_TILES} tiles`); }
  if (room.pings.length) {
    for (const p of room.pings) p.silenced = COOL_SECONDS;
    done.push(`${room.pings.filter((p) => p.alive).length} PINGs hushed for ${COOL_SECONDS}s`);
  }
  return `Gate opened. ${done.join(', ') || 'Nothing here needed cooling'}.`;
}

/** Reshapes the gate in front of the player. Returns null if there is no spirit left to answer. */
export function applySpiritOutcome(game: Engine, reaction: SpiritReaction): string | null {
  const { room } = game, spirit = findSpirit(room), gate = room.gate;
  if (!spirit || !gate || spirit.mood === 'friend') return null;
  const from = { x: spirit.x, y: spirit.y };
  reshapeGate(room, reaction.outcome);

  let change: string;
  switch (reaction.outcome) {
    case 'stepping_stone': {
      const c = goldCell(room);
      game.morph = { kind: 'curl', t: 0, from };
      game.liftOutOf(c);
      game.sound('lantern');
      change = `Spirit became a solid golden block at tile (${c.x}, ${c.y}); the doorway above it is open.`;
      break;
    }
    case 'lower_bridge': {
      game.morph = { kind: 'bridge', t: 0, from };
      game.sound('place');
      const planks = room.tiles.reduce((n, t) => n + (t === Tile.Bridge ? 1 : 0), 0);
      change = `Gate opened. ${planks} planks dropped across the trench to the exit door.`;
      break;
    }
    case 'grant_tool':
      change = grantTool(game, reaction.buffLabel);
      game.burst(game.player.x + 5, game.player.y, ['#ffd27a', '#6de4ff'], 20, 50, -30);
      break;
    case 'cool_pressure':
      change = coolPressure(game);
      game.pulse = { x: from.x, y: from.y - 10, t: 0 };
      break;
  }
  game.sound('gate');
  game.shake = 0.15;
  game.burst(from.x, from.y - 8, ['#9c8ad6', '#f4f0ff', '#ffd27a'], 40, 70, -20);
  game.burst(gate.x * TILE + 8, (gate.floorRow - 1) * TILE, ['#a795e0', '#6b5aa0'], 24, 60);
  game.save();
  return change;
}

const signed = (v: number) => `${v < 0 ? '-' : '+'}${Math.abs(v).toFixed(2)}`;

/** Tunes the room the player is standing in and lets the whisper fade through. */
export function applyWorldTweak(game: Engine, tweak: WorldTweak): string {
  const { room } = game, p = tweak.pressureAdjust;
  game.pressure = p;
  game.showWhisper(tweak.whisperLine);
  const changes = [
    room.ghosts.length > 0 && `ghost ledges hold ${game.ghostHold.toFixed(2)}s (${signed(p.ghostGraceDelta)}s)`,
    room.pings.length > 0 && `PING interval x${p.pingIntervalMult.toFixed(2)}`,
    room.heat && `heat speed x${p.heatSpeedMult.toFixed(2)}`,
  ].filter(Boolean);
  return changes.length ? `${room.name}: ${changes.join(', ')}.` : `${room.name}: whisper only, no timed hazards here to tune.`;
}
