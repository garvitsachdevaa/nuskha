// Progress through a flow. dots = kiosk (pictogram-friendly), list = Rx editor / alert lifecycle.
import type { ReactNode } from 'react';
import { Check } from 'lucide-react';
import { cn } from '@/lib/cn';

export type Step = { label: ReactNode; icon?: ReactNode };

export function Stepper({
  steps,
  current,
  variant = 'list',
  srLabel = (i: number, n: number) => `Step ${i} of ${n}`,
  className,
}: {
  steps: Step[];
  /** 0-based index of the current step. */
  current: number;
  variant?: 'dots' | 'list';
  srLabel?: (i: number, n: number) => string;
  className?: string;
}) {
  if (variant === 'dots') {
    return (
      <div className={cn('flex items-center gap-2', className)}>
        <span className="sr-only">{srLabel(current + 1, steps.length)}</span>
        {steps.map((s, i) => (
          <span
            key={i}
            aria-hidden
            className={cn(
              'flex items-center justify-center rounded-full transition-all',
              s.icon ? 'size-9 border-2' : 'size-2.5',
              i < current && (s.icon ? 'border-primary bg-primary text-primary-foreground' : 'bg-primary'),
              i === current && (s.icon ? 'border-primary bg-primary-subtle text-link' : 'w-6 bg-primary'),
              i > current && (s.icon ? 'border-ink-300 text-ink-400' : 'bg-ink-300'),
            )}
          >
            {s.icon && (i < current ? <Check className="size-4" /> : s.icon)}
          </span>
        ))}
      </div>
    );
  }
  return (
    <ol className={cn('flex flex-wrap items-center gap-x-2 gap-y-1', className)}>
      {steps.map((s, i) => (
        <li key={i} className="flex items-center gap-2" aria-current={i === current ? 'step' : undefined}>
          <span
            className={cn(
              'flex size-6 shrink-0 items-center justify-center rounded-full border text-caption font-semibold tabular-nums',
              i < current && 'border-primary bg-primary text-primary-foreground',
              i === current && 'border-primary text-link',
              i > current && 'border-ink-300 text-muted-foreground',
            )}
          >
            {i < current ? <Check className="size-3.5" aria-hidden /> : <bdi dir="ltr">{i + 1}</bdi>}
          </span>
          <span className={cn('text-small', i === current ? 'font-semibold text-foreground' : 'text-muted-foreground')}>{s.label}</span>
          {i < steps.length - 1 && <span aria-hidden className="h-px w-6 bg-ink-300" />}
        </li>
      ))}
    </ol>
  );
}
