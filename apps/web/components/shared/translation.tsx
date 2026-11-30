// Translation states (spec §4.5). A raw "[te-IN] ..." tag must never reach a screen or paper.
import type { ReactNode } from 'react';
import { Languages } from 'lucide-react';
import { langMeta } from '@nuskha/i18n/lang-meta';
import { StatusPill } from './status';

const LEGACY_TAG = /^\[[a-z]{2,3}-[A-Z]{2}\]\s*/;

/** True when text is the old mock translator output ("[te-IN] ...") i.e. not actually translated. */
export const isUntranslated = (text: string | null | undefined) => !!text && LEGACY_TAG.test(text);
/** Remove the legacy tag (old DB rows) so the English renders clean. */
export const stripLegacyTag = (text: string) => text.replace(LEGACY_TAG, '');

/**
 * Renders text that should be in the patient's language. If it is untranslated, shows clean English plus a
 * small note: "Translation pending" for staff, "Shown in English" for patients.
 */
export function TranslatedText({
  text,
  lang,
  audience,
  notes = { staff: 'Translation pending', patient: 'Shown in English' },
  className,
}: {
  text: string;
  lang: string;
  audience: 'staff' | 'patient';
  notes?: { staff: ReactNode; patient: ReactNode };
  className?: string;
}) {
  if (!isUntranslated(text)) {
    const m = langMeta(lang);
    return (
      <span lang={m.code.split('-')[0]} dir={m.dir} className={className}>
        {text}
      </span>
    );
  }
  return <TranslationPending text={stripLegacyTag(text)} note={notes[audience]} className={className} />;
}

export function TranslationPending({ text, note, className }: { text: ReactNode; note: ReactNode; className?: string }) {
  return (
    <span className={className}>
      <span lang="en" dir="ltr">
        {text}
      </span>{' '}
      <span className="inline-flex items-center gap-1 align-middle text-caption text-muted-foreground">
        <Languages aria-hidden className="size-3.5" />
        {note}
      </span>
    </span>
  );
}

/** Staff-only badge for AI-draft languages. Patients never see it. */
export function TranslationStatus({ lang }: { lang: string }) {
  if (langMeta(lang).status === 'reviewed') return null;
  return (
    <StatusPill tone="neutral" icon={Languages}>
      Translation under review
    </StatusPill>
  );
}

/** "Translated by AI" label for doctor free text shown to patients (R14). */
export function TranslatedByAi({ label = 'Translated by AI' }: { label?: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1 text-caption text-muted-foreground">
      <Languages aria-hidden className="size-3.5" />
      {label}
    </span>
  );
}
