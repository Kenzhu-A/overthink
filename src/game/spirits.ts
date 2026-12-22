import type { FloorId } from './types.js';

export interface SpiritScript {
  name: string;
  line: string;
  comebacks: [string, string];
}

/** Shown instantly when the player presses E; the AI only writes what happens next. */
export const FLOOR_SPIRITS: Record<FloorId, SpiritScript> = {
  1: {
    name: 'Tomorrow',
    line: "It's too messy. Just start tomorrow.",
    comebacks: ['A messy start still counts.', 'Just two minutes, then.'],
  },
  2: {
    name: 'Seen',
    line: 'They left you on seen. Overanalyze it.',
    comebacks: ['Quiet usually means busy.', 'I could just ask them.'],
  },
  3: {
    name: 'Too Late',
    line: 'Too late now. Panic.',
    comebacks: ['Part of it still counts.', 'Breathe. Then one ledge.'],
  },
};

/** Extra voices for remixed floors, so a new climb does not always argue about the same thing. */
export const REMIX_SPIRITS: Record<FloorId, readonly SpiritScript[]> = {
  1: [
    FLOOR_SPIRITS[1],
    { name: 'Perfect', line: 'If it is not perfect, hide it.', comebacks: ['Rough and real beats hidden.', 'One small corner first.'] },
    { name: 'All Of It', line: 'Look at all of it. All at once.', comebacks: ['I only need one pile.', 'Some of it is already done.'] },
  ],
  2: [
    FLOOR_SPIRITS[2],
    { name: 'Reread', line: 'Read your message again. It was weird.', comebacks: ['It said what I meant.', 'I can just ask them.'] },
    { name: 'Everyone', line: 'Everyone is talking about it. Probably.', comebacks: ['They are busy with their own.', 'I will ask one friend.'] },
  ],
  3: [
    FLOOR_SPIRITS[3],
    { name: 'Behind', line: 'Everyone your age is already up there.', comebacks: ['My pace still counts.', 'Breathe. This ledge, then rest.'] },
    { name: 'One More', line: 'You cannot stop now. You owe it.', comebacks: ['Rest is part of climbing.', 'One small step, then sleep.'] },
  ],
};
