// Empty / error / loading patterns used by every app (spec §7). Never bare "Loading…" or raw API text.
import type { ReactNode } from 'react';
import { CircleAlert, Inbox, RotateCw, type LucideIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/controls';
import { cn } from '@/lib/cn';

export function EmptyState({ icon: Icon = Inbox, title, body, action, className }: { icon?: LucideIcon; title: ReactNode; body?: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cn('flex flex-col items-center gap-2 rounded-lg border border-dashed border-ink-300 bg-card px-6 py-10 text-center', className)}>
      <Icon aria-hidden className="size-8 text-ink-400" />
      <p className="text-title font-semibold">{title}</p>
      {body && <p className="max-w-prose text-body text-secondary-foreground">{body}</p>}
      {action && <div className="mt-2 flex flex-wrap justify-center gap-2">{action}</div>}
    </div>
  );
}

export function ErrorState({
  title = 'Something went wrong',
  body = 'Please try again. If it keeps happening, tell the operator or support.',
  onRetry,
  retryLabel = 'Try again',
  className,
}: {
  title?: ReactNode;
  body?: ReactNode;
  onRetry?: () => void;
  retryLabel?: ReactNode;
  className?: string;
}) {
  return (
    <div role="alert" className={cn('flex flex-col items-center gap-2 rounded-lg border border-emergency-border bg-emergency-bg px-6 py-8 text-center', className)}>
      <CircleAlert aria-hidden className="size-8 text-emergency" />
      <p className="text-title font-semibold text-foreground">{title}</p>
      <p className="max-w-prose text-body text-secondary-foreground">{body}</p>
      {onRetry && (
        <Button variant="secondary" onClick={onRetry} className="mt-2">
          <RotateCw aria-hidden />
          {retryLabel}
        </Button>
      )}
    </div>
  );
}

/** A few skeleton rows shaped like a list/table. */
export function SkeletonRows({ rows = 4, className }: { rows?: number; className?: string }) {
  return (
    <div className={cn('flex flex-col gap-2', className)} aria-busy="true" aria-label="Loading">
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className="h-11 w-full" />
      ))}
    </div>
  );
}
