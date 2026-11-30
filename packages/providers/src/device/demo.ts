import type { DeviceProvider, VitalsHint, VitalsReading } from './types';

const between = (a: number, b: number, step = 1) => Math.round((a + Math.random() * (b - a)) / step) * step;
const round1 = (n: number) => Math.round(n * 10) / 10;

/**
 * Demo mode: "Read from device" gives a believable reading, so a demo needn't type numbers.
 * Fits the patient (fever in the story → raised temperature; children → child weight, no BP cuff) and
 * always stays inside the red-flag limits (config: clinical/data/redflags.json), so a demo reading never
 * sends the booth into the emergency path by itself. Stored as source DEVICE like any device reading.
 */
export const demoDevice: DeviceProvider = {
  async readVitals(hint?: VitalsHint): Promise<VitalsReading> {
    const age = hint?.age;
    const child = age !== undefined && age < 12;
    const tempC = hint?.fever ? round1(between(38, 38.7, 0.1)) : round1(between(36.6, 37.2, 0.1)); // 100.4–101.7 °F / 97.9–99 °F
    const reading: VitalsReading = {
      pulse: child ? between(90, 115) : hint?.fever ? between(88, 100) : between(70, 88),
      spo2: between(96, 99),
      tempC,
      weightKg: child ? round1(Math.max(8, 2 * (age ?? 6) + 8 + between(-1.5, 1.5, 0.1))) : round1(between(52, 78, 0.1)),
    };
    if (!child) {
      const older = (age ?? 40) >= 50;
      reading.bpSys = older ? between(128, 142) : between(112, 128);
      reading.bpDia = older ? between(82, 92) : between(72, 84);
    }
    return reading;
  },
};
