// Demo seed. Idempotent: wipes demo tables in dependency order, then recreates them.
//   pnpm db:seed              -> always reset + seed
//   tsx src/seed.ts --if-empty -> do nothing if any Booth exists (used by docker on every `up`)
import bcrypt from 'bcryptjs';
import { prisma, type Sex } from './index';

const DAY = 24 * 60 * 60 * 1000;

/** ISO-8601 week label, e.g. "2026-W48". */
export function isoWeek(d: Date): string {
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const dayNum = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((t.getTime() - yearStart.getTime()) / DAY + 1) / 7);
  return `${t.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

async function wipe() {
  // Children before parents.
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

async function seed() {
  // --- Booths ---
  const kothapalli = await prisma.booth.create({
    data: {
      name: 'AAM Kothapalli', siteType: 'AAM', state: 'Telangana', district: 'Nalgonda',
      block: 'Kothapalli', lat: 17.05, lng: 79.27,
    },
  });
  await prisma.booth.create({
    data: {
      name: 'Jan Aushadhi Kendra Nalgonda', siteType: 'JAN_AUSHADHI', state: 'Telangana',
      district: 'Nalgonda', lat: 17.06, lng: 79.27,
    },
  });

  // --- Doctors ---
  const rao = await prisma.doctor.create({
    data: {
      name: 'Dr. A. Rao', qualification: 'MBBS, MD (General Medicine)', registrationNumber: 'TSMC/12345',
      council: 'Telangana State Medical Council', specialties: ['General Medicine'],
      languages: ['te-IN', 'en-IN', 'hi-IN'], verified: true, available: true,
    },
  });
  const mehta = await prisma.doctor.create({
    data: {
      name: 'Dr. S. Mehta', qualification: 'MBBS, DM (Cardiology)', registrationNumber: 'DMC/67890',
      council: 'Delhi Medical Council', specialties: ['Cardiology'], languages: ['hi-IN', 'en-IN'],
      verified: true, available: true, onCall: true,
    },
  });
  const iyer = await prisma.doctor.create({
    data: {
      name: 'Dr. K. Iyer', qualification: 'MBBS, MS (Orthopaedics)', registrationNumber: 'TNMC/24680',
      council: 'Tamil Nadu Medical Council', specialties: ['Orthopaedics'], languages: ['ta-IN', 'en-IN'],
      verified: true, available: false,
    },
  });

  // --- Staff users (demo password: demo1234) ---
  const passwordHash = await bcrypt.hash('demo1234', 10);
  await prisma.user.createMany({
    data: [
      { email: 'operator@nuskha.dev', name: 'Booth Operator', role: 'OPERATOR', boothId: kothapalli.id, passwordHash },
      { email: 'dr.rao@nuskha.dev', name: rao.name, role: 'DOCTOR', doctorId: rao.id, passwordHash },
      { email: 'dr.mehta@nuskha.dev', name: mehta.name, role: 'DOCTOR', doctorId: mehta.id, passwordHash },
      { email: 'dr.iyer@nuskha.dev', name: iyer.name, role: 'DOCTOR', doctorId: iyer.id, passwordHash },
      { email: 'gov@nuskha.dev', name: 'Health Department Admin', role: 'GOV_ADMIN', passwordHash },
      { email: 'dso@nuskha.dev', name: 'District Surveillance Officer', role: 'SURVEILLANCE_OFFICER', passwordHash },
    ],
  });

  // --- Patients ---
  await prisma.patient.create({
    data: {
      name: 'Shubham Reddy', age: 45, sex: 'MALE', phone: '9000000001', preferredLanguage: 'te-IN',
      village: 'Kothapalli', district: 'Nalgonda', state: 'Telangana',
      history: {
        create: {
          type: 'MEDICATION', value: 'Antacid (occasional)', status: 'ACTIVE',
          source: 'PATIENT_STATEMENT', confirmedByPatient: true, recordedAt: new Date('2025-08-01'),
        },
      },
    },
  });
  await prisma.patient.create({
    data: {
      name: 'Lakshmi Devi', age: 62, sex: 'FEMALE', phone: '9000000002', preferredLanguage: 'te-IN',
      village: 'Kothapalli', district: 'Nalgonda', state: 'Telangana',
      history: {
        create: {
          type: 'CONDITION', value: 'Hypertension', status: 'ACTIVE',
          source: 'PATIENT_STATEMENT', confirmedByPatient: true,
        },
      },
    },
  });

  // --- Radar warm-up (anonymised; no patient link, R13) ---
  // Current window (last 7 days): 5 FEVER_RASH events over the last 5 days.
  // Baseline: 3 events in each of the 4 previous 7-day windows → baseline mean 3.
  // Observed 5 / 3 = 1.67 < 2.0 → no alert yet; a 6th live case gives 6/3 = 2.0 → alert (G8).
  const now = Date.now();
  const ageBands = ['15-29', '30-44', '45-59', '5-14', '60+'];
  const sexes: Sex[] = ['MALE', 'FEMALE'];
  const offsetsDays: number[] = [0.5, 1.5, 2.5, 3.5, 4.5];
  for (let w = 1; w <= 4; w++) offsetsDays.push(w * 7 + 1, w * 7 + 3, w * 7 + 5);
  await prisma.radarEvent.createMany({
    data: offsetsDays.map((d, i) => {
      const at = new Date(now - d * DAY);
      return {
        state: kothapalli.state, district: kothapalli.district, block: kothapalli.block,
        villageCode: kothapalli.villageCode, cluster: 'FEVER_RASH',
        ageBand: ageBands[i % ageBands.length]!, sex: sexes[i % sexes.length]!,
        week: isoWeek(at), createdAt: at,
      };
    }),
  });

  console.log(
    `[seed] booths 2, doctors 3, users 6, patients 2, radar events ${offsetsDays.length}. Demo password: demo1234`,
  );
}

async function main() {
  if (process.argv.includes('--if-empty')) {
    const existing = await prisma.booth.count();
    if (existing > 0) {
      console.log('[seed] data already present, skipping (--if-empty)');
      return;
    }
  }
  await wipe();
  await seed();
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
