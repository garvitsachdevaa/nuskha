'use client';
// Book a visit: kind of doctor → where → day → time, then a review step before booking (no one-tap booking).
import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Building2, CalendarCheck, Video } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/toaster';
import { ConfirmDialog } from '@/components/shared/ConfirmDialog';
import { cn } from '@/lib/cn';

type Labels = {
  specialty: string;
  notSure: string;
  where: string;
  booth: string;
  video: string;
  when: string;
  confirm: string;
  error: string;
  reviewTitle: string;
  cancel: string;
  booked: string;
};
type Slot = { iso: string; day: string; time: string };

export function BookForm({ specialties, slots, labels }: { specialties: string[]; slots: Slot[]; labels: Labels }) {
  const router = useRouter();
  const days = useMemo(() => [...new Set(slots.map((s) => s.day))], [slots]);
  const [specialty, setSpecialty] = useState<string | null>(null);
  const [mode, setMode] = useState<'BOOTH' | 'HOME_VIDEO' | null>(null);
  const [day, setDay] = useState(days[0] ?? '');
  const [slot, setSlot] = useState<string | null>(null);

  async function book() {
    const r = await fetch('/api/patient/appointments', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ specialty, mode, slotStart: slot }),
    });
    if (r.ok) {
      toast.success(labels.booked);
      setSlot(null);
      router.refresh();
    } else toast.error(labels.error);
  }

  const chip = (on: boolean) => cn('min-h-12 rounded-lg border-2 px-4 py-2 text-start text-body', on ? 'border-primary bg-primary-subtle font-semibold' : 'border-border bg-card hover:border-ink-400');
  const chosen = slots.find((s) => s.iso === slot);

  return (
    <div className="flex flex-col gap-6">
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-h3 font-semibold">1. {labels.specialty}</legend>
        <div className="grid grid-cols-2 gap-2">
          {['Not sure', ...specialties].map((s) => (
            <button key={s} type="button" aria-pressed={specialty === s} onClick={() => setSpecialty(s)} className={chip(specialty === s)}>
              {s === 'Not sure' ? labels.notSure : <span lang="en">{s}</span>}
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset className="flex flex-col gap-2" disabled={!specialty}>
        <legend className="mb-2 text-h3 font-semibold">2. {labels.where}</legend>
        <div className="grid grid-cols-2 gap-2">
          <button type="button" aria-pressed={mode === 'BOOTH'} onClick={() => setMode('BOOTH')} className={cn(chip(mode === 'BOOTH'), 'flex items-center gap-2', !specialty && 'opacity-50')}>
            <Building2 aria-hidden className="size-5 shrink-0" /> {labels.booth}
          </button>
          <button type="button" aria-pressed={mode === 'HOME_VIDEO'} onClick={() => setMode('HOME_VIDEO')} className={cn(chip(mode === 'HOME_VIDEO'), 'flex items-center gap-2', !specialty && 'opacity-50')}>
            <Video aria-hidden className="size-5 shrink-0" /> {labels.video}
          </button>
        </div>
      </fieldset>

      <fieldset className="flex flex-col gap-3" disabled={!mode}>
        <legend className="mb-2 text-h3 font-semibold">3. {labels.when}</legend>
        <div className={cn('flex gap-2 overflow-x-auto pb-1', !mode && 'opacity-50')}>
          {days.map((d) => (
            <button key={d} type="button" aria-pressed={day === d} onClick={() => setDay(d)} className={cn(chip(day === d), 'shrink-0')}>
              {d}
            </button>
          ))}
        </div>
        <div className={cn('grid grid-cols-3 gap-2', !mode && 'opacity-50')}>
          {slots
            .filter((s) => s.day === day)
            .map((s) => (
              <button key={s.iso} type="button" aria-pressed={slot === s.iso} onClick={() => setSlot(s.iso)} className={cn(chip(slot === s.iso), 'text-center tabular-nums')}>
                <bdi dir="ltr">{s.time}</bdi>
              </button>
            ))}
        </div>
      </fieldset>

      <ConfirmDialog
        trigger={
          <Button size="lg" disabled={!specialty || !mode || !slot}>
            <CalendarCheck aria-hidden /> {labels.confirm}
          </Button>
        }
        title={labels.reviewTitle}
        body={
          <ul className="flex flex-col gap-1 text-body">
            <li>{specialty === 'Not sure' ? labels.notSure : specialty}</li>
            <li>{mode === 'BOOTH' ? labels.booth : labels.video}</li>
            <li>
              {chosen?.day}, <bdi dir="ltr">{chosen?.time}</bdi>
            </li>
          </ul>
        }
        confirmLabel={labels.confirm}
        cancelLabel={labels.cancel}
        onConfirm={book}
      />
    </div>
  );
}
