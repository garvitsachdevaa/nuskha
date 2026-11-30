// One medicine as the patient (or pharmacist) sees it. Medicine name stays English, LTR (spec §4.4).
import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { DoseSchedule } from './DoseSchedule';
import { EN_DOSE_LABELS, type DoseLabels, type Timing } from './dose';
import { Bdi } from './text';
import { TranslatedByAi } from './translation';

export function MedicineCard({
  name,
  strength,
  form,
  dose,
  frequency,
  timing,
  durationDays,
  instructions,
  alternatives,
  translatedByAi,
  labels = EN_DOSE_LABELS,
  alternativesLabel = 'Allowed alternatives',
  className,
}: {
  name: string;
  strength?: string | null;
  form?: string | null;
  dose?: string | null;
  frequency: string;
  timing?: Timing;
  durationDays: number;
  instructions?: ReactNode;
  alternatives?: string[];
  translatedByAi?: boolean;
  labels?: DoseLabels;
  alternativesLabel?: ReactNode;
  className?: string;
}) {
  return (
    <article className={cn('flex flex-col gap-3 rounded-lg border border-border bg-card p-4', className)}>
      <header className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h3 lang="en" className="text-h3 font-semibold">
          <Bdi>
            {name}
            {strength ? ` ${strength}` : ''}
          </Bdi>
        </h3>
        <span className="text-small text-muted-foreground">
          <Bdi>{[form, dose].filter(Boolean).join(' · ')}</Bdi>
          {' · '}
          {labels.days.replace('{n}', String(durationDays))}
        </span>
      </header>
      <DoseSchedule frequency={frequency} timing={timing} labels={labels} />
      {instructions && (
        <div className="flex flex-col gap-0.5">
          <p className="text-body">{instructions}</p>
          {translatedByAi && <TranslatedByAi />}
        </div>
      )}
      {alternatives && alternatives.length > 0 && (
        <p className="text-small text-secondary-foreground">
          {alternativesLabel}:{' '}
          <span lang="en">
            <Bdi>{alternatives.join(', ')}</Bdi>
          </span>
        </p>
      )}
    </article>
  );
}
