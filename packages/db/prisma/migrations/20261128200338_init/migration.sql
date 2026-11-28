-- CreateEnum
CREATE TYPE "Role" AS ENUM ('OPERATOR', 'DOCTOR', 'GOV_ADMIN', 'SURVEILLANCE_OFFICER');

-- CreateEnum
CREATE TYPE "Sex" AS ENUM ('MALE', 'FEMALE', 'OTHER');

-- CreateEnum
CREATE TYPE "SessionState" AS ENUM ('IDLE', 'LANGUAGE_SELECT', 'CONSENT', 'IDENTIFY', 'CHIEF_COMPLAINT', 'REDFLAG_CHECK', 'ADAPTIVE_QUESTIONS', 'VITALS', 'REPORT_UPLOAD', 'CONFIRMATION', 'CASE_SUBMITTED', 'WAITING_FOR_DOCTOR', 'LIVE_CONSULT', 'RX_READY', 'FOLLOWUP_OPT_IN', 'END', 'EMERGENCY');

-- CreateEnum
CREATE TYPE "Speaker" AS ENUM ('PATIENT', 'AI', 'OPERATOR', 'DOCTOR');

-- CreateEnum
CREATE TYPE "HistoryType" AS ENUM ('CONDITION', 'MEDICATION', 'ALLERGY', 'SURGERY', 'HABIT', 'FAMILY');

-- CreateEnum
CREATE TYPE "HistoryStatus" AS ENUM ('ACTIVE', 'PAST', 'UNKNOWN');

-- CreateEnum
CREATE TYPE "DataSource" AS ENUM ('PATIENT_STATEMENT', 'REPORT', 'DOCTOR');

-- CreateEnum
CREATE TYPE "SiteType" AS ENUM ('AAM', 'JAN_AUSHADHI', 'ANGANWADI', 'OTHER');

-- CreateEnum
CREATE TYPE "BoothStatus" AS ENUM ('ONLINE', 'OFFLINE', 'MAINTENANCE');

-- CreateEnum
CREATE TYPE "Urgency" AS ENUM ('EMERGENCY', 'PRIORITY', 'ROUTINE');

-- CreateEnum
CREATE TYPE "CaseStatus" AS ENUM ('SUBMITTED', 'ROUTED', 'ASSIGNED', 'IN_REVIEW', 'LIVE_CONSULT', 'RX_DRAFTED', 'SIGNED', 'DELIVERED', 'CLOSED', 'REASSIGNED', 'ESCALATED', 'PATIENT_LEFT');

-- CreateEnum
CREATE TYPE "ConsultMode" AS ENUM ('ASYNC', 'LIVE_AUDIO', 'VIDEO');

-- CreateEnum
CREATE TYPE "ConsentType" AS ENUM ('DATA', 'SHARE_DOCTOR', 'CALLS', 'RADAR', 'VIDEO');

-- CreateEnum
CREATE TYPE "CaptureMethod" AS ENUM ('VOICE', 'BUTTON', 'THUMB');

-- CreateEnum
CREATE TYPE "CallType" AS ENUM ('RX_EXPLAIN', 'REMINDER', 'CHECKIN', 'DOCTOR_QUESTION', 'CONSENT');

-- CreateEnum
CREATE TYPE "CallStatus" AS ENUM ('QUEUED', 'RINGING', 'ANSWERED', 'NO_ANSWER', 'FAILED', 'COMPLETED');

-- CreateEnum
CREATE TYPE "AlertStatus" AS ENUM ('NEW', 'UNDER_REVIEW', 'CONFIRMED', 'DISMISSED');

-- CreateEnum
CREATE TYPE "RxStatus" AS ENUM ('DRAFT', 'SIGNED');

-- CreateEnum
CREATE TYPE "ReportType" AS ENUM ('LAB', 'PRESCRIPTION', 'IMAGING', 'DISCHARGE', 'OTHER');

-- CreateEnum
CREATE TYPE "AppointmentMode" AS ENUM ('BOOTH', 'HOME_VIDEO');

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "role" "Role" NOT NULL,
    "doctorId" TEXT,
    "boothId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Patient" (
    "id" TEXT NOT NULL,
    "abhaId" TEXT,
    "name" TEXT NOT NULL,
    "age" INTEGER NOT NULL,
    "sex" "Sex" NOT NULL,
    "phone" TEXT NOT NULL,
    "preferredLanguage" TEXT NOT NULL DEFAULT 'hi-IN',
    "village" TEXT,
    "district" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Patient_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MedicalHistoryItem" (
    "id" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "type" "HistoryType" NOT NULL,
    "value" TEXT NOT NULL,
    "status" "HistoryStatus" NOT NULL DEFAULT 'UNKNOWN',
    "source" "DataSource" NOT NULL,
    "sourceRef" TEXT,
    "confirmedByPatient" BOOLEAN NOT NULL DEFAULT false,
    "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MedicalHistoryItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Booth" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "siteType" "SiteType" NOT NULL,
    "state" TEXT NOT NULL,
    "district" TEXT NOT NULL,
    "block" TEXT,
    "villageCode" TEXT,
    "lat" DOUBLE PRECISION NOT NULL,
    "lng" DOUBLE PRECISION NOT NULL,
    "status" "BoothStatus" NOT NULL DEFAULT 'ONLINE',

    CONSTRAINT "Booth_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BoothSession" (
    "id" TEXT NOT NULL,
    "boothId" TEXT NOT NULL,
    "patientId" TEXT,
    "operatorId" TEXT,
    "language" TEXT,
    "state" "SessionState" NOT NULL DEFAULT 'IDLE',
    "emergency" BOOLEAN NOT NULL DEFAULT false,
    "context" JSONB NOT NULL DEFAULT '{}',
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endedAt" TIMESTAMP(3),

    CONSTRAINT "BoothSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Utterance" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "speaker" "Speaker" NOT NULL,
    "language" TEXT NOT NULL,
    "audioUrl" TEXT,
    "textOriginal" TEXT NOT NULL,
    "textEn" TEXT,
    "sttConfidence" DOUBLE PRECISION,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Utterance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Vitals" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "bpSys" INTEGER,
    "bpDia" INTEGER,
    "pulse" INTEGER,
    "spo2" INTEGER,
    "tempC" DOUBLE PRECISION,
    "weightKg" DOUBLE PRECISION,
    "source" TEXT NOT NULL DEFAULT 'MANUAL',
    "capturedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Vitals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReportDoc" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT,
    "patientId" TEXT NOT NULL,
    "fileUrl" TEXT NOT NULL,
    "docType" "ReportType" NOT NULL DEFAULT 'OTHER',
    "ocrText" TEXT,
    "aiSummary" JSONB,
    "reportDate" TIMESTAMP(3),
    "uploadedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReportDoc_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Case" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "chiefComplaintEn" TEXT NOT NULL,
    "chiefComplaintOriginal" TEXT NOT NULL,
    "symptomJson" JSONB NOT NULL,
    "package" JSONB,
    "considerations" JSONB,
    "specialtyRequired" TEXT NOT NULL DEFAULT 'General Medicine',
    "urgency" "Urgency" NOT NULL DEFAULT 'ROUTINE',
    "status" "CaseStatus" NOT NULL DEFAULT 'SUBMITTED',
    "assignedDoctorId" TEXT,
    "consultMode" "ConsultMode" NOT NULL DEFAULT 'ASYNC',
    "isFirstConsult" BOOLEAN NOT NULL DEFAULT true,
    "slaDueAt" TIMESTAMP(3),
    "assignedAt" TIMESTAMP(3),
    "openedAt" TIMESTAMP(3),
    "closedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Case_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CaseQA" (
    "id" TEXT NOT NULL,
    "caseId" TEXT NOT NULL,
    "question" TEXT NOT NULL,
    "questionLang" TEXT NOT NULL,
    "questionEn" TEXT,
    "answeredBy" TEXT,
    "answer" TEXT,
    "answerEn" TEXT,
    "available" BOOLEAN,
    "citations" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "answeredAt" TIMESTAMP(3),

    CONSTRAINT "CaseQA_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Doctor" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "qualification" TEXT NOT NULL,
    "registrationNumber" TEXT NOT NULL,
    "council" TEXT NOT NULL,
    "specialties" TEXT[],
    "languages" TEXT[],
    "verified" BOOLEAN NOT NULL DEFAULT false,
    "available" BOOLEAN NOT NULL DEFAULT false,
    "onCall" BOOLEAN NOT NULL DEFAULT false,
    "maxQueue" INTEGER NOT NULL DEFAULT 5,
    "phone" TEXT,
    "signatureUrl" TEXT,
    "voiceCloneConsent" BOOLEAN NOT NULL DEFAULT false,
    "voiceId" TEXT,

    CONSTRAINT "Doctor_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Prescription" (
    "id" TEXT NOT NULL,
    "caseId" TEXT NOT NULL,
    "doctorId" TEXT NOT NULL,
    "status" "RxStatus" NOT NULL DEFAULT 'DRAFT',
    "provisionalDiagnosis" TEXT,
    "adviceEn" TEXT,
    "advicePatient" TEXT,
    "followUpDays" INTEGER,
    "dangerSigns" JSONB,
    "dangerSignsPatient" JSONB,
    "callScript" JSONB,
    "dictationAudioUrl" TEXT,
    "dictationText" TEXT,
    "signedAt" TIMESTAMP(3),
    "qrToken" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Prescription_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PrescriptionItem" (
    "id" TEXT NOT NULL,
    "prescriptionId" TEXT NOT NULL,
    "medicineGeneric" TEXT NOT NULL,
    "medicineBrand" TEXT,
    "strength" TEXT,
    "form" TEXT,
    "dose" TEXT NOT NULL,
    "frequency" TEXT NOT NULL,
    "timing" TEXT NOT NULL,
    "durationDays" INTEGER NOT NULL,
    "instructionsEn" TEXT,
    "instructionsPatient" TEXT,
    "allowedAlternatives" TEXT[],
    "category" TEXT,
    "confirmedByDoctor" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "PrescriptionItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Consent" (
    "id" TEXT NOT NULL,
    "patientId" TEXT,
    "sessionId" TEXT,
    "type" "ConsentType" NOT NULL,
    "granted" BOOLEAN NOT NULL,
    "language" TEXT NOT NULL,
    "textVersion" TEXT NOT NULL,
    "capturedVia" "CaptureMethod" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Consent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AccessGrant" (
    "id" TEXT NOT NULL,
    "caseId" TEXT NOT NULL,
    "doctorId" TEXT NOT NULL,
    "grantedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "reason" TEXT,

    CONSTRAINT "AccessGrant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FollowUpPlan" (
    "id" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "prescriptionId" TEXT NOT NULL,
    "optedIn" BOOLEAN NOT NULL DEFAULT false,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "quietStart" TEXT NOT NULL DEFAULT '21:30',
    "quietEnd" TEXT NOT NULL DEFAULT '07:00',
    "checkinDays" INTEGER[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FollowUpPlan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Reminder" (
    "id" TEXT NOT NULL,
    "planId" TEXT NOT NULL,
    "medicineName" TEXT NOT NULL,
    "dueAt" TIMESTAMP(3) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "callId" TEXT,

    CONSTRAINT "Reminder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CallLog" (
    "id" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "type" "CallType" NOT NULL,
    "language" TEXT NOT NULL,
    "status" "CallStatus" NOT NULL DEFAULT 'QUEUED',
    "script" JSONB NOT NULL,
    "stepIndex" INTEGER NOT NULL DEFAULT 0,
    "responses" JSONB NOT NULL DEFAULT '[]',
    "relatedId" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "startedAt" TIMESTAMP(3),
    "endedAt" TIMESTAMP(3),

    CONSTRAINT "CallLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Appointment" (
    "id" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "boothId" TEXT,
    "specialty" TEXT NOT NULL,
    "slotStart" TIMESTAMP(3) NOT NULL,
    "mode" "AppointmentMode" NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'BOOKED',

    CONSTRAINT "Appointment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RadarEvent" (
    "id" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "district" TEXT NOT NULL,
    "block" TEXT,
    "villageCode" TEXT,
    "cluster" TEXT NOT NULL,
    "ageBand" TEXT NOT NULL,
    "sex" "Sex" NOT NULL,
    "week" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RadarEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RadarAlert" (
    "id" TEXT NOT NULL,
    "district" TEXT NOT NULL,
    "areaCode" TEXT NOT NULL,
    "cluster" TEXT NOT NULL,
    "windowDays" INTEGER NOT NULL,
    "observed" INTEGER NOT NULL,
    "baseline" DOUBLE PRECISION NOT NULL,
    "ratio" DOUBLE PRECISION NOT NULL,
    "status" "AlertStatus" NOT NULL DEFAULT 'NEW',
    "reviewedBy" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RadarAlert_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" TEXT NOT NULL,
    "actorType" TEXT NOT NULL,
    "actorId" TEXT,
    "action" TEXT NOT NULL,
    "entity" TEXT NOT NULL,
    "entityId" TEXT,
    "meta" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE UNIQUE INDEX "User_doctorId_key" ON "User"("doctorId");

-- CreateIndex
CREATE INDEX "Patient_phone_idx" ON "Patient"("phone");

-- CreateIndex
CREATE UNIQUE INDEX "Case_sessionId_key" ON "Case"("sessionId");

-- CreateIndex
CREATE UNIQUE INDEX "Prescription_caseId_key" ON "Prescription"("caseId");

-- CreateIndex
CREATE UNIQUE INDEX "Prescription_qrToken_key" ON "Prescription"("qrToken");

-- CreateIndex
CREATE INDEX "RadarEvent_district_cluster_createdAt_idx" ON "RadarEvent"("district", "cluster", "createdAt");

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_doctorId_fkey" FOREIGN KEY ("doctorId") REFERENCES "Doctor"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MedicalHistoryItem" ADD CONSTRAINT "MedicalHistoryItem_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BoothSession" ADD CONSTRAINT "BoothSession_boothId_fkey" FOREIGN KEY ("boothId") REFERENCES "Booth"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BoothSession" ADD CONSTRAINT "BoothSession_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Utterance" ADD CONSTRAINT "Utterance_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "BoothSession"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Vitals" ADD CONSTRAINT "Vitals_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "BoothSession"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReportDoc" ADD CONSTRAINT "ReportDoc_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "BoothSession"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReportDoc" ADD CONSTRAINT "ReportDoc_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Case" ADD CONSTRAINT "Case_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "BoothSession"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Case" ADD CONSTRAINT "Case_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Case" ADD CONSTRAINT "Case_assignedDoctorId_fkey" FOREIGN KEY ("assignedDoctorId") REFERENCES "Doctor"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CaseQA" ADD CONSTRAINT "CaseQA_caseId_fkey" FOREIGN KEY ("caseId") REFERENCES "Case"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Prescription" ADD CONSTRAINT "Prescription_caseId_fkey" FOREIGN KEY ("caseId") REFERENCES "Case"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Prescription" ADD CONSTRAINT "Prescription_doctorId_fkey" FOREIGN KEY ("doctorId") REFERENCES "Doctor"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PrescriptionItem" ADD CONSTRAINT "PrescriptionItem_prescriptionId_fkey" FOREIGN KEY ("prescriptionId") REFERENCES "Prescription"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Consent" ADD CONSTRAINT "Consent_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Consent" ADD CONSTRAINT "Consent_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "BoothSession"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccessGrant" ADD CONSTRAINT "AccessGrant_caseId_fkey" FOREIGN KEY ("caseId") REFERENCES "Case"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccessGrant" ADD CONSTRAINT "AccessGrant_doctorId_fkey" FOREIGN KEY ("doctorId") REFERENCES "Doctor"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FollowUpPlan" ADD CONSTRAINT "FollowUpPlan_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FollowUpPlan" ADD CONSTRAINT "FollowUpPlan_prescriptionId_fkey" FOREIGN KEY ("prescriptionId") REFERENCES "Prescription"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Reminder" ADD CONSTRAINT "Reminder_planId_fkey" FOREIGN KEY ("planId") REFERENCES "FollowUpPlan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CallLog" ADD CONSTRAINT "CallLog_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_boothId_fkey" FOREIGN KEY ("boothId") REFERENCES "Booth"("id") ON DELETE SET NULL ON UPDATE CASCADE;
