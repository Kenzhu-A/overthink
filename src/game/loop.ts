/** Frames in a row that may fail before the room itself is given up on: half a second. */
const STUCK_AFTER = 30;

/** Runs `tick` once per frame. One failed frame is skipped; `onStuck` is called once if they keep failing. */
export function startLoop(tick: (dt: number) => void, onStuck: () => void): () => void {
  let id = 0, last = performance.now(), failures = 0;
  const frame = (now: number) => {
    id = requestAnimationFrame(frame); // booked first, so nothing below can stop the game for good
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    try {
      tick(dt);
      failures = 0;
    } catch (error) {
      if (++failures === 1) console.error('[overthink] a frame failed', error);
      if (failures === STUCK_AFTER) onStuck();
    }
  };
  id = requestAnimationFrame(frame);
  return () => cancelAnimationFrame(id);
}
