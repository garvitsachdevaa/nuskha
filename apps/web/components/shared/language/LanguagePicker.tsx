'use client';
// One language picker for every app (spec §4.2). No per-language tabs or pills anywhere.
//  - kiosk:   full screen, big tiles, suggestions first, "Other language: ask the operator"; search only for the operator.
//  - patient: bottom sheet, suggestions, search, all 23; languages without patient strings say "Shown in English for now".
//  - desktop: popover with a searchable list.
import { forwardRef, useState, type ReactNode } from 'react';
import { Check, ChevronDown, MessageCircleQuestion, Volume2 } from 'lucide-react';
import { langMeta, type LangMeta } from '@nuskha/i18n/lang-meta';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/overlays';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { cn } from '@/lib/cn';
import { orderLanguages } from './order';
import { langAttrs } from '../text';

export const OTHER_LANGUAGE = 'other';

type Labels = {
  title: ReactNode;
  suggested: ReactNode;
  all: ReactNode;
  search: string;
  noResults: ReactNode;
  englishOnly: ReactNode;
  other: ReactNode;
};
const EN_LABELS: Labels = {
  title: 'Choose your language',
  suggested: 'Suggested',
  all: 'All languages',
  search: 'Search languages',
  noResults: 'No language found',
  englishOnly: 'Shown in English for now',
  other: 'Other language: ask the operator',
};

/** Current language as a chip: endonym (in its own script) + speaker icon + chevron. 48px tall. */
export const LanguageChip = forwardRef<HTMLButtonElement, { lang: string; className?: string; size?: 'md' | 'lg' } & React.ComponentProps<'button'>>(
  function LanguageChip({ lang, className, size = 'md', ...props }, ref) {
    const m = langMeta(lang);
    return (
      <button
        ref={ref}
        type="button"
        aria-label={`Language: ${m.englishName}. Change language`}
        className={cn(
          'inline-flex items-center gap-2 rounded-full border border-input bg-card text-foreground hover:bg-muted',
          size === 'lg' ? 'min-h-14 px-5 text-title' : 'min-h-12 px-4 text-body',
          className,
        )}
        {...props}
      >
        <Volume2 aria-hidden className="size-4 shrink-0 text-muted-foreground" />
        <span {...langAttrs(m.code)} className="font-medium">
          {m.endonym}
        </span>
        <ChevronDown aria-hidden className="size-4 shrink-0 text-muted-foreground" />
      </button>
    );
  },
);

function Row({ m, selected, hint }: { m: LangMeta; selected: boolean; hint?: ReactNode }) {
  return (
    <>
      <span className="flex min-w-0 flex-1 flex-col items-start">
        <span {...langAttrs(m.code)} className="text-title font-medium leading-snug">
          {m.endonym}
        </span>
        <span lang="en" className="text-small text-muted-foreground">
          {m.englishName}
          {hint ? <> · {hint}</> : null}
        </span>
      </span>
      {selected && <Check aria-hidden className="size-5 text-primary" />}
    </>
  );
}

function SearchList({
  value,
  suggested,
  variant,
  labels,
  onSelect,
}: {
  value: string;
  suggested: string[];
  variant: 'patient' | 'desktop' | 'kiosk';
  labels: Labels;
  onSelect: (code: string) => void;
}) {
  const { suggested: sugg, rest } = orderLanguages({ suggested, variant });
  const item = (m: LangMeta) => (
    <CommandItem key={m.code} value={`${m.code} ${m.englishName} ${m.endonym}`} onSelect={() => onSelect(m.code)}>
      <Row m={m} selected={m.code === value} hint={variant === 'patient' && !m.patientUi ? labels.englishOnly : undefined} />
    </CommandItem>
  );
  return (
    <Command loop>
      <CommandInput placeholder={labels.search} />
      <CommandList>
        <CommandEmpty>{labels.noResults}</CommandEmpty>
        {sugg.length > 0 && <CommandGroup heading={labels.suggested}>{sugg.map(item)}</CommandGroup>}
        <CommandGroup heading={labels.all}>{rest.map(item)}</CommandGroup>
      </CommandList>
    </Command>
  );
}

function KioskTiles({
  value,
  suggested,
  labels,
  onSelect,
  showSearch,
}: {
  value: string;
  suggested: string[];
  labels: Labels;
  onSelect: (code: string) => void;
  showSearch?: boolean;
}) {
  const { suggested: sugg, rest } = orderLanguages({ suggested, variant: 'kiosk' });
  const tile = (m: LangMeta, big: boolean) => (
    <button
      key={m.code}
      type="button"
      onClick={() => onSelect(m.code)}
      aria-pressed={m.code === value}
      className={cn(
        'flex min-h-[72px] flex-col items-center justify-center gap-0.5 rounded-xl border-2 bg-card px-3 text-center hover:border-primary',
        m.code === value ? 'border-primary bg-primary-subtle' : 'border-ink-300',
        big && 'min-h-24',
      )}
    >
      <span {...langAttrs(m.code)} className={cn('font-semibold', big ? 'text-h1' : 'text-h3')}>
        {m.endonym}
      </span>
      <span lang="en" className="text-small text-muted-foreground">
        {m.englishName}
      </span>
    </button>
  );
  return (
    <div className="flex flex-col gap-6">
      {sugg.length > 0 && (
        <section className="flex flex-col gap-3">
          <h3 className="text-title font-semibold text-secondary-foreground">{labels.suggested}</h3>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(14rem,1fr))] gap-3">{sugg.map((m) => tile(m, true))}</div>
        </section>
      )}
      <section className="flex flex-col gap-3">
        <h3 className="text-title font-semibold text-secondary-foreground">{labels.all}</h3>
        <div className="grid grid-cols-[repeat(auto-fill,minmax(11rem,1fr))] gap-3">
          {rest.map((m) => tile(m, false))}
          <button
            type="button"
            onClick={() => onSelect(OTHER_LANGUAGE)}
            className="flex min-h-[72px] items-center justify-center gap-2 rounded-xl border-2 border-dashed border-ink-400 bg-card px-3 text-center text-body font-medium hover:border-primary"
          >
            <MessageCircleQuestion aria-hidden className="size-6 shrink-0" />
            {labels.other}
          </button>
        </div>
      </section>
      {showSearch && (
        <section className="rounded-lg border border-border">
          <p className="px-3 pt-3 text-small font-semibold text-muted-foreground">Operator search</p>
          <SearchList value={value} suggested={[]} variant="desktop" labels={labels} onSelect={onSelect} />
        </section>
      )}
    </div>
  );
}

export function LanguageSheet({
  open,
  onOpenChange,
  value,
  suggested = [],
  variant,
  onSelect,
  showSearch,
  labels: labelOverrides,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  value: string;
  suggested?: string[];
  variant: 'kiosk' | 'patient';
  onSelect: (code: string) => void;
  /** Kiosk only: operator search. */
  showSearch?: boolean;
  labels?: Partial<Labels>;
}) {
  const labels = { ...EN_LABELS, ...labelOverrides };
  const pick = (code: string) => {
    onSelect(code);
    onOpenChange(false);
  };
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side={variant === 'kiosk' ? 'full' : 'bottom'} className={variant === 'kiosk' ? 'p-6 sm:p-10' : 'gap-0'}>
        <SheetHeader className={variant === 'kiosk' ? 'p-0' : undefined}>
          <SheetTitle className={variant === 'kiosk' ? 'text-h1' : undefined}>{labels.title}</SheetTitle>
          <SheetDescription className="sr-only">{labels.title}</SheetDescription>
        </SheetHeader>
        {variant === 'kiosk' ? (
          <KioskTiles value={value} suggested={suggested} labels={labels} onSelect={pick} showSearch={showSearch} />
        ) : (
          <div className="px-2 pb-4">
            <SearchList value={value} suggested={suggested} variant="patient" labels={labels} onSelect={pick} />
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}

/** Desktop: chip + popover search list (staff, gov, verify). */
export function LanguagePopover({
  value,
  suggested = [],
  onSelect,
  labels: labelOverrides,
}: {
  value: string;
  suggested?: string[];
  onSelect: (code: string) => void;
  labels?: Partial<Labels>;
}) {
  const [open, setOpen] = useState(false);
  const labels = { ...EN_LABELS, ...labelOverrides };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <LanguageChip lang={value} />
      </PopoverTrigger>
      <PopoverContent className="w-80 p-0" align="end">
        <SearchList
          value={value}
          suggested={suggested}
          variant="desktop"
          labels={labels}
          onSelect={(c) => {
            onSelect(c);
            setOpen(false);
          }}
        />
      </PopoverContent>
    </Popover>
  );
}
