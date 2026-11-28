'use client';
import { useRouter } from 'next/navigation';

const OPTIONS = [
  { lang: 'te-IN', label: 'తెలుగు' },
  { lang: 'hi-IN', label: 'हिन्दी' },
  { lang: 'en-IN', label: 'English' },
];

/** Remembers the patient's UI language for a year (read server-side by lib/patient.ts). */
function saveLanguage(lang: string) {
  document.cookie = `nuskha_lang=${lang}; path=/; max-age=31536000; samesite=lax`;
}

export function LanguageSwitch({ current, label }: { current: string; label: string }) {
  const router = useRouter();
  function choose(lang: string) {
    saveLanguage(lang);
    router.refresh();
  }
  return (
    <div role="group" aria-label={label} className="flex gap-1">
      {OPTIONS.map((o) => (
        <button
          key={o.lang}
          type="button"
          lang={o.lang}
          onClick={() => choose(o.lang)}
          aria-pressed={current === o.lang}
          className={`rounded-full px-3 py-1 text-sm ${
            current === o.lang ? 'bg-white text-teal-900' : 'text-white/90 hover:bg-white/10'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
