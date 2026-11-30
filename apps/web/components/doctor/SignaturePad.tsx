'use client';
import { useRef, useState, type PointerEvent } from 'react';
import { Eraser, PenLine } from 'lucide-react';
import { Button } from '@/components/ui/button';

/** Draw-once signature (canvas → PNG data URL). Saved to the doctor profile; needed to sign (R9). */
export function SignaturePad({ onSave }: { onSave: (dataUrl: string) => Promise<boolean> }) {
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const drawing = useRef(false);
  const [hasInk, setHasInk] = useState(false);
  const [saving, setSaving] = useState(false);

  const pos = (e: PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * e.currentTarget.width, y: ((e.clientY - r.top) / r.height) * e.currentTarget.height };
  };
  const down = (e: PointerEvent<HTMLCanvasElement>) => {
    const ctx = e.currentTarget.getContext('2d');
    if (!ctx) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drawing.current = true;
    const p = pos(e);
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#0f1720'; // black ink: prints on any printer
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
  };
  const move = (e: PointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current) return;
    const ctx = e.currentTarget.getContext('2d');
    if (!ctx) return;
    const p = pos(e);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    setHasInk(true);
  };
  const up = () => {
    drawing.current = false;
  };
  const clear = () => {
    const c = canvas.current;
    c?.getContext('2d')?.clearRect(0, 0, c.width, c.height);
    setHasInk(false);
  };
  const save = async () => {
    if (!canvas.current || !hasInk) return;
    setSaving(true);
    await onSave(canvas.current.toDataURL('image/png'));
    setSaving(false);
  };

  return (
    <div className="flex flex-col gap-2 rounded-lg border border-priority-border bg-priority-bg p-3">
      <p className="flex items-center gap-2 text-small font-semibold text-priority">
        <PenLine aria-hidden className="size-4" /> Add your signature once. It is printed on every prescription you sign.
      </p>
      <canvas
        ref={canvas}
        width={600}
        height={180}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerLeave={up}
        className="h-36 w-full max-w-lg touch-none rounded-md border border-input bg-white"
        aria-label="Signature pad: draw with the mouse or a finger"
      />
      <div className="flex gap-2">
        <Button variant="secondary" size="sm" onClick={clear}>
          <Eraser aria-hidden /> Clear
        </Button>
        <Button size="sm" onClick={() => void save()} disabled={!hasInk} loading={saving}>
          Save signature
        </Button>
      </div>
    </div>
  );
}
