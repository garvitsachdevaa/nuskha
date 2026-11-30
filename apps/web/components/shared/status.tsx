// Status pills and callouts. Meaning is never colour-only: every pill has an icon and a word (spec §2).
import type { ReactNode } from 'react';
import {
  BadgeCheck,
  Circle,
  Info,
  KeyRound,
  OctagonAlert,
  Sparkles,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/cn';

export type Tone = 'emergency' | 'priority' | 'routine' | 'success' | 'info' | 'ai' | 'neutral' | 'primary';

export function StatusPill({ tone = 'neutral', icon: Icon, children, className }: { tone?: Tone; icon?: LucideIcon; children: ReactNode; className?: string }) {
  return (
    <Badge tone={tone} className={className}>
      {Icon && <Icon aria-hidden strokeWidth={2.25} />}
      <span className="truncate">{children}</span>
    </Badge>
  );
}

const URGENCY: Record<string, { tone: Tone; icon: LucideIcon; label: string }> = {
  EMERGENCY: { tone: 'emergency', icon: OctagonAlert, label: 'Emergency' },
  PRIORITY: { tone: 'priority', icon: TriangleAlert, label: 'Priority' },
  ROUTINE: { tone: 'routine', icon: Circle, label: 'Routine' },
};

export function UrgencyPill({ urgency, className }: { urgency: string; className?: string }) {
  const u = URGENCY[urgency] ?? URGENCY.ROUTINE!;
  return (
    <StatusPill tone={u.tone} icon={u.icon} className={className}>
      {u.label}
    </StatusPill>
  );
}

export function VerifiedPill({ children = 'Verified' }: { children?: ReactNode }) {
  return (
    <StatusPill tone="success" icon={BadgeCheck}>
      {children}
    </StatusPill>
  );
}

const CALLOUT = {
  critical: { box: 'border-emergency-border bg-emergency-bg', title: 'text-emergency', icon: OctagonAlert },
  warning: { box: 'border-priority-border bg-priority-bg', title: 'text-priority', icon: TriangleAlert },
  info: { box: 'border-info-border bg-info-bg', title: 'text-info', icon: Info },
  success: { box: 'border-success-border bg-success-bg', title: 'text-success', icon: BadgeCheck },
  ai: { box: 'border-border border-s-[3px] border-s-ai bg-card', title: 'text-ai', icon: Sparkles },
} as const;

export function Callout({
  tone,
  title,
  children,
  action,
  icon,
  className,
  role,
}: {
  tone: keyof typeof CALLOUT;
  title?: ReactNode;
  children?: ReactNode;
  action?: ReactNode;
  icon?: LucideIcon;
  className?: string;
  role?: 'alert' | 'status';
}) {
  const c = CALLOUT[tone];
  const Icon = icon ?? c.icon;
  return (
    <div role={role ?? (tone === 'critical' ? 'alert' : 'status')} className={cn('flex gap-3 rounded-md border p-3 sm:p-4', c.box, className)}>
      <Icon aria-hidden className={cn('mt-0.5 size-5 shrink-0', c.title)} />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        {title && <p className={cn('font-semibold', c.title)}>{title}</p>}
        {children && <div className="text-body text-foreground">{children}</div>}
        {action && <div className="mt-1 flex flex-wrap gap-2">{action}</div>}
      </div>
    </div>
  );
}

/** R3 label, verbatim. Never collapse the header; the body may be collapsed by the caller. */
export const AI_CONSIDERATIONS_LABEL = 'AI-generated considerations, not a diagnosis';

/** AI content marker: violet badge + 3px start rule; body stays on the neutral surface (spec §3.1). */
export function AIBlock({ title = AI_CONSIDERATIONS_LABEL, children, className, action }: { title?: ReactNode; children?: ReactNode; className?: string; action?: ReactNode }) {
  return (
    <Callout tone="ai" title={title} className={className} action={action}>
      {children}
    </Callout>
  );
}

export function AIBadge({ children = 'AI' }: { children?: ReactNode }) {
  return (
    <StatusPill tone="ai" icon={Sparkles}>
      {children}
    </StatusPill>
  );
}

/** Staff-only notice that a feature needs an API key (CLAUDE.md "key not set"). Patients get a neutral fallback instead. */
export function KeyNotSetCallout({ keyName, feature, className }: { keyName: string; feature: string; className?: string }) {
  return (
    <Callout tone="info" icon={KeyRound} title={`${feature} is unavailable`} className={className}>
      <span lang="en">
        Needs <code className="rounded-sm bg-muted px-1 font-mono text-small">{keyName}</code>. Add it to <code className="font-mono text-small">.env</code> and restart. Other features keep working.
      </span>
    </Callout>
  );
}
