'use client';
/** Short beep pattern via WebAudio (no asset files). EMERGENCY = louder, longer, repeated. */
export function playAlert(loud: boolean) {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const beeps = loud ? 6 : 2;
    for (let i = 0; i < beeps; i++) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = loud ? 'square' : 'sine';
      osc.frequency.value = loud ? (i % 2 ? 660 : 990) : 880;
      gain.gain.value = loud ? 0.25 : 0.08;
      osc.connect(gain).connect(ctx.destination);
      const t0 = ctx.currentTime + i * 0.3;
      osc.start(t0);
      osc.stop(t0 + 0.2);
    }
    setTimeout(() => void ctx.close(), beeps * 300 + 500);
  } catch {
    // audio is best-effort
  }
}

/** Calls `fn` now and then every `ms` (fallback when realtime is down). */
export { usePolling } from './polling';
