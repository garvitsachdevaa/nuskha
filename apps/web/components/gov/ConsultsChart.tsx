'use client';
// Single-series line chart: consults per day. Dataviz rules: one hue (validated #0d9488 on white),
// no legend (the title names the series), 2px line, 8px markers with a 2px surface ring,
// hairline solid gridlines, value at the line end, crosshair + tooltip (mouse and keyboard), table view.
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';

type Point = { date: string; count: number };

const SERIES = '#127a80'; // brand teal (design tokens)
const GRID = '#eaedf0';
const INK = '#3b4754';
const MUTED = '#64707d';
const H = 280;
// The top margin is a reserved strip for the tooltip, so it never covers the line.
const M = { top: 60, right: 44, bottom: 30, left: 36 };

const dayLabel = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-IN', { timeZone: 'UTC', day: 'numeric', month: 'short' });

/** Clean integer max for the y-axis (at least 4 so an empty chart still has an axis). */
function niceMax(v: number): number {
  if (v <= 4) return 4;
  const step = Math.pow(10, Math.floor(Math.log10(v)));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * step >= v) return m * step;
  return 10 * step;
}

export function ConsultsChart({ data, title }: { data: Point[]; title: string }) {
  const wrap = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);
  const [active, setActive] = useState<number | null>(null);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => e && setWidth(Math.max(280, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const n = data.length;
  const max = niceMax(Math.max(0, ...data.map((d) => d.count)));
  const innerW = width - M.left - M.right;
  const innerH = H - M.top - M.bottom;
  const x = (i: number) => M.left + (n <= 1 ? innerW / 2 : (i / (n - 1)) * innerW);
  const y = (v: number) => M.top + innerH - (v / max) * innerH;
  const ticks = [0, max / 2, max];
  const labelEvery = width < 480 ? 4 : 2;
  const path = data.map((d, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(d.count).toFixed(1)}`).join(' ');
  const last = data[n - 1];

  function onMove(e: PointerEvent<SVGSVGElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * width;
    const i = Math.round(((px - M.left) / innerW) * (n - 1));
    setActive(Math.min(n - 1, Math.max(0, i)));
  }
  function onKey(e: KeyboardEvent<SVGSVGElement>) {
    if (e.key === 'ArrowRight') setActive((a) => Math.min(n - 1, (a ?? -1) + 1));
    else if (e.key === 'ArrowLeft') setActive((a) => Math.max(0, (a ?? n) - 1));
    else if (e.key === 'Escape') setActive(null);
    else return;
    e.preventDefault();
  }

  const a = active !== null ? data[active] : undefined;
  const tipLeft = active !== null ? Math.min(Math.max(x(active), 70), width - 70) : 0;

  return (
    <figure className="flex flex-col gap-2">
      <figcaption className="text-base font-semibold text-foreground">{title}</figcaption>
      <div ref={wrap} className="relative w-full">
        <svg
          width={width}
          height={H}
          role="img"
          aria-label={`${title}. Use left and right arrow keys to read each day.`}
          tabIndex={0}
          onPointerMove={onMove}
          onPointerLeave={() => setActive(null)}
          onKeyDown={onKey}
          onBlur={() => setActive(null)}
          className="block touch-none outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {ticks.map((t) => (
            <g key={t}>
              <line x1={M.left} x2={width - M.right} y1={y(t)} y2={y(t)} stroke={GRID} strokeWidth={1} />
              <text x={M.left - 8} y={y(t)} dy="0.32em" textAnchor="end" fontSize={11} fill={MUTED}>
                {t}
              </text>
            </g>
          ))}
          {data.map((d, i) =>
            i % labelEvery === (n - 1) % labelEvery ? (
              <text key={d.date} x={x(i)} y={H - 8} textAnchor="middle" fontSize={11} fill={MUTED}>
                {dayLabel(d.date)}
              </text>
            ) : null,
          )}
          {active !== null && (
            <line x1={x(active)} x2={x(active)} y1={M.top - 8} y2={M.top + innerH} stroke={MUTED} strokeWidth={1} />
          )}
          <path d={path} fill="none" stroke={SERIES} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          {data.map((d, i) => (
            <circle
              key={d.date}
              cx={x(i)}
              cy={y(d.count)}
              r={active === i ? 5 : 4}
              fill={SERIES}
              stroke="#ffffff"
              strokeWidth={2}
            />
          ))}
          {last && (
            <text x={x(n - 1) + 10} y={y(last.count)} dy="0.32em" fontSize={12} fontWeight={600} fill={INK}>
              {last.count}
            </text>
          )}
        </svg>
        {a && (
          <div
            role="status"
            className="pointer-events-none absolute top-0 -translate-x-1/2 whitespace-nowrap rounded-lg border border-border bg-card px-3 py-1.5 text-sm shadow-md"
            style={{ left: tipLeft }}
          >
            <div className="flex items-center gap-2">
              <span aria-hidden className="inline-block h-0.5 w-3" style={{ background: SERIES }} />
              <span className="text-base font-bold text-foreground">{a.count}</span>
              <span className="text-muted-foreground">consults</span>
            </div>
            <div className="text-xs text-muted-foreground">{dayLabel(a.date)}</div>
          </div>
        )}
      </div>
      <details className="text-sm">
        <summary className="cursor-pointer text-secondary-foreground">Show as table</summary>
        <div className="mt-2 overflow-x-auto">
          <table className="w-full max-w-sm text-start">
            <thead className="text-xs uppercase text-muted-foreground">
              <tr>
                <th className="py-1 pe-4">Date</th>
                <th className="py-1 text-end">Consults</th>
              </tr>
            </thead>
            <tbody>
              {data.map((d) => (
                <tr key={d.date} className="border-t border-border">
                  <td className="py-1 pe-4">{dayLabel(d.date)}</td>
                  <td className="py-1 text-end">{d.count}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}
