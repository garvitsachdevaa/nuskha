'use client';
// SLA / access countdown. Tone: neutral → priority under 50% left → emergency when overdue.
// Screen readers get a per-minute text, never a per-second announcement.
import { useEffect, useState } from 'react';
import { Clock } from 'lucide-react';
import { fmtDuration } from '@/lib/fmt';
import { cn } from '@/lib/cn';

export function useNow(intervalMs = 30_000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

export function countdownState(until: number, now: number, totalMs?: number) {
  const left = until - now;
  const overdue = left < 0;
  const fraction = totalMs ? Math.max(0, Math.min(1, left / totalMs)) : 1;
  const tone: 'neutral' | 'priority' | 'emergency' = overdue ? 'emergency' : totalMs && fraction < 0.5 ? 'priority' : 'neutral';
  const text = overdue ? `${fmtDuration(-left)} overdue` : `${fmtDuration(left)} left`;
  return { left, overdue, fraction, tone, text };
}

const TONE = {
  neutral: { text: 'text-secondary-foreground', chip: 'border-border bg-card text-secondary-foreground', bar: 'bg-ink-400' },
  priority: { text: 'text-priority', chip: 'border-priority-border bg-priority-bg text-priority', bar: 'bg-priority' },
  emergency: { text: 'text-emergency font-semibold', chip: 'border-emergency bg-emergency text-white', bar: 'bg-emergency' },
};

export function Countdown({
  until,
  totalMs,
  variant = 'chip',
  label,
  className,
}: {
  until: Date | string;
  totalMs?: number;
  variant?: 'text' | 'chip' | 'bar';
  label?: string;
  className?: string;
}) {
  const now = useNow();
  const s = countdownState(new Date(until).getTime(), now, totalMs);
  const t = TONE[s.tone];
  const sr = <span className="sr-only">{label ? `${label}: ` : ''}{s.text}</span>;

  if (variant === 'text') {
    return (
      <span className={cn('tabular-nums', t.text, className)} aria-live="off">
        <span aria-hidden>{s.text}</span>
        {sr}
      </span>
    );
  }
  if (variant === 'bar') {
    return (
      <span className={cn('inline-flex min-w-24 flex-col gap-1', className)}>
        <span className={cn('text-small tabular-nums', t.text)} aria-hidden>
          {s.text}
        </span>
        <span className="h-1.5 w-full overflow-hidden rounded-full bg-ink-200" aria-hidden>
          <span className={cn('block h-full rounded-full', t.bar)} style={{ width: `${s.overdue ? 100 : Math.round((1 - s.fraction) * 100)}%` }} />
        </span>
        {sr}
      </span>
    );
  }
  return (
    <span className={cn('inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-small tabular-nums', t.chip, className)}>
      <Clock aria-hidden className="size-3.5" />
      <span aria-hidden>{s.text}</span>
      {sr}
    </span>
  );
}
