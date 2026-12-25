import type { Sender } from './codec';
import { drawQr } from './qr';

/** Shows a pack as a moving series of codes until the returned function is called. */
export function playCodes(canvas: HTMLCanvasElement, sender: Sender, onCode: (shown: number, perSecond: number) => void): () => void {
  let running = true, shown = -1, due = 0;
  const started = performance.now();
  const stopSleep = keepAwake();
  const tick = (now: number) => {
    if (!running) return;
    // A slow phone shows fewer codes per second; it never skips code numbers.
    if (now - started >= due * (1000 / sender.fps)) {
      drawQr(canvas, sender.frame(++shown));
      due = Math.max(due + 1, Math.floor(((now - started) * sender.fps) / 1000));
      onCode(shown + 1, shown ? shown / ((now - started) / 1000) : 0);
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  return () => { running = false; stopSleep(); };
}

/** Stops the screen sleeping, where the browser supports it. */
export function keepAwake(): () => void {
  let lock: WakeLockSentinel | undefined, released = false;
  void (async () => {
    try { lock = await navigator.wakeLock?.request('screen'); if (released) await lock?.release(); } catch { /* optional */ }
  })();
  return () => { released = true; void lock?.release().catch(() => {}); };
}
