// The "Best" ghost: records where the player walked and plays the best walk back.
import * as z from 'zod';

const RATE = 6; // samples per second
/** Past this many samples the path is thinned, so a slow afternoon still fits in localStorage. */
const MAX_SAMPLES = 1500;

export const ghostTrackSchema = z.object({
  seconds: z.number().positive(),
  /** Seconds between two samples. */
  every: z.number().positive(),
  /** x0, y0, x1, y1, ... in room pixels, measured at the player's feet. */
  path: z.array(z.number().int()).min(2).max(MAX_SAMPLES * 2 + 2),
});
export type GhostTrack = z.infer<typeof ghostTrackSchema>;

export class PathRecorder {
  seconds = 0;
  private every = 1 / RATE;
  private path: number[] = [];

  step(dt: number, x: number, y: number) {
    if (this.seconds >= (this.path.length / 2) * this.every) this.path.push(Math.round(x), Math.round(y));
    this.seconds += dt;
    if (this.path.length > MAX_SAMPLES * 2) {
      this.path = this.path.filter((_, i) => i % 4 < 2); // keep every second x, y pair
      this.every *= 2;
    }
  }

  track(): GhostTrack { return { seconds: this.seconds, every: this.every, path: this.path }; }
}

export interface GhostPose { x: number; y: number; vx: number; vy: number }

/** Where the ghost is after `t` seconds, or null once it has walked out of the door. */
export function ghostAt({ seconds, every, path }: GhostTrack, t: number): GhostPose | null {
  if (t >= seconds) return null;
  const at = t / every, last = path.length / 2 - 1;
  const i = Math.min(Math.floor(at), last), j = Math.min(i + 1, last);
  const [x, y] = [path[i * 2], path[i * 2 + 1]], dx = path[j * 2] - x, dy = path[j * 2 + 1] - y;
  // A jump no legs could make is a trip back to a checkpoint: blink there instead of sliding.
  const stretch = every * RATE;
  if (Math.abs(dx) > 40 * stretch || Math.abs(dy) > 80 * stretch) return { x, y, vx: 0, vy: 0 };
  const k = Math.min(1, at - i);
  return { x: x + dx * k, y: y + dy * k, vx: dx / every, vy: dy / every };
}
