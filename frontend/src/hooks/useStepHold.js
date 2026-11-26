// Step-based rotation (docs/plans/tapo-camera.md, 3.5 and 3.7): a tap sends one
// step; holding repeats a step every `intervalMs`, but never sends the next
// before the previous one has answered, so a slow link cannot build a queue
// that keeps the camera moving after release.
import { useCallback, useEffect, useRef } from 'react';

export const STEP_REPEAT_MS = 400;

export function useStepHold(sendStep, { intervalMs = STEP_REPEAT_MS, onError } = {}) {
  const heldRef = useRef(null);
  const busyRef = useRef(false);
  const timerRef = useRef(null);
  const sendRef = useRef(sendStep);
  const onErrorRef = useRef(onError);
  sendRef.current = sendStep;
  onErrorRef.current = onError;

  const tick = useCallback(async () => {
    timerRef.current = null;
    const direction = heldRef.current;
    if (!direction || busyRef.current) return;
    busyRef.current = true;
    const startedAt = Date.now();
    try {
      await sendRef.current(direction);
    } catch (err) {
      // 429: another step for this camera is still running; just try again.
      if (err?.response?.status !== 429) {
        heldRef.current = null;
        busyRef.current = false;
        onErrorRef.current?.(err);
        return;
      }
    }
    busyRef.current = false;
    if (!heldRef.current) return;
    timerRef.current = setTimeout(tick, Math.max(0, intervalMs - (Date.now() - startedAt)));
  }, [intervalMs]);

  const start = useCallback((direction) => {
    if (heldRef.current === direction) return;
    heldRef.current = direction;
    if (!busyRef.current && !timerRef.current) tick();
  }, [tick]);

  const stop = useCallback(() => {
    heldRef.current = null;
    clearTimeout(timerRef.current);
    timerRef.current = null;
  }, []);

  useEffect(() => stop, [stop]);

  return { start, stop };
}
