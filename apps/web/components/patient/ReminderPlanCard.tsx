'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';

type Slot = { time: string; medicines: string; upcoming: number; label: string };
type Labels = { on: string; off: string; stop: string; resume: string; callTime: string; save: string; saved: string; error: string };

export function ReminderPlanCard({ planId, active, doctorName, slots, labels }: {
  planId: string; active: boolean; doctorName: string; slots: Slot[]; labels: Labels;
}) {
  const router = useRouter();
  const [times, setTimes] = useState<Record<string, string>>(Object.fromEntries(slots.map((s) => [s.time, s.time])));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function patch(body: object) {
    setBusy(true);
    setMsg(null);
    const r = await fetch('/api/patient/reminders', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ planId, ...body }),
    });
    setBusy(false);
    setMsg(r.ok ? { ok: true, text: labels.saved } : { ok: false, text: labels.error });
    if (r.ok) router.refresh();
  }

  return (
    <article className="flex flex-col gap-4 rounded-2xl bg-white p-4 shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <div>
          <div className={`text-xl font-bold ${active ? 'text-teal-800' : 'text-neutral-500'}`}>
            {active ? `🔔 ${labels.on}` : `🔕 ${labels.off}`}
          </div>
          <div className="text-base text-neutral-500">{doctorName}</div>
        </div>
      </div>

      {active &&
        slots.map((s) => (
          <div key={s.time} className="flex flex-col gap-2 rounded-xl border border-neutral-200 p-3">
            <div lang="en" className="text-lg font-semibold">{s.medicines}</div>
            <label className="flex flex-wrap items-center gap-3">
              <span>{labels.callTime}</span>
              <input
                type="time"
                value={times[s.time] ?? s.time}
                onChange={(e) => setTimes({ ...times, [s.time]: e.target.value })}
                className="rounded-lg border border-neutral-300 px-3 py-2 text-xl"
              />
              <button
                type="button"
                disabled={busy || (times[s.time] ?? s.time) === s.time}
                onClick={() => patch({ from: s.time, to: times[s.time] })}
                className="rounded-lg bg-teal-700 px-4 py-2 text-white disabled:opacity-40"
              >
                {labels.save}
              </button>
            </label>
          </div>
        ))}

      <button
        type="button"
        disabled={busy}
        onClick={() => patch({ active: !active })}
        className={`rounded-xl px-5 py-3 text-lg font-semibold disabled:opacity-50 ${
          active ? 'border-2 border-red-700 text-red-700' : 'bg-teal-700 text-white'
        }`}
      >
        {active ? labels.stop : labels.resume}
      </button>
      {msg && (
        <p role="status" className={msg.ok ? 'text-green-700' : 'text-red-700'}>
          {msg.text}
        </p>
      )}
    </article>
  );
}
