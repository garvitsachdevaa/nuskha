'use client';
// One reminder plan: on/off state, change each call time, stop (asks first) / start again.
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { BellOff, BellRing } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { toast } from '@/components/ui/toaster';
import { ConfirmDialog } from '@/components/shared/ConfirmDialog';
import { cn } from '@/lib/cn';

type Slot = { time: string; medicines: string; upcoming: number; label: string };
type Labels = { on: string; off: string; stop: string; resume: string; callTime: string; save: string; saved: string; error: string; stopTitle: string; stopBody: string; cancel: string };

export function ReminderPlanCard({ planId, active, doctorName, slots, labels }: { planId: string; active: boolean; doctorName: string; slots: Slot[]; labels: Labels }) {
  const router = useRouter();
  const [times, setTimes] = useState<Record<string, string>>(Object.fromEntries(slots.map((s) => [s.time, s.time])));
  const [busy, setBusy] = useState(false);

  async function patch(body: object) {
    setBusy(true);
    const r = await fetch('/api/patient/reminders', { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ planId, ...body }) });
    setBusy(false);
    if (r.ok) {
      toast.success(labels.saved);
      router.refresh();
    } else toast.error(labels.error);
  }

  return (
    <Card>
      <CardContent className="flex flex-col gap-4 pt-5">
        <div className="flex items-center gap-3">
          {active ? <BellRing aria-hidden className="size-6 text-link" /> : <BellOff aria-hidden className="size-6 text-muted-foreground" />}
          <div>
            <div className={cn('text-h3 font-semibold', active ? 'text-link' : 'text-secondary-foreground')}>{active ? labels.on : labels.off}</div>
            <div className="text-small text-secondary-foreground">{doctorName}</div>
          </div>
        </div>

        {active &&
          slots.map((s) => (
            <div key={s.time} className="flex flex-col gap-2 rounded-lg border border-border p-3">
              <div lang="en" className="text-title font-semibold">
                <bdi dir="ltr">{s.medicines}</bdi>
              </div>
              <label className="flex flex-wrap items-center gap-3">
                <span>{labels.callTime}</span>
                <input
                  type="time"
                  dir="ltr"
                  value={times[s.time] ?? s.time}
                  onChange={(e) => setTimes({ ...times, [s.time]: e.target.value })}
                  className="h-12 rounded-md border border-input bg-card px-3 text-h3 tabular-nums"
                />
                <Button disabled={busy || (times[s.time] ?? s.time) === s.time} onClick={() => void patch({ from: s.time, to: times[s.time] })}>
                  {labels.save}
                </Button>
              </label>
            </div>
          ))}

        {active ? (
          <ConfirmDialog
            trigger={
              <Button variant="danger-outline" size="lg" disabled={busy}>
                <BellOff aria-hidden /> {labels.stop}
              </Button>
            }
            title={labels.stopTitle}
            body={labels.stopBody}
            confirmLabel={labels.stop}
            cancelLabel={labels.cancel}
            tone="danger"
            onConfirm={() => patch({ active: false })}
          />
        ) : (
          <Button size="lg" onClick={() => void patch({ active: true })} loading={busy}>
            <BellRing aria-hidden /> {labels.resume}
          </Button>
        )}
      </CardContent>
    </Card>
  );
}
