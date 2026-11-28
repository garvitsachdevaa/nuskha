import type { DeviceProvider } from './types';

export const mockDevice: DeviceProvider = {
  async readVitals() {
    return { bpSys: 138, bpDia: 88, pulse: 84, spo2: 98, tempC: 37.1, weightKg: 68 };
  },
};
