'use client';
// Patient language: chip → sheet with all 23 languages (suggestions first, searchable). No per-language pills.
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { LanguageChip, LanguageSheet } from '@/components/shared/language/LanguagePicker';
import { regionSuggestions } from '@/components/shared/language/order';

/** Remembers the patient's UI language for a year (read server-side by lib/patient.ts). */
function saveLanguage(lang: string) {
  document.cookie = `nuskha_lang=${lang}; path=/; max-age=31536000; samesite=lax`;
}

export function PatientLanguage({ current, title, englishOnly }: { current: string; title: string; englishOnly: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  return (
    <>
      <LanguageChip lang={current} onClick={() => setOpen(true)} className="min-h-10 px-3" />
      <LanguageSheet
        open={open}
        onOpenChange={setOpen}
        value={current}
        suggested={[current, ...regionSuggestions('TS')]}
        variant="patient"
        labels={{ title, englishOnly }}
        onSelect={(code) => {
          saveLanguage(code);
          router.refresh();
        }}
      />
    </>
  );
}
