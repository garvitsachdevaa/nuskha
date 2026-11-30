import { describe, expect, it } from 'vitest';
import { evaluateRedFlags } from '@nuskha/clinical';
import { demoDevice } from '@nuskha/providers';

describe('demo device ("Read from device" in demo mode)', () => {
  it('never produces a reading that triggers a red flag, for any patient', async () => {
    for (let i = 0; i < 300; i++) {
      const hint = { age: [3, 9, 25, 45, 62, 80][i % 6], fever: i % 2 === 0 };
      const r = await demoDevice.readVitals(hint);
      expect(evaluateRedFlags('', r)).toEqual([]);
    }
  });
  it('fits the patient: fever raises the temperature; children get child weight and no BP', async () => {
    const fever = await demoDevice.readVitals({ age: 40, fever: true });
    expect(fever.tempC).toBeGreaterThanOrEqual(38);
    const calm = await demoDevice.readVitals({ age: 40, fever: false });
    expect(calm.tempC).toBeLessThan(37.5);
    const child = await demoDevice.readVitals({ age: 3 });
    expect(child.bpSys).toBeUndefined();
    expect(child.weightKg).toBeLessThan(20);
  });
});
