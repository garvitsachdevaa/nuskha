import type { DeviceProvider } from './types';

/** Default: no device; the operator types the readings. */
export const manualDevice: DeviceProvider = {
  async readVitals() {
    return {};
  },
};
