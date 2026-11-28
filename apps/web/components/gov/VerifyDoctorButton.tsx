'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { fetchJson } from '@/lib/fetchJson';

export function VerifyDoctorButton({ doctorId, name }: { doctorId: string; name: string }) {
  const router = useRouter();
  const [state, setState] = useState<'idle' | 'busy' | 'error'>('idle');
  const [note, setNote] = useState<string | null>(null);

  async function verify() {
    setState('busy');
    const r = await fetchJson<{ registryCheck: { message: string } }>(`/api/gov/doctors/${doctorId}/verify`, {
      method: 'PATCH',
    });
    if (r.ok) {
      setNote(r.data.registryCheck.message);
      setState('idle');
      router.refresh();
    } else {
      setState('error');
    }
  }

  return (
    <div className="flex flex-col items-start gap-1">
      <button
        type="button"
        onClick={verify}
        disabled={state === 'busy'}
        aria-label={`Verify ${name}`}
        className="rounded-md bg-neutral-900 px-3 py-1 text-sm text-white disabled:opacity-50"
      >
        {state === 'busy' ? 'Checking…' : 'Verify'}
      </button>
      {note && <span className="text-xs text-green-700">{note}</span>}
      {state === 'error' && <span className="text-xs text-red-700">Could not verify</span>}
    </div>
  );
}
