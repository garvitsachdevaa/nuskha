import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/cn';

export const badgeVariants = cva(
  'inline-flex max-w-full items-center gap-1 rounded-full border px-2 py-0.5 text-small font-medium [&_svg]:size-3.5 [&_svg]:shrink-0',
  {
    variants: {
      tone: {
        neutral: 'border-border bg-muted text-secondary-foreground',
        primary: 'border-brand-200 bg-primary-subtle text-link',
        emergency: 'border-emergency bg-emergency text-white',
        priority: 'border-priority-border bg-priority-bg text-priority',
        routine: 'border-routine-border bg-routine-bg text-routine',
        success: 'border-success-border bg-success-bg text-success',
        info: 'border-info-border bg-info-bg text-info',
        ai: 'border-ai-border bg-ai-bg text-ai',
        outline: 'border-input bg-card text-foreground',
      },
    },
    defaultVariants: { tone: 'neutral' },
  },
);

export type BadgeProps = React.ComponentProps<'span'> & VariantProps<typeof badgeVariants>;

export function Badge({ className, tone, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ tone }), className)} {...props} />;
}
