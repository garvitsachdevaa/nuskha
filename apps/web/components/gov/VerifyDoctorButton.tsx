'use client';
// Verify against the state council registry, after an explicit confirmation; the registry result stays visible.
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { BadgeCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/toaster';
import { ConfirmDialog } from '@/components/shared/ConfirmDialog';
import { fetchJson } from '@/lib/fetchJson';

export function VerifyDoctorButton({ doctorId, name, registration }: { doctorId: string; name: string; registration: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function verify() {
    setBusy(true);
    const r = await fetchJson<{ registryCheck: { message: string } }>(`/api/gov/doctors/${doctorId}/verify`, { method: 'PATCH' });
    setBusy(false);
    if (r.ok) {
      toast.success(`${name} verified`, { description: r.data.registryCheck.message, duration: 8000 });
      router.refresh();
    } else toast.error(`Could not verify ${name}.`);
  }

  return (
    <ConfirmDialog
      trigger={
        <Button className="self-start" loading={busy}>
          <BadgeCheck aria-hidden /> Check registry and verify
        </Button>
      }
      title={`Verify ${name}?`}
      body={
        <>
          The registration <bdi dir="ltr">{registration}</bdi> is checked against the medical council registry. Once verified, the doctor can receive cases.
        </>
      }
      confirmLabel="Verify doctor"
      onConfirm={verify}
    />
  );
}
