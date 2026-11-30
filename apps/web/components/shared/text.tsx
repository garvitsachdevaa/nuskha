// Bidi + bilingual text helpers (spec §4.4). Every line carries its own lang/dir so Telugu, Urdu (RTL)
// and English can sit together; numbers, IDs and medicine names stay left-to-right inside <bdi>.
import type { ReactNode } from 'react';
import { htmlLang, langMeta } from '@nuskha/i18n/lang-meta';
import { cn } from '@/lib/cn';

/** Left-to-right island for numbers, IDs, phone numbers and medicine names inside any-direction text. */
export function Bdi({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <bdi dir="ltr" className={className}>
      {children}
    </bdi>
  );
}

/** lang + dir attributes for a language code (`te-IN` → { lang: 'te', dir: 'ltr' }). */
export const langAttrs = (code: string) => ({ lang: htmlLang(code), dir: langMeta(code).dir });

/** Text in a given language, with lang/dir set. */
export function LangText({ lang, children, className, as: As = 'span' }: { lang: string; children: ReactNode; className?: string; as?: 'span' | 'p' | 'div' | 'h1' | 'h2' | 'h3' }) {
  return (
    <As {...langAttrs(lang)} className={className}>
      {children}
    </As>
  );
}

/** Patient-language line first, English second (muted). Stacked, never side by side. One line when lang is English. */
export function BilingualText({
  primary,
  english,
  size = 'md',
  className,
}: {
  primary: { text: ReactNode; lang: string };
  english?: ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'kiosk';
  className?: string;
}) {
  const sizes = {
    sm: ['text-body', 'text-small'],
    md: ['text-title', 'text-small'],
    lg: ['text-h2 font-semibold', 'text-body'],
    kiosk: ['text-prompt font-semibold', 'text-body'],
  }[size];
  const isEnglish = primary.lang.startsWith('en');
  return (
    <div className={cn('flex flex-col gap-0.5', className)}>
      <p {...langAttrs(primary.lang)} className={sizes[0]}>
        {primary.text}
      </p>
      {english && !isEnglish && (
        <p lang="en" dir="ltr" className={cn(sizes[1], 'text-muted-foreground')}>
          {english}
        </p>
      )}
    </div>
  );
}
