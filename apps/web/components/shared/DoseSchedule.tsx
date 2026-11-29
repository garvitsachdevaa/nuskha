// Morning / afternoon / night dose cells with pictograms + counts, plus a food chip.
// Shared by the printout, patient app, verify page and doctor Rx editor so one encoding is used everywhere.
import { cn } from '@/lib/cn';
import { Afternoon, AfterFood, BeforeFood, Morning, Night } from './pictograms';
import { EN_DOSE_LABELS, parseFrequency, type DoseLabels, type Timing } from './dose';

const SIZES = {
  sm: { cell: 'min-w-14 px-1.5 py-1 gap-0.5', icon: 20, text: 'text-caption' },
  md: { cell: 'min-w-20 px-2 py-2 gap-1', icon: 30, text: 'text-small' },
  print: { cell: 'w-[18mm] min-h-[18mm] px-1 py-1.5 gap-0.5', icon: 34, text: 'text-[10pt]' },
} as const;

export function DoseSchedule({
  frequency,
  timing,
  labels = EN_DOSE_LABELS,
  size = 'md',
  className,
}: {
  frequency: string;
  timing?: Timing;
  labels?: DoseLabels;
  size?: keyof typeof SIZES;
  className?: string;
}) {
  const counts = parseFrequency(frequency);
  const s = SIZES[size];
  const slots = [
    { Icon: Morning, label: labels.morning },
    { Icon: Afternoon, label: labels.afternoon },
    { Icon: Night, label: labels.night },
  ];
  const food = timing === 'BEFORE_FOOD' ? { Icon: BeforeFood, label: labels.beforeFood } : timing === 'AFTER_FOOD' ? { Icon: AfterFood, label: labels.afterFood } : null;

  return (
    <div className={cn('flex flex-wrap items-stretch gap-1.5', className)}>
      <ol className="flex gap-1.5" aria-label={slots.map((x, i) => `${x.label}: ${counts[i] || 0}`).join(', ')}>
        {slots.map(({ Icon, label }, i) => {
          const n = counts[i]!;
          return (
            <li
              key={label}
              aria-hidden
              className={cn(
                'flex flex-col items-center justify-center rounded-md border text-center',
                s.cell,
                n > 0 ? 'border-foreground text-foreground' : 'border-dashed border-ink-300 text-ink-400 print:border-ink-400',
              )}
            >
              <Icon title={label} size={s.icon} />
              <span className={cn('font-semibold tabular-nums', s.text)}>
                <bdi dir="ltr">{n > 0 ? `×${n}` : '—'}</bdi>
              </span>
              <span className={cn('leading-tight', s.text, size === 'sm' && 'sr-only')}>{label}</span>
            </li>
          );
        })}
      </ol>
      {food && (
        <div className={cn('flex flex-col items-center justify-center rounded-md border border-foreground text-center', s.cell)}>
          <food.Icon title={food.label} size={s.icon} />
          <span className={cn('leading-tight', s.text)}>{food.label}</span>
        </div>
      )}
    </div>
  );
}
