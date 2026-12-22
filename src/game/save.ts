// Everything OVERTHINK keeps in localStorage. Each field is validated on its own, so a
// damaged or outdated value falls back to its default instead of losing the whole save.
import * as z from 'zod';
import { responseSchemas } from './aiContract';
import { CLIMB_SCRAP, climbSchema, dailyResultSchema, summitSchema, TOOLS } from './climb';
import { ghostTrackSchema } from './ghost';
import type { PinnedWorry } from './types';

/** Keeps the entries that parse and quietly drops the rest. */
const listOf = <T extends z.ZodType>(item: T) =>
  z.array(z.unknown()).catch([]).transform((list) => list.flatMap((v) => {
    const parsed = item.safeParse(v);
    return parsed.success ? [parsed.data as z.infer<T>] : [];
  }));

const floorId = z.union([z.literal(1), z.literal(2), z.literal(3)]);
const note = z.string().min(1).max(200).optional().catch(undefined);

/** Unlocked floors and bedroom upgrades both follow from `cleared`, so neither is stored twice. */
const progressSchema = z.object({
  version: z.literal(1).catch(1),
  cleared: listOf(floorId),
  lanterns: listOf(z.string().max(80)),
  scrap: z.number().int().min(0).max(99).catch(CLIMB_SCRAP),
  tools: listOf(z.enum(TOOLS)),
  notes: z.object({ 1: note, 2: note, 3: note, worry: note }).catch({}),
  // Pinned rooms came from the network once; never trust them blindly on the way back in.
  pins: listOf(z.object({
    id: z.custom<PinnedWorry['id']>((v) => typeof v === 'string' && v.startsWith('worry-')),
    spec: responseSchemas.compile_worry,
    cleared: z.boolean().catch(false),
  })),
});
export type Progress = Omit<z.infer<typeof progressSchema>, 'pins'> & { pins: PinnedWorry[] };

const recordsSchema = z.object({
  /** Best finished run of the most recent day played. No streaks. */
  daily: dailyResultSchema.nullable().catch(null),
  endless: summitSchema.nullable().catch(null),
  /** An endless climb left where it stopped. */
  paused: climbSchema.nullable().catch(null),
});
export type Records = z.infer<typeof recordsSchema>;

const track = ghostTrackSchema.optional().catch(undefined);
const ghostsSchema = z.object({
  story: z.object({ 1: track, 2: track, 3: track }).catch({}),
  daily: z.object({ date: z.string(), tracks: z.array(ghostTrackSchema) }).nullable().catch(null),
});
export type Ghosts = z.infer<typeof ghostsSchema>;

const settingsSchema = z.object({ muted: z.boolean().catch(false), ghost: z.boolean().catch(true) });
export type Settings = z.infer<typeof settingsSchema>;

/** One slot in localStorage. Reading never throws; writing fails silently when storage is full or blocked. */
class Slot<T extends object> {
  constructor(private key: string, private schema: z.ZodType<T>) {}

  read(): T {
    try {
      const parsed = this.schema.safeParse(JSON.parse(localStorage.getItem(this.key) ?? '{}'));
      if (parsed.success) return parsed.data;
    } catch { /* storage blocked or not JSON */ }
    return this.schema.parse({});
  }
  write(value: T) { try { localStorage.setItem(this.key, JSON.stringify(value)); } catch { /* play on without saving */ } }
  clear() { try { localStorage.removeItem(this.key); } catch { /* nothing to clear */ } }
}

export const saves = {
  progress: new Slot<Progress>('overthink.save.v1', progressSchema),
  records: new Slot<Records>('overthink.records.v1', recordsSchema),
  ghosts: new Slot<Ghosts>('overthink.ghosts.v1', ghostsSchema),
  settings: new Slot<Settings>('overthink.settings.v1', settingsSchema),
};
