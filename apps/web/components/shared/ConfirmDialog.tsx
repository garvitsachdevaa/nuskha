'use client';
// Deliberate decisions (alert confirm/dismiss, revoke access, stop reminders, restart, start video, sign).
// Optional required reason: Confirm stays disabled until it is filled in.
import { useId, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/input';

export function ConfirmDialog({
  trigger,
  open,
  onOpenChange,
  title,
  body,
  confirmLabel,
  cancelLabel = 'Cancel',
  tone = 'primary',
  requireReason,
  onConfirm,
}: {
  trigger?: ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  title: ReactNode;
  body?: ReactNode;
  confirmLabel: ReactNode;
  cancelLabel?: ReactNode;
  tone?: 'primary' | 'danger';
  requireReason?: { label: ReactNode; placeholder?: string };
  onConfirm: (reason?: string) => void | Promise<void>;
}) {
  const [internalOpen, setInternalOpen] = useState(false);
  const isOpen = open ?? internalOpen;
  const setOpen = (o: boolean) => {
    if (!o) setReason('');
    (onOpenChange ?? setInternalOpen)(o);
  };
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const id = useId();
  const blocked = !!requireReason && !reason.trim();

  async function confirm() {
    setBusy(true);
    try {
      await onConfirm(requireReason ? reason.trim() : undefined);
      setOpen(false);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={isOpen} onOpenChange={setOpen}>
      {trigger && <DialogTrigger asChild>{trigger}</DialogTrigger>}
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {body && <DialogDescription asChild><div>{body}</div></DialogDescription>}
        </DialogHeader>
        {requireReason && (
          <div className="flex flex-col gap-1.5">
            <label htmlFor={id} className="text-small font-medium">
              {requireReason.label}
            </label>
            <Textarea id={id} value={reason} onChange={(e) => setReason(e.target.value)} placeholder={requireReason.placeholder} rows={3} autoFocus />
          </div>
        )}
        <DialogFooter>
          <Button variant="secondary" onClick={() => setOpen(false)} disabled={busy}>
            {cancelLabel}
          </Button>
          <Button variant={tone === 'danger' ? 'danger' : 'primary'} onClick={() => void confirm()} disabled={blocked} loading={busy}>
            {confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
