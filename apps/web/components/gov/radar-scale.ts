// Radar count scale, kept apart from RadarMap so importing it never loads Leaflet (browser-only) on the server.
/** Slate sequential steps (light → dark) for counts; text stays in ink tokens. */
export const COUNT_STEPS = ['#cbd5e1', '#94a3b8', '#64748b', '#475569', '#334155'];
export const countColor = (n: number, max: number) =>
  COUNT_STEPS[Math.min(COUNT_STEPS.length - 1, Math.floor((n / Math.max(1, max)) * (COUNT_STEPS.length - 0.001)))]!;

export type MapCell = { areaCode: string; district: string; lat: number | null; lng: number | null; cluster: string; count: number };
