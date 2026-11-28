import { describe, expect, it } from 'vitest';
import { printAccess, type PrintSubject } from './print-access';

const signed: PrintSubject = { status: 'SIGNED', signedAt: new Date(), doctorId: 'd1', assignedDoctorId: 'd1', boothId: 'b1' };
const doctor = (doctorId: string) => ({ kind: 'staff' as const, userId: 'u', role: 'DOCTOR' as const, doctorId });
const operator = (boothId: string) => ({ kind: 'staff' as const, userId: 'u', role: 'OPERATOR' as const, boothId });

describe('R4: the printable prescription exists only after signing', () => {
  it('a draft (or missing signedAt) is "not found", even for its own doctor', () => {
    expect(printAccess({ ...signed, status: 'DRAFT', signedAt: null }, doctor('d1'))).toBe(404);
    expect(printAccess({ ...signed, signedAt: null }, doctor('d1'))).toBe(404);
    expect(printAccess(null, doctor('d1'))).toBe(404);
  });
  it('signed: the prescribing/assigned doctor and that booth’s operator only', () => {
    expect(printAccess(signed, doctor('d1'))).toBe(200);
    expect(printAccess({ ...signed, doctorId: 'dX', assignedDoctorId: 'd1' }, doctor('d1'))).toBe(200);
    expect(printAccess(signed, operator('b1'))).toBe(200);
    expect(printAccess(signed, doctor('d2'))).toBe(403);
    expect(printAccess(signed, operator('b2'))).toBe(403);
    expect(printAccess(signed, { kind: 'patient', patientId: 'p1' })).toBe(403);
    expect(printAccess(signed, null)).toBe(401);
  });
});
