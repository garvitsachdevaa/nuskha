'use client';
// One action on the access screen. Removing access asks first (R11: records are kept either way).
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/toaster';
import { ConfirmDialog } from '@/components/shared/ConfirmDialog';

export function AccessButton({
  url,
  body,
  label,
  tone,
  errorLabel,
  confirm,
  doneLabel,
}: {
  url: string;
  body?: object;
  label: string;
  tone: 'danger' | 'primary' | 'plain';
  errorLabel: string;
  confirm?: { title: string; body: string; cancel: string };
  doneLabel?: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function go() {
    setBusy(true);
    const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    setBusy(false);
    if (r.ok) {
      if (doneLabel) toast.success(doneLabel);
      router.refresh();
    } else toast.error(errorLabel);
  }

  const variant = tone === 'danger' ? 'danger-outline' : tone === 'primary' ? 'primary' : 'secondary';
  if (confirm) {
    return (
      <ConfirmDialog
        trigger={
          <Button variant={variant} size="lg" loading={busy}>
            {label}
          </Button>
        }
        title={confirm.title}
        body={confirm.body}
        confirmLabel={label}
        cancelLabel={confirm.cancel}
        tone={tone === 'danger' ? 'danger' : 'primary'}
        onConfirm={go}
      />
    );
  }
  return (
    <Button variant={variant} size="lg" onClick={() => void go()} loading={busy}>
      {label}
    </Button>
  );
}
