'use client';
import { useBoothText } from './i18n-context';

export function EmergencyScreen({ teleManas = false }: { teleManas?: boolean }) {
  const title = useBoothText('booth.emergency.title');
  const body = useBoothText('booth.emergency.body');
  const call108 = useBoothText('booth.emergency.call108');
  const tmTitle = useBoothText('booth.teleManas.title');
  const tmNumber = useBoothText('booth.teleManas.number');
  const tmBody = useBoothText('booth.teleManas.body');

  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-10 bg-red-600 p-10 text-center text-white">
      <div className="space-y-4 max-w-3xl">
        <h1 className="text-6xl font-extrabold drop-shadow">{title}</h1>
        <p className="text-3xl leading-snug">{body}</p>
      </div>
      <a
        href="tel:108"
        className="rounded-3xl bg-white px-16 py-8 text-6xl font-extrabold text-red-700 shadow-2xl"
      >
        📞 {call108}
      </a>
      {teleManas ? (
        <div className="mt-8 rounded-2xl bg-white/10 p-6 ring-4 ring-white/40 max-w-2xl">
          <p className="text-xl uppercase tracking-widest opacity-80">{tmTitle}</p>
          <p className="my-2 text-5xl font-extrabold">{tmNumber}</p>
          <p className="text-xl">{tmBody}</p>
        </div>
      ) : null}
    </main>
  );
}
