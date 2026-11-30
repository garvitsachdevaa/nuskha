'use client';
// Add a doctor in a side drawer (the table stays in place). Errors are shown with the form.
import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { Plus } from 'lucide-react';
import { LANGS, SPECIALTIES } from '@nuskha/contracts';
import { langMeta } from '@nuskha/i18n/lang-meta';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/input';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { toast } from '@/components/ui/toaster';
import { Callout } from '@/components/shared/status';
import { fetchJson } from '@/lib/fetchJson';
import { cn } from '@/lib/cn';

const empty = { name: '', qualification: '', registrationNumber: '', council: 'Telangana State Medical Council', phone: '' };

export function AddDoctorForm() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [f, setF] = useState(empty);
  const [specialties, setSpecialties] = useState<string[]>([]);
  const [languages, setLanguages] = useState<string[]>(['te-IN', 'en-IN']);
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const toggle = (list: string[], set: (v: string[]) => void, v: string) => set(list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setErrors([]);
    if (specialties.length === 0 || languages.length === 0) return setErrors(['Choose at least one specialty and one language.']);
    setBusy(true);
    const r = await fetchJson<{ doctor: { id: string } }>('/api/gov/doctors', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ...f, specialties, languages }),
    });
    setBusy(false);
    if (r.ok) {
      toast.success(`${f.name} added`, { description: 'Verify the registration before they receive cases.' });
      setF(empty);
      setSpecialties([]);
      setOpen(false);
      router.refresh();
      return;
    }
    const body = 'body' in r ? (r.body as { reasons?: string[] } | undefined) : undefined;
    setErrors(body?.reasons ?? ['Could not add the doctor.']);
  }

  const chip = (on: boolean) => cn('rounded-full border px-3 py-1 text-small', on ? 'border-primary bg-primary text-primary-foreground' : 'border-input bg-card hover:bg-muted');

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button>
          <Plus aria-hidden /> Add doctor
        </Button>
      </SheetTrigger>
      <SheetContent side="end" className="w-[min(100vw,36rem)]">
        <SheetHeader>
          <SheetTitle>Add doctor</SheetTitle>
          <SheetDescription>New doctors start unverified and receive no cases until verified.</SheetDescription>
        </SheetHeader>
        <form onSubmit={submit} className="flex flex-col gap-4 px-5 pb-6">
          {(
            [
              ['name', 'Full name', 'Dr. P. Kumar'],
              ['qualification', 'Qualification', 'MBBS, MD (General Medicine)'],
              ['registrationNumber', 'Registration number', 'TSMC/11111'],
              ['council', 'Medical council', 'Telangana State Medical Council'],
              ['phone', 'Phone (optional)', '10 digits'],
            ] as const
          ).map(([k, label, ph]) => (
            <Field key={k} id={`doc-${k}`} label={label}>
              <Input placeholder={ph} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} required={k !== 'phone'} inputMode={k === 'phone' ? 'tel' : undefined} />
            </Field>
          ))}
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 text-small font-medium">Specialties</legend>
            <div className="flex flex-wrap gap-2">
              {SPECIALTIES.map((s) => (
                <button type="button" key={s} className={chip(specialties.includes(s))} aria-pressed={specialties.includes(s)} onClick={() => toggle(specialties, setSpecialties, s)}>
                  {s}
                </button>
              ))}
            </div>
          </fieldset>
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 text-small font-medium">Languages the doctor speaks</legend>
            <div className="flex flex-wrap gap-2">
              {LANGS.map((l) => {
                const m = langMeta(l);
                return (
                  <button type="button" key={l} className={chip(languages.includes(l))} aria-pressed={languages.includes(l)} onClick={() => toggle(languages, setLanguages, l)}>
                    {m.englishName}
                  </button>
                );
              })}
            </div>
          </fieldset>
          {errors.length > 0 && (
            <Callout tone="critical" title="Please fix the following">
              <ul className="list-disc ps-5">
                {errors.map((e) => (
                  <li key={e}>{e}</li>
                ))}
              </ul>
            </Callout>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={busy}>
              Save doctor
            </Button>
          </div>
        </form>
      </SheetContent>
    </Sheet>
  );
}
