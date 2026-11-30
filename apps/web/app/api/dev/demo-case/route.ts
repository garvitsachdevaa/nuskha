import { NextResponse } from 'next/server';
import { prisma, type Prisma } from '@nuskha/db';
import { assignCase } from '@nuskha/domain';
import type { CasePackage, DoctorOnlyConsiderations } from '@nuskha/contracts';

export const dynamic = 'force-dynamic';

// POST /api/dev/demo-case { urgency?: 'ROUTINE'|'PRIORITY'|'EMERGENCY', specialty?: string }
// DEMO ONLY: creates a realistic booth session + case for the seeded patient (Shubham), with
// utterances, vitals, a report, a report-proposed history item, a cited case package and
// doctor-only considerations, then routes it with assignCase(). Lets the doctor app be exercised
// before Dev's booth flow exists. Text below is demo content, not clinical guidance.

const LAB_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="380" font-family="sans-serif">
<rect width="100%" height="100%" fill="#fff" stroke="#999"/>
<text x="24" y="40" font-size="22" font-weight="bold">Nalgonda Diagnostics: Lipid Profile</text>
<text x="24" y="70" font-size="14" fill="#555">Patient: Shubham Reddy · 45 M · 2026-11-02 · DEMO REPORT</text>
<text x="24" y="120" font-size="16">Total cholesterol   238 mg/dL   (ref &lt; 200)  HIGH</text>
<text x="24" y="150" font-size="16">LDL                 162 mg/dL   (ref &lt; 100)  HIGH</text>
<text x="24" y="180" font-size="16">HDL                  38 mg/dL   (ref &gt; 40)   LOW</text>
<text x="24" y="210" font-size="16">Triglycerides       190 mg/dL   (ref &lt; 150)  HIGH</text>
</svg>`;

export async function POST(req: Request) {
  if (process.env.DEMO_MODE === 'false') return new NextResponse('Not found', { status: 404 });

  const body = (await req.json().catch(() => ({}))) as { urgency?: string; specialty?: string };
  const urgency = (['ROUTINE', 'PRIORITY', 'EMERGENCY'] as const).find((u) => u === body.urgency) ?? 'ROUTINE';
  const specialty = typeof body.specialty === 'string' && body.specialty.trim() ? body.specialty.trim() : 'Cardiology';

  const patient = await prisma.patient.findFirst({ where: { phone: '9000000001' } });
  const booth = await prisma.booth.findFirst({ orderBy: { name: 'asc' } });
  if (!patient || !booth) {
    return NextResponse.json({ error: 'SEED_MISSING', message: 'Run `pnpm db:seed` first.' }, { status: 409 });
  }

  const now = Date.now();
  const at = (minAgo: number) => new Date(now - minAgo * 60_000);

  const session = await prisma.boothSession.create({
    data: {
      boothId: booth.id,
      patientId: patient.id,
      language: patient.preferredLanguage,
      state: urgency === 'EMERGENCY' ? 'EMERGENCY' : 'WAITING_FOR_DOCTOR',
      emergency: urgency === 'EMERGENCY',
      startedAt: at(12),
    },
  });

  // R12: consent recorded before any processing/sharing.
  await prisma.consent.createMany({
    data: (['DATA', 'SHARE_DOCTOR', 'CALLS'] as const).map((type) => ({
      patientId: patient.id,
      sessionId: session.id,
      type,
      granted: true,
      language: patient.preferredLanguage,
      textVersion: `consent.${type}.v1`,
      capturedVia: 'VOICE' as const,
      createdAt: at(11),
    })),
  });

  const say = (textOriginal: string, textEn: string, minAgo: number) =>
    prisma.utterance.create({
      data: { sessionId: session.id, speaker: 'PATIENT', language: patient.preferredLanguage, textOriginal, textEn, sttConfidence: 0.92, createdAt: at(minAgo) },
    });
  const u1 = await say('మూడు రోజులుగా భోజనం తర్వాత ఛాతీలో మంటగా ఉంది', 'Chest burning for three days, after food', 10);
  const u2 = await say('నడిచినప్పుడు కొంచెం ఆయాసం వస్తుంది', 'I get a little breathless when I walk', 9);
  const u3 = await say('అప్పుడప్పుడు యాంటాసిడ్ వేసుకుంటాను', 'I take an antacid sometimes', 8);
  const u4 = await say('నాకు ఏ మందులకూ అలర్జీ లేదు', 'I am not allergic to any medicine', 7);

  const vitals = await prisma.vitals.create({
    data: { sessionId: session.id, bpSys: 138, bpDia: 88, pulse: 84, spo2: 98, tempC: 37.1, weightKg: 76, source: 'MANUAL', capturedAt: at(6) },
  });

  const report = await prisma.reportDoc.create({
    data: {
      sessionId: session.id,
      patientId: patient.id,
      fileUrl: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(LAB_SVG)}`,
      docType: 'LAB',
      ocrText: 'Total cholesterol 238, LDL 162, HDL 38, Triglycerides 190',
      aiSummary: { title: 'Lipid profile', findings: ['LDL 162 mg/dL (high)', 'HDL 38 mg/dL (low)', 'Triglycerides 190 mg/dL (high)'] },
      reportDate: new Date('2026-11-02'),
      uploadedAt: at(5),
    },
  });

  // Proposed from the report, not yet confirmed: the doctor sees a "Confirm" button.
  const proposed = await prisma.medicalHistoryItem.create({
    data: { patientId: patient.id, type: 'CONDITION', value: 'High cholesterol (dyslipidaemia)', status: 'ACTIVE', source: 'REPORT', sourceRef: report.id },
  });
  const antacid = await prisma.medicalHistoryItem.findFirst({ where: { patientId: patient.id, type: 'MEDICATION' } });

  const cU = (id: string, label: string) => ({ kind: 'patient_statement' as const, ref: id, label });
  const cV = { kind: 'vitals' as const, ref: vitals.id, label: 'Booth vitals' };
  const cR = { kind: 'report' as const, ref: report.id, label: 'Lipid profile, 2 Nov 2026' };
  const cH = (id: string, label: string) => ({ kind: 'history' as const, ref: id, label });

  const pkg: CasePackage = {
    oneLine: '45-year-old man with 3 days of post-meal chest burning and mild exertional breathlessness; high LDL on a recent report.',
    highlights: [
      { severity: 'IMPORTANT', text: 'Breathlessness on walking together with chest burning', citations: [cU(u2.id, 'Patient said'), cU(u1.id, 'Patient said')] },
      { severity: 'IMPORTANT', text: 'LDL 162 mg/dL (high), HDL 38 mg/dL (low)', citations: [cR] },
      { severity: 'INFO', text: 'BP 138/88 at the booth', citations: [cV] },
    ],
    sections: {
      symptoms: [
        { text: 'Chest burning after food for 3 days', citations: [cU(u1.id, 'Patient said')] },
        { text: 'Mild breathlessness on walking', citations: [cU(u2.id, 'Patient said')] },
      ],
      history: [{ text: 'High cholesterol (proposed from report, unconfirmed)', citations: [cR, cH(proposed.id, 'History item')] }],
      medicines: [
        { text: 'Antacid, occasional', citations: [cU(u3.id, 'Patient said'), ...(antacid ? [cH(antacid.id, 'History item')] : [])] },
      ],
      allergies: [{ text: 'No known drug allergies', citations: [cU(u4.id, 'Patient said')] }],
      vitals: [{ text: 'BP 138/88 · pulse 84 · SpO₂ 98% · 98.8 °F · 76 kg', citations: [cV] }],
      reports: [{ text: 'Lipid profile: LDL 162 (high), HDL 38 (low), TG 190 (high)', citations: [cR] }],
    },
    specialty: { name: specialty, confidence: 0.7 },
  };

  const considerations: DoctorOnlyConsiderations = {
    label: 'AI-generated considerations, not a diagnosis',
    items: [
      { category: 'Acid-peptic / reflux pattern', rationale: 'Burning related to meals; occasional antacid use.' },
      { category: 'Cardiac cause to be excluded', rationale: 'Exertional breathlessness, age 45, dyslipidaemia on report.' },
    ],
  };

  const c = await prisma.case.create({
    data: {
      sessionId: session.id,
      patientId: patient.id,
      chiefComplaintEn: 'Chest burning after food for 3 days',
      chiefComplaintOriginal: u1.textOriginal,
      symptomJson: { demo: true } as Prisma.InputJsonValue,
      package: pkg as unknown as Prisma.InputJsonValue,
      considerations: considerations as unknown as Prisma.InputJsonValue,
      specialtyRequired: specialty,
      urgency,
      status: 'SUBMITTED',
    },
  });

  const assignment = await assignCase(c.id);
  return NextResponse.json({ caseId: c.id, ...assignment });
}
