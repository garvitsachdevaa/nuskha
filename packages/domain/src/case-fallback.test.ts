import { describe, expect, it } from 'vitest';
import { CasePackageSchema } from '@nuskha/contracts';
import { emptyContext } from './booth-context';
import { fallbackPackage } from './case-packaging';

describe('fallbackPackage (case summary without the AI)', () => {
  const session = {
    patient: { age: 45, sex: 'MALE', history: [{ id: 'h1', type: 'CONDITION', value: 'Type 2 diabetes' }, { id: 'h2', type: 'MEDICATION', value: 'Metformin 500 mg' }] },
    utterances: [{ id: 'u1', speaker: 'PATIENT', textEn: 'Chest burning for three days, worse after food' }],
    vitals: [{ id: 'v1', bpSys: 150, bpDia: 94, pulse: 88, spo2: 97, tempC: 38.2, weightKg: 70 }],
    reports: [{ id: 'r1', docType: 'LAB', aiSummary: { findings: ['HbA1c 8.1%'] } }],
  };
  const cites = [
    { kind: 'patient_statement' as const, ref: 'u1', label: 'Patient said' },
    { kind: 'history' as const, ref: 'h1', label: 'CONDITION: Type 2 diabetes' },
    { kind: 'history' as const, ref: 'h2', label: 'MEDICATION: Metformin 500 mg' },
    { kind: 'vitals' as const, ref: 'v1', label: 'BP 150/94' },
    { kind: 'report' as const, ref: 'r1', label: 'LAB report' },
  ];

  it('builds a valid, fully cited summary from the confirmed points', () => {
    const ctx = { ...emptyContext(), intake: { storyEn: 'x', storyUtteranceId: 'u1', history: [], medicines: [], allergies: [], points: ['Chest burning for 3 days', 'Worse after food'], source: 'agent' as const, confirmed: true, corrections: 0, repeats: 0 } };
    const pkg = fallbackPackage(session, ctx, cites);
    expect(CasePackageSchema.safeParse(pkg).success).toBe(true);
    expect(pkg.sections.symptoms.map((s) => s.text)).toEqual(['Chest burning for 3 days', 'Worse after food']);
    expect(pkg.sections.history[0]?.text).toBe('Type 2 diabetes');
    expect(pkg.sections.medicines[0]?.text).toBe('Metformin 500 mg');
    expect(pkg.sections.vitals[0]?.text).toContain('100.8 °F');
    expect(pkg.highlights.map((h) => h.text)).toEqual(expect.arrayContaining(['Temperature 100.8 °F', 'BP 150/94']));
    expect(pkg.oneLine).toBe('45-year-old man: Chest burning for 3 days.');
  });

  it('uses what the patient said when there are no points, and never cites unknown refs', () => {
    const pkg = fallbackPackage(session, emptyContext(), cites);
    expect(CasePackageSchema.safeParse(pkg).success).toBe(true);
    const refs = [...pkg.highlights, ...Object.values(pkg.sections).flat()].flatMap((f) => f.citations.map((c) => c.ref));
    expect(refs.every((r) => cites.some((c) => c.ref === r))).toBe(true);
    expect(pkg.sections.symptoms[0]?.text).toContain('Chest burning');
  });
});
