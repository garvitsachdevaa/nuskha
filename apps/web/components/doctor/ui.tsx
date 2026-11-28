'use client';
import { useEffect, useState } from 'react';
import type { Urgency } from './types';

/** Re-renders every `ms` and returns the current time (for countdowns). */
export function useNow(ms = 1000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

/** Calls `fn` now and then every `ms` (stand-in for realtime until G5's useRealtime is on this branch). */
export function usePolling(fn: () => void, ms: number, deps: unknown[]) {
  useEffect(() => {
    fn();
    const t = setInterval(fn, ms);
    return () => clearInterval(t);
  }, deps); // eslint-disable-line react-hooks/exhaustive-deps
}

export function formatCountdown(msLeft: number): string {
  const neg = msLeft < 0;
  const s = Math.floor(Math.abs(msLeft) / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const body = h > 0 ? `${h}h ${String(m).padStart(2, '0')}m` : `${m}:${String(sec).padStart(2, '0')}`;
  return neg ? `-${body}` : body;
}

const URGENCY_STYLE: Record<Urgency, { icon: string; cls: string }> = {
  EMERGENCY: { icon: '🔴', cls: 'bg-red-600 text-white' },
  PRIORITY: { icon: '🟠', cls: 'bg-orange-100 text-orange-900 border border-orange-300' },
  ROUTINE: { icon: '⚪', cls: 'bg-gray-100 text-gray-700 border border-gray-300' },
};

export function UrgencyBadge({ urgency }: { urgency: Urgency }) {
  const s = URGENCY_STYLE[urgency];
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ${s.cls}`}>
      {s.icon} {urgency}
    </span>
  );
}

/** "SLA 4:12" style timer; red when breached, amber past half. */
export function Countdown({
  label,
  until,
  now,
  warnBelowMs,
}: {
  label: string;
  until: string | null;
  now: number;
  warnBelowMs?: number;
}) {
  if (!until) return <span className="text-xs text-gray-400">{label} —</span>;
  const left = new Date(until).getTime() - now;
  const cls =
    left < 0 ? 'text-red-700 font-semibold' : warnBelowMs !== undefined && left < warnBelowMs ? 'text-amber-700' : 'text-gray-700';
  return (
    <span className={`text-xs tabular-nums ${cls}`} title={new Date(until).toLocaleString()}>
      {label} {left < 0 ? `overdue ${formatCountdown(-left)}` : formatCountdown(left)}
    </span>
  );
}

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
