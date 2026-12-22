// Connects the running game to the Director: gathers real telemetry, asks, and hands
// the clamped answer to the engine. Nothing here ever blocks the simulation.
import { emptyTelemetry, type FloorKey, type RequestOf, type SpiritReaction } from './aiContract';
import { hash, normalize } from './aiFallback';
import type { DirectorClient } from './directorClient';
import { dailyWhisper } from './climb';
import { floorKeyOf, type Engine } from './engine';
import { applySpiritOutcome, applyWorldTweak } from './outcomes';
import type { FloorId, NoteKey, PinnedWorry, RoomId } from './types';

const AFTER: Record<FloorId, FloorKey | 'hub'> = { 1: 2, 2: 3, 3: 'hub' };

export class DirectorBridge {
  constructor(private game: Engine, private client: DirectorClient) {}

  /** AI system 1: the spirit answers back and physically reshapes its gate. */
  async answerSpirit(text: string): Promise<SpiritReaction | null> {
    const { game, client } = this, { room } = game;
    if (!room.spirit) return null;
    const { data, entry } = await client.ask<'spirit_react'>({
      action: 'spirit_react',
      floorId: floorKeyOf(room),
      spiritName: room.spirit.name,
      spiritLine: room.spirit.line,
      hazards: room.hazards,
      playerChoiceOrText: text,
      telemetrySnapshot: game.telemetrySnapshot(),
    });
    // The player is free to leave while the spirit thinks.
    const change = game.room === room ? applySpiritOutcome(game, data) : null;
    client.markApplied(entry, change ?? 'The player had already moved on, so nothing changed.');
    if (change && game.talk) game.talk = 'answered';
    return change ? data : null;
  }

  /** AI system 2: the elevator moved, so tune the room the player just stepped into. */
  async enteredRoom(to: RoomId) {
    if (to === 'hub') return;
    const { game, client } = this, { room, climb } = game;
    // A Daily Climb is the same for everyone, so nobody's room gets tuned and no model is asked.
    if (climb?.mode === 'daily') { game.showWhisper(dailyWhisper(climb)); return; }
    const { data, entry } = await client.ask<'world_tweak'>(this.tweakRequest(floorKeyOf(room)));
    client.markApplied(entry, game.room === room ? applyWorldTweak(game, data) : 'The player had already left, so nothing changed.');
  }

  /**
   * A floor was cleared: leave a note by its upgrade. This asks for the *next* floor's
   * tuning, so the answer is already cached when the player takes the elevator there.
   */
  async finishedFloor(floor: NoteKey) {
    const { game, client } = this;
    const next = floor === 'worry' ? 'hub' : AFTER[floor];
    const { data, entry } = await client.ask<'world_tweak'>(this.tweakRequest(next));
    game.leaveNote(floor, data.roomNote);
    if (next === 'hub' && game.room.id === 'hub') game.showWhisper(data.whisperLine);
    client.markApplied(entry, `Note pinned in the bedroom.${next === 'hub' ? '' : ` Tuning is ready for floor ${next}.`}`);
  }

  /** AI system 3: one typed worry becomes a pinned, playable room. */
  async pinWorry(worry: string): Promise<PinnedWorry> {
    const { data, entry } = await this.client.ask<'compile_worry'>({ action: 'compile_worry', worry });
    const pin = this.game.pinWorry(`worry-${hash(normalize(worry)).toString(36)}`, data);
    this.client.markApplied(entry, `Built "${data.roomTitle}" from ${data.hazardMix.join(' + ')} and pinned it to the elevator.`);
    return pin;
  }

  private tweakRequest(toFloor: FloorKey | 'hub'): RequestOf<'world_tweak'> {
    const last = this.game.lastRun;
    return { action: 'world_tweak', fromFloor: last?.floor ?? 0, toFloor, telemetry: last?.telemetry ?? emptyTelemetry() };
  }
}
