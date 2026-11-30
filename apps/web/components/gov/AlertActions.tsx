'use client';
// Signal decisions. Confirm / Dismiss are public-health decisions: a ConfirmDialog with a REQUIRED reason,
// saved with the alert (the API enforces it too). Starting a review needs no reason.
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Check, Eye, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/toaster';
import { ConfirmDialog } from '@/components/shared/ConfirmDialog';
import { fetchJson } from '@/lib/fetchJson';

export function AlertActions({ alertId, next, title }: { alertId: string; next: string[]; title: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  if (next.length === 0) return null;

  async function change(status: string, notes?: string) {
    setBusy(true);
    const r = await fetchJson(`/api/gov/alerts/${alertId}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ status, ...(notes ? { notes } : {}) }),
    });
    setBusy(false);
    if (r.ok) {
      toast.success(status === 'UNDER_REVIEW' ? 'Review started' : status === 'CONFIRMED' ? 'Signal confirmed' : 'Signal dismissed');
      router.refresh();
    } else toast.error('Could not update the signal. Refresh and try again.');
  }

  const r13 = <span className="text-small">No patient-level data is available or shared (R13). Your reason is saved with the decision and audited.</span>;

  return (
    <div className="ms-auto flex flex-wrap gap-2">
      {next.includes('UNDER_REVIEW') && (
        <Button variant="secondary" onClick={() => void change('UNDER_REVIEW')} loading={busy}>
          <Eye aria-hidden /> Start review
        </Button>
      )}
      {next.includes('DISMISSED') && (
        <ConfirmDialog
          trigger={
            <Button variant="secondary" disabled={busy}>
              <X aria-hidden /> Dismiss
            </Button>
          }
          title={`Dismiss the signal for ${title}?`}
          body={r13}
          confirmLabel="Dismiss signal"
          requireReason={{ label: 'Reason for dismissing', placeholder: 'e.g. field visit found a known cause; lab tests negative' }}
          onConfirm={(reason) => change('DISMISSED', reason)}
        />
      )}
      {next.includes('CONFIRMED') && (
        <ConfirmDialog
          trigger={
            <Button variant="danger" disabled={busy}>
              <Check aria-hidden /> Confirm signal
            </Button>
          }
          title={`Confirm the signal for ${title}?`}
          body={r13}
          confirmLabel="Confirm signal"
          tone="danger"
          requireReason={{ label: 'Evidence for confirming', placeholder: 'e.g. lab confirmation, field team report' }}
          onConfirm={(reason) => change('CONFIRMED', reason)}
        />
      )}
    </div>
  );
}
