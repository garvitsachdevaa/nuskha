'use client';
// Full-screen QR for the medicine counter: big code + prescription number, readable from across a counter.
import { QrCode } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@/components/ui/dialog';

export function PharmacistQr({ qr, rxNo, labels }: { qr: string; rxNo: string; labels: { open: string; hint: string; close: string } }) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="secondary" size="lg" className="w-full">
          <QrCode aria-hidden /> {labels.open}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-sm items-center text-center">
        <DialogTitle>{labels.open}</DialogTitle>
        <DialogDescription>{labels.hint}</DialogDescription>
        {/* eslint-disable-next-line @next/next/no-img-element -- generated data URL */}
        <img src={qr} alt="Prescription QR code" className="mx-auto aspect-square w-full max-w-72 rounded-md border border-border bg-white p-2" />
        <p dir="ltr" className="font-mono text-h3 font-semibold tracking-wide">
          {rxNo}
        </p>
      </DialogContent>
    </Dialog>
  );
}
