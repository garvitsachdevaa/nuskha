export type VitalsReading = Partial<{
  bpSys: number;
  bpDia: number;
  pulse: number;
  spo2: number;
  tempC: number;
  weightKg: number;
}>;
/** What the booth knows about the patient, so a demo reading can fit them. Real devices ignore it. */
export type VitalsHint = { age?: number; fever?: boolean };
export interface DeviceProvider {
  readVitals(hint?: VitalsHint): Promise<VitalsReading>;
}
