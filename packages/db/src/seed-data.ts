// Demo data shared by seed.ts (first run / docker) and seed-demo.ts (reset before a demo).
import bcrypt from 'bcryptjs';
import { prisma } from './index';
import { seedWorld } from './seed-world';

/** Delete every row, children before parents. Only ever used for demo/dev databases. */
export async function wipeAll() {
  await prisma.reminder.deleteMany();
  await prisma.followUpPlan.deleteMany();
  await prisma.prescriptionItem.deleteMany();
  await prisma.prescription.deleteMany();
  await prisma.accessGrant.deleteMany();
  await prisma.caseQA.deleteMany();
  await prisma.case.deleteMany();
  await prisma.consent.deleteMany();
  await prisma.reportDoc.deleteMany();
  await prisma.vitals.deleteMany();
  await prisma.utterance.deleteMany();
  await prisma.boothSession.deleteMany();
  await prisma.callLog.deleteMany();
  await prisma.appointment.deleteMany();
  await prisma.medicalHistoryItem.deleteMany();
  await prisma.patient.deleteMany();
  await prisma.user.deleteMany();
  await prisma.doctor.deleteMany();
  await prisma.booth.deleteMany();
  await prisma.radarEvent.deleteMany();
  await prisma.radarAlert.deleteMany();
  await prisma.auditLog.deleteMany();
}

/**
 * The demo data: 5 health centres in 3 districts, 6 doctors (one awaiting verification), 11 staff
 * logins, 3 named patients, and five weeks of consistent visits, cases, prescriptions, calls,
 * reminders, radar events and alerts (see seed-world.ts).
 */
export async function seedBase() {
  // --- Health centres (booths) ---
  const booth = (name: string, siteType: 'AAM' | 'JAN_AUSHADHI', district: string, block: string | null, lat: number, lng: number) =>
    prisma.booth.create({ data: { name, siteType, state: 'Telangana', district, block, lat, lng } });
  const kothapalli = await booth('AAM Kothapalli', 'AAM', 'Nalgonda', 'Kothapalli', 17.05, 79.27);
  const nalgonda = await booth('Jan Aushadhi Kendra Nalgonda', 'JAN_AUSHADHI', 'Nalgonda', null, 17.06, 79.27);
  const miryalaguda = await booth('AAM Miryalaguda', 'AAM', 'Nalgonda', 'Miryalaguda', 16.87, 79.56);
  const chivvemla = await booth('AAM Chivvemla', 'AAM', 'Suryapet', 'Chivvemla', 17.2, 79.68);
  const wyra = await booth('AAM Wyra', 'AAM', 'Khammam', 'Wyra', 17.19, 80.36);

  // --- Doctors ---
  const doctor = (data: Parameters<typeof prisma.doctor.create>[0]['data']) => prisma.doctor.create({ data });
  const rao = await doctor({
    name: 'Dr. A. Rao', qualification: 'MBBS, MD (General Medicine)', registrationNumber: 'TSMC/12345',
    council: 'Telangana State Medical Council', specialties: ['General Medicine'],
    languages: ['te-IN', 'en-IN', 'hi-IN'], verified: true, available: true,
  });
  const mehta = await doctor({
    name: 'Dr. S. Mehta', qualification: 'MBBS, DM (Cardiology)', registrationNumber: 'DMC/67890',
    council: 'Delhi Medical Council', specialties: ['Cardiology'], languages: ['hi-IN', 'en-IN', 'ur-IN'],
    verified: true, available: true, onCall: true,
  });
  const iyer = await doctor({
    name: 'Dr. K. Iyer', qualification: 'MBBS, MS (Orthopaedics)', registrationNumber: 'TNMC/24680',
    council: 'Tamil Nadu Medical Council', specialties: ['Orthopaedics'], languages: ['ta-IN', 'en-IN'],
    verified: true, available: false,
  });
  const sharma = await doctor({
    name: 'Dr. P. Sharma', qualification: 'MBBS, MD (Paediatrics)', registrationNumber: 'TSMC/23456',
    council: 'Telangana State Medical Council', specialties: ['Paediatrics'], languages: ['te-IN', 'hi-IN', 'en-IN'],
    verified: true, available: true,
  });
  const begum = await doctor({
    name: 'Dr. N. Begum', qualification: 'MBBS, MD (Dermatology)', registrationNumber: 'TSMC/34567',
    council: 'Telangana State Medical Council', specialties: ['Dermatology'], languages: ['ur-IN', 'hi-IN', 'te-IN', 'en-IN'],
    verified: true, available: true,
  });
  // Registered but not yet verified: the government "Doctors" screen asks an official to verify him.
  const kumar = await doctor({
    name: 'Dr. R. Kumar', qualification: 'MBBS', registrationNumber: 'TSMC/45678',
    council: 'Telangana State Medical Council', specialties: ['General Medicine'], languages: ['te-IN', 'en-IN'],
    verified: false, available: false,
  });

  // --- Staff logins (demo password: demo1234) ---
  const passwordHash = await bcrypt.hash('demo1234', 10);
  await prisma.user.createMany({
    data: [
      { email: 'operator@nuskha.dev', name: 'Booth Operator (Kothapalli)', role: 'OPERATOR', boothId: kothapalli.id, passwordHash },
      { email: 'operator.nalgonda@nuskha.dev', name: 'Booth Operator (Nalgonda)', role: 'OPERATOR', boothId: nalgonda.id, passwordHash },
      { email: 'operator.miryalaguda@nuskha.dev', name: 'Booth Operator (Miryalaguda)', role: 'OPERATOR', boothId: miryalaguda.id, passwordHash },
      { email: 'operator.chivvemla@nuskha.dev', name: 'Booth Operator (Chivvemla)', role: 'OPERATOR', boothId: chivvemla.id, passwordHash },
      { email: 'operator.wyra@nuskha.dev', name: 'Booth Operator (Wyra)', role: 'OPERATOR', boothId: wyra.id, passwordHash },
      { email: 'dr.rao@nuskha.dev', name: rao.name, role: 'DOCTOR', doctorId: rao.id, passwordHash },
      { email: 'dr.mehta@nuskha.dev', name: mehta.name, role: 'DOCTOR', doctorId: mehta.id, passwordHash },
      { email: 'dr.iyer@nuskha.dev', name: iyer.name, role: 'DOCTOR', doctorId: iyer.id, passwordHash },
      { email: 'dr.sharma@nuskha.dev', name: sharma.name, role: 'DOCTOR', doctorId: sharma.id, passwordHash },
      { email: 'dr.begum@nuskha.dev', name: begum.name, role: 'DOCTOR', doctorId: begum.id, passwordHash },
      { email: 'dr.kumar@nuskha.dev', name: kumar.name, role: 'DOCTOR', doctorId: kumar.id, passwordHash },
      { email: 'gov@nuskha.dev', name: 'Health Department Admin', role: 'GOV_ADMIN', passwordHash },
      { email: 'dso@nuskha.dev', name: 'District Surveillance Officer', role: 'SURVEILLANCE_OFFICER', passwordHash },
    ],
  });
  const users = await prisma.user.findMany({ select: { id: true, email: true } });
  const userId = (email: string) => users.find((u) => u.email === email)!.id;

  // --- Named patients ---
  // Shubham: first-time patient for the live booth demo (no past visits: the first-consult rules apply).
  await prisma.patient.create({
    data: {
      // Demo ABHA number (14 digits, stored without dashes; shown as 91-0000-0000-0001).
      name: 'Shubham Reddy', age: 45, sex: 'MALE', phone: '9000000001', abhaId: '91000000000001', preferredLanguage: 'te-IN',
      village: 'Kothapalli', district: 'Nalgonda', state: 'Telangana',
      history: {
        create: [
          {
            type: 'CONDITION', value: 'Type 2 diabetes', status: 'ACTIVE',
            source: 'PATIENT_STATEMENT', confirmedByPatient: true, recordedAt: new Date('2024-03-10'),
          },
          {
            type: 'MEDICATION', value: 'Metformin 500 mg, twice a day', status: 'ACTIVE',
            source: 'PATIENT_STATEMENT', confirmedByPatient: true, recordedAt: new Date('2024-03-10'),
          },
          {
            type: 'MEDICATION', value: 'Antacid (occasional)', status: 'ACTIVE',
            source: 'PATIENT_STATEMENT', confirmedByPatient: true, recordedAt: new Date('2025-08-01'),
          },
        ],
      },
    },
  });
  // Lakshmi and Ravi: past visits, prescriptions, reminders and booked reviews in the patient app.
  const lakshmi = await prisma.patient.create({
    data: {
      name: 'Lakshmi Devi', age: 62, sex: 'FEMALE', phone: '9000000002', abhaId: '91000000000002', preferredLanguage: 'te-IN',
      village: 'Kothapalli', district: 'Nalgonda', state: 'Telangana',
      history: {
        create: [
          { type: 'CONDITION', value: 'Hypertension', status: 'ACTIVE', source: 'PATIENT_STATEMENT', confirmedByPatient: true },
          { type: 'CONDITION', value: 'Knee arthritis', status: 'ACTIVE', source: 'PATIENT_STATEMENT', confirmedByPatient: true },
          { type: 'MEDICATION', value: 'Amlodipine 5 mg, once a day', status: 'ACTIVE', source: 'PATIENT_STATEMENT', confirmedByPatient: true },
          { type: 'ALLERGY', value: 'Sulfa medicines', status: 'ACTIVE', source: 'PATIENT_STATEMENT', confirmedByPatient: true },
        ],
      },
    },
  });
  const ravi = await prisma.patient.create({
    data: {
      name: 'Ravi Kumar', age: 50, sex: 'MALE', phone: '9000000003', abhaId: '91000000000003', preferredLanguage: 'te-IN',
      village: 'Kothapalli', district: 'Nalgonda', state: 'Telangana',
      history: {
        create: [
          { type: 'CONDITION', value: 'Type 2 diabetes', status: 'ACTIVE', source: 'PATIENT_STATEMENT', confirmedByPatient: true },
          { type: 'MEDICATION', value: 'Metformin 500 mg, twice a day', status: 'ACTIVE', source: 'DOCTOR', confirmedByPatient: true },
        ],
      },
    },
  });

  // --- Five weeks of visits, cases, calls, reminders, radar events and alerts ---
  const world = await seedWorld({
    booths: { K: kothapalli, J: nalgonda, M: miryalaguda, S: chivvemla, W: wyra },
    doctors: { rao: rao.id, mehta: mehta.id, iyer: iyer.id, sharma: sharma.id, begum: begum.id },
    operators: {
      K: userId('operator@nuskha.dev'), J: userId('operator.nalgonda@nuskha.dev'), M: userId('operator.miryalaguda@nuskha.dev'),
      S: userId('operator.chivvemla@nuskha.dev'), W: userId('operator.wyra@nuskha.dev'),
    },
    dsoUserId: userId('dso@nuskha.dev'),
    lakshmiId: lakshmi.id,
    raviId: ravi.id,
  });

  return { booths: 5, doctors: 6, users: users.length, ...world };
}
