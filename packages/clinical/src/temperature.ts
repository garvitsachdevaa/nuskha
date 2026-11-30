// Temperature units. The database stores °C (Vitals.tempC) and the clinical rules use °C; people read
// and type °F, the unit Indian clinic thermometers show. Convert only at the edges (screens, summaries).

/** °C → °F, one decimal (37 → 98.6). */
export const cToF = (c: number): number => Math.round((c * 9 / 5 + 32) * 10) / 10;

/** °F → °C, two decimals, so °F → °C → °F gives the same one-decimal °F back (100.4 → 38 → 100.4). */
export const fToC = (f: number): number => Math.round(((f - 32) * 5 / 9) * 100) / 100;

/** "100.4 °F" from a stored °C value. */
export const formatTempF = (c: number): string => `${cToF(c)} °F`;

/** Fever at the booth: 100.4 °F (38 °C) or more. */
export const FEVER_F = 100.4;
