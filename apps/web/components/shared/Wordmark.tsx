import { cn } from '@/lib/cn';

export const DEPARTMENT_LINE = 'Department of Health & Family Welfare, Telangana (pilot)';
export const SERVICE_LINE = 'Free government teleconsultation';

/** The Nuskha monogram: a rounded square holding an "N" whose last stroke ends in a small notch (a pen nib). */
export function Monogram({ size = 28, className }: { size?: number; className?: string }) {
  return (
    <svg viewBox="0 0 32 32" width={size} height={size} aria-hidden className={cn('shrink-0', className)}>
      <rect width="32" height="32" rx="8" fill="var(--primary)" />
      <path d="M10 23V9l12 14V9" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="22" cy="6.5" r="1.6" fill="#fff" />
    </svg>
  );
}

export function Wordmark({
  size = 'md',
  subline,
  className,
}: {
  size?: 'sm' | 'md' | 'lg';
  /** 'department' | 'service' | custom text | none */
  subline?: 'department' | 'service' | string;
  className?: string;
}) {
  const s = { sm: { m: 24, t: 'text-title' }, md: { m: 28, t: 'text-h3' }, lg: { m: 40, t: 'text-h1' } }[size];
  const sub = subline === 'department' ? DEPARTMENT_LINE : subline === 'service' ? SERVICE_LINE : subline;
  return (
    <span className={cn('inline-flex items-center gap-2.5', className)}>
      <Monogram size={s.m} />
      <span className="flex flex-col leading-tight">
        <span lang="en" className={cn(s.t, 'font-semibold tracking-tight text-foreground')}>
          Nuskha
        </span>
        {sub && (
          <span lang="en" className="text-caption text-muted-foreground sm:text-small">
            {sub}
          </span>
        )}
      </span>
    </span>
  );
}
