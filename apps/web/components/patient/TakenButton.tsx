'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Check } from 'lucide-react';
import { Button } from '@/components/ui/button';

export function TakenButton({ reminderId, label, errorLabel, size = 'lg' }: { reminderId: string; label: string; errorLabel: string; size?: 'md' | 'lg' }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  async function mark() {
    setBusy(true);
    setError(false);
    const r = await fetch(`/api/patient/reminders/${reminderId}/taken`, { method: 'POST' });
    setBusy(false);
    if (r.ok) router.refresh();
    else setError(true);
  }
  return (
    <div className="flex flex-col items-stretch gap-1">
      <Button size={size} onClick={() => void mark()} loading={busy}>
        {!busy && <Check aria-hidden strokeWidth={3} />} {label}
      </Button>
      {error && (
        <span role="alert" className="text-small text-emergency">
          {errorLabel}
        </span>
      )}
    </div>
  );
}
