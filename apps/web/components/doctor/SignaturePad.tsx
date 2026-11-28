'use client';
import { useRef, useState, type PointerEvent } from 'react';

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
    ctx.strokeStyle = '#1e3a8a';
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
    <div className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-3">
      <p className="text-sm font-semibold text-amber-900">Add your signature (once). It is printed on every prescription you sign.</p>
      <canvas
        ref={canvas}
        width={500}
        height={150}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerLeave={up}
        className="h-32 w-full max-w-md touch-none rounded border bg-white"
        aria-label="Signature pad"
      />
      <div className="flex gap-2">
        <button type="button" onClick={clear} className="rounded border bg-white px-3 py-1 text-sm">
          Clear
        </button>
        <button type="button" onClick={() => void save()} disabled={!hasInk || saving} className="rounded bg-blue-700 px-3 py-1 text-sm font-semibold text-white disabled:opacity-50">
          {saving ? 'Saving…' : 'Save signature'}
        </button>
      </div>
    </div>
  );
}
