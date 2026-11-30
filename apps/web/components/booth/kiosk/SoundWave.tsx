'use client';
// Sound-wave bars that move with the AI voice. Reads live levels from the kiosk player when the audio is
// routed through an analyser; otherwise (or while the voice is still loading) animates a gentle synthetic
// wave. Bars are updated with requestAnimationFrame straight on the DOM, so React does not re-render per frame.
// prefers-reduced-motion: static bars, no animation.
import { useEffect, useRef } from 'react';
import { cn } from '@/lib/cn';
import { useKiosk } from './KioskContext';

export function SoundWave({
  bars = 24,
  active = true,
  className,
  barClassName,
}: {
  bars?: number;
  /** true while the voice is audible; false = "about to speak" (low, slow breathing). */
  active?: boolean;
  className?: string;
  barClassName?: string;
}) {
  const { readLevels } = useKiosk();
  const refs = useRef<(HTMLSpanElement | null)[]>([]);

  useEffect(() => {
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const set = (i: number, v: number) => {
      const el = refs.current[i];
      if (el) el.style.transform = `scaleY(${Math.max(0.12, Math.min(1, v)).toFixed(3)})`;
    };
    if (reduced) {
      for (let i = 0; i < bars; i++) set(i, active ? 0.35 + 0.35 * Math.sin((i / bars) * Math.PI) : 0.2);
      return;
    }
    const data = new Uint8Array(64);
    const shown = new Array<number>(bars).fill(0.12);
    let raf = 0;
    const tick = (t: number) => {
      const live = active && readLevels(data);
      for (let i = 0; i < bars; i++) {
        // Mirror around the centre so the wave looks symmetric; voices sit in the lower bins.
        const d = Math.abs(i - (bars - 1) / 2) / (bars / 2); // 0 centre .. 1 edges
        let target: number;
        if (live) {
          // 128-point FFT: each bin is ~375 Hz, so bins 1..13 cover the speech band (~0.4–5 kHz).
          const bin = 1 + Math.floor(d * 12);
          target = Math.pow(data[bin]! / 255, 0.8) * (1.2 - d * 0.35);
        } else if (active) {
          // No analyser (e.g. autoplay context not yet unlocked): a lively synthetic wave.
          target = 0.3 + 0.45 * Math.abs(Math.sin(t / 170 + i * 0.55) * Math.cos(t / 410 - i * 0.3)) * (1 - d * 0.5);
        } else {
          target = 0.16 + 0.1 * (0.5 + 0.5 * Math.sin(t / 380 - i * 0.45));
        }
        // Rise fast, fall slowly: reads as a voice, not as flicker.
        shown[i] = target > shown[i]! ? shown[i]! + (target - shown[i]!) * 0.6 : shown[i]! + (target - shown[i]!) * 0.18;
        set(i, shown[i]!);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [bars, active, readLevels]);

  return (
    <span aria-hidden className={cn('flex h-8 items-center gap-[3px]', className)}>
      {Array.from({ length: bars }, (_, i) => (
        <span
          key={i}
          ref={(el) => {
            refs.current[i] = el;
          }}
          className={cn('h-full w-1 origin-center rounded-full bg-primary transition-none', barClassName)}
          style={{ transform: 'scaleY(0.12)' }}
        />
      ))}
    </span>
  );
}
