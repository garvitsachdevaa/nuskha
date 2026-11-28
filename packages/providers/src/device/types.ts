export type VitalsReading = Partial<{
  bpSys: number;
  bpDia: number;
  pulse: number;
  spo2: number;
  tempC: number;
  weightKg: number;
}>;
export interface DeviceProvider {
  readVitals(): Promise<VitalsReading>;
}
