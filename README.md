# Nuskha

Voice-first, multilingual teleconsultation for rural health centres.

Patients describe their symptoms by voice in their own language at a health-centre booth. A remote government doctor reviews a structured, source-linked case summary and signs a prescription. The patient then gets that prescription explained in their language, in print, over a phone call, and in a companion app.

**Live demo:** https://nuskha-web.onrender.com
<sub>Hosted on a free tier; the first request after idle can take up to a minute.</sub>

---

## Contents

- [Features](#features)
- [Architecture](#architecture)
- [Getting started](#getting-started)
- [Configuration](#configuration)
- [Demo accounts](#demo-accounts)
- [Development](#development)
- [Deployment](#deployment)
- [Project structure](#project-structure)
- [Safety and privacy](#safety-and-privacy)
- [Status](#status)

## Features

### Booth (health-centre kiosk)
- Voice intake in 22 Indian languages plus English, with a tap-only fallback
- Patient lookup by mobile or ABHA number, with record confirmation
- Free-form symptom narrative followed by a small number of targeted follow-up questions
- Read-back of extracted details (names, ages, numbers, medicines) for patient confirmation
- Vitals capture, manual or from a device
- Danger-sign screening on every answer, which routes the patient to emergency handling instead of the queue
- Consent captured per type, language and text version before any processing

### Doctor console
- Prioritised case queue with response-time tracking
- Case view where every summary line links to its source (patient statement, vitals, history or report)
- Case-grounded Q&A that answers only from the case record and returns "Not available" otherwise
- Questions sent to the patient at the booth, with the spoken answer returned
- Dictated prescriptions with per-line confirmation, prescribing-rule checks, a patient-language preview and a sign-off checklist

### After sign-off
- Printable prescription (A4 and thermal) with a QR code for pharmacist verification
- Explanation call in the patient's language with teach-back, plus reminder and check-in calls
- Patient web app with today's doses, prescriptions and reminders

### Public health
- Anonymised disease map with minimum group size enforced
- Outbreak alerts with an officer review workflow
- Doctor and booth management and service metrics

## Architecture

```mermaid
flowchart LR
  Booth[Booth kiosk] --> Web
  Doctor[Doctor console] --> Web
  Patient[Patient app / phone] --> Web
  Gov[Public health] --> Web
  Web[Next.js app<br/>UI + API routes] --> DB[(PostgreSQL)]
  Web -- emit --> Worker[Realtime worker<br/>Socket.IO + jobs]
  Worker -- live events --> Booth & Doctor & Gov
  Worker --> DB
  Web --> Providers[Provider layer]
  Worker --> Providers
  Providers --> Ext[Speech · Translation · LLM · OCR · Telephony]
```

- **Web** (`apps/web`): Next.js 16 App Router. Serves every interface and the HTTP API.
- **Worker** (`apps/worker`): Socket.IO server for live updates, plus scheduled jobs (SLA tracking, reminders, check-ins, outbreak detection).
- **Provider layer** (`packages/providers`): each external service sits behind an interface with a working mock, and is selected by configuration at runtime.
- **Agents** (`packages/agents`): single-purpose LLM steps (intake, follow-up planning, case summary, prescription structuring, patient explanation and others), each with zod-validated output and a deterministic fallback.

**Stack:** TypeScript, Next.js 16, React 19, Tailwind CSS 4, PostgreSQL 16, Prisma 6, Socket.IO, Vitest, Docker. Services: Sarvam (Indian-language speech and translation), OpenAI (LLM, OCR, fallback speech), ElevenLabs (optional voices), Twilio (calls).

## Getting started

**Prerequisite:** Docker Desktop.

```bash
git clone https://github.com/garvitsachdevaa/nuskha.git
cd nuskha
docker compose up --build
```

Open http://localhost:3000.

- No `.env` file or API keys are required. Features that depend on a missing key show a "key not set" notice naming the key; the rest of the app keeps working.
- On first start the database is migrated and seeded with demo data (5 health centres, 6 doctors, sample cases, prescriptions and alerts).
- Ports: `3000` (app), `4001` (realtime), `5432` (PostgreSQL).

To run every external service as a mock (no keys, no network calls):

```bash
docker compose -f docker-compose.yml -f docker/compose.mock.yml up --build
```

## Configuration

Copy the template and set only what you need:

```bash
cp .env.example .env
```

| Variable | Purpose | If unset |
|---|---|---|
| `SARVAM_API_KEY` | Speech-to-text, text-to-speech and translation for Indian languages | Falls back to OpenAI, otherwise "key not set" |
| `OPENAI_API_KEY` | LLM agents, report OCR, fallback speech | "key not set"; danger-sign rules and manual prescription entry still work |
| `OPENAI_BASE_URL` | Optional OpenAI-compatible gateway | api.openai.com |
| `ELEVENLABS_API_KEY` | Alternative voices | Not used |
| `TWILIO_*` | Outbound phone calls | Built-in phone simulator |
| `DEMO_MODE` | Demo logins, demo OTP, dev tools | `true` |

Each integration has a provider switch: `STT_PROVIDER`, `TTS_PROVIDER`, `TRANSLATE_PROVIDER`, `LLM_PROVIDER`, `OCR_PROVIDER`, `TELEPHONY_PROVIDER`.

- `auto` (default): use the first vendor with a key set
- `mock`: deterministic canned responses
- a vendor name (`sarvam`, `openai`, `elevenlabs`, `twilio`, `simulator`): force that vendor

Values beginning with `your-` are treated as unset. See [`.env.example`](.env.example) for the full list.

## Demo accounts

Available when `DEMO_MODE` is on. Start from the home page and choose an area; each login page lists its demo accounts.

| Role | Login | Password / code |
|---|---|---|
| Booth operator | `operator@nuskha.dev` | `demo1234` |
| Doctor, General Medicine | `dr.rao@nuskha.dev` | `demo1234` |
| Doctor, Cardiology | `dr.mehta@nuskha.dev` | `demo1234` |
| Public health admin | `gov@nuskha.dev` | `demo1234` |
| Surveillance officer | `dso@nuskha.dev` | `demo1234` |
| Patient | `9000000001` | OTP `123456` |

The booth operator panel PIN defaults to `1234` (`NEXT_PUBLIC_OPERATOR_PIN`).

## Development

Requires Node.js 22.13+ and pnpm 11 (`npm i -g pnpm@11.4.0`).

```bash
pnpm install
pnpm db:up          # PostgreSQL in Docker
pnpm db:migrate
pnpm db:seed
pnpm dev            # web on :3000, worker on :4001
```

| Command | Description |
|---|---|
| `pnpm test` | Unit and integration tests (Vitest) |
| `pnpm typecheck` | TypeScript across all packages |
| `pnpm lint` | ESLint |
| `pnpm db:seed:demo` | Reset the database to a clean demo state |
| `pnpm db:studio` | Prisma Studio |

## Deployment

The repository includes a [Render Blueprint](render.yaml) that provisions PostgreSQL, the web app and the realtime worker from the existing Dockerfile. In Render, choose **New → Blueprint**, select this repository and fill in the prompted values (public URLs and API keys). The web service applies migrations and seeds an empty database on start.

Any Docker host works: run the `web` and `worker` services from `docker/Dockerfile` with a shared `DATABASE_URL` and `INTERNAL_SECRET`, and set `APP_BASE_URL` and `PUBLIC_REALTIME_URL` to their public addresses.

## Project structure

```
apps/
  web/            Next.js app: booth, doctor, public health, patient, print, verify, API
  worker/         Socket.IO server and scheduled jobs
packages/
  agents/         LLM agents and prompts
  clinical/       Danger-sign rules, question banks, medicine data
  contracts/      Shared zod schemas and realtime event types
  db/             Prisma schema, migrations, seed data
  domain/         Core logic: session flow, routing, consent, calls, surveillance
  i18n/           Language metadata, UI strings, consent texts
  providers/      Speech, LLM, OCR, telephony and device adapters with mocks
config/           Prescribing rules and app settings
docker/           Dockerfile and mock-mode compose override
```

## Safety and privacy

- AI output never diagnoses or prescribes; only a registered doctor signs a prescription.
- No medical content reaches the patient before the doctor signs.
- AI considerations are labelled and shown to doctors only.
- Answers to doctors are restricted to case data and always cite their source.
- Consent is recorded (type, language, text version, method, time) before processing or sharing.
- Public-health views are aggregated and anonymised, with a minimum group size.
- Doctor access to a case is time-bound and audit-logged; records are never deleted.

These rules are enforced in code and covered by tests (`tests/` and package test suites).

## Status

Nuskha is a working prototype. Before clinical use, the prescribing rules (`config/prescribing_rules.json`), danger-sign rules and question banks need review by licensed clinicians, and translations beyond Hindi and Telugu need native-speaker review. Production deployments handling patient data should be hosted in-country.
