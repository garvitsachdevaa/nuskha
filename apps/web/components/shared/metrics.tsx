'use client';
// Dashboard pieces: StatTile (value + delta + source/freshness), FreshnessChip, EnvironmentBadge.
import type { ReactNode } from 'react';
import { ArrowDownRight, ArrowUpRight, FlaskConical } from 'lucide-react';
import { fmtTime } from '@/lib/fmt';
import { cn } from '@/lib/cn';
import { useNow } from './Countdown';
import { StatusPill } from './status';

export function StatTile({
  label,
  value,
  delta,
  deltaGood = 'up',
  source,
  asOf,
  tone = 'neutral',
  href,
  className,
}: {
  label: ReactNode;
  value: ReactNode;
  delta?: { value: number; label?: string };
  deltaGood?: 'up' | 'down';
  source?: ReactNode;
  asOf?: Date;
  tone?: 'neutral' | 'emergency' | 'priority' | 'success';
  href?: string;
  className?: string;
}) {
  const up = (delta?.value ?? 0) > 0;
  const good = delta && delta.value !== 0 ? (up ? deltaGood === 'up' : deltaGood === 'down') : null;
  const body = (
    <>
      <span className="text-small text-secondary-foreground">{label}</span>
      <span
        className={cn(
          'text-h1 font-semibold tabular-nums',
          tone === 'emergency' && 'text-emergency',
          tone === 'priority' && 'text-priority',
          tone === 'success' && 'text-success',
        )}
      >
        {value}
      </span>
      {delta && delta.value !== 0 && (
        <span className={cn('inline-flex items-center gap-1 text-small tabular-nums', good ? 'text-success' : 'text-emergency')}>
          {up ? <ArrowUpRight aria-hidden className="size-4" /> : <ArrowDownRight aria-hidden className="size-4" />}
          <bdi dir="ltr">{up ? '+' : ''}{delta.value}</bdi> {delta.label}
        </span>
      )}
      {(source || asOf) && (
        <span className="mt-auto pt-2 text-caption text-muted-foreground">
          {source}
          {source && asOf ? ' · ' : ''}
          {asOf && `as of ${fmtTime(asOf)} IST`}
        </span>
      )}
    </>
  );
  const cls = cn('flex min-h-32 flex-col gap-1 rounded-lg border border-border bg-card p-4', href && 'hover:border-ink-400', className);
  return href ? (
    <a href={href} className={cls}>
      {body}
    </a>
  ) : (
    <div className={cls}>{body}</div>
  );
}

export function FreshnessChip({ at, staleAfterMs = 120_000, className }: { at: Date | null; staleAfterMs?: number; className?: string }) {
  const now = useNow(15_000);
  const stale = !at || now - at.getTime() > staleAfterMs;
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-small',
        stale ? 'border-priority-border bg-priority-bg text-priority' : 'border-border bg-card text-secondary-foreground',
        className,
      )}
    >
      <span aria-hidden className={cn('size-2 rounded-full', stale ? 'bg-priority' : 'bg-success motion-safe:animate-pulse')} />
      {stale ? 'Reconnecting…' : <>Live · updated {at ? fmtTime(at) : ''} IST</>}
    </span>
  );
}

export function EnvironmentBadge({ demo }: { demo: boolean }) {
  if (!demo) return null;
  return (
    <StatusPill tone="priority" icon={FlaskConical}>
      Demo data
    </StatusPill>
  );
}
