# Nuskha: rules for every Claude Code session

## Git
- NEVER run git add / commit / push / merge / rebase / reset / checkout -b / stash or anything that changes git state.
- Read-only git (status, diff, log) is fine. Humans commit.

## Working style
- Do ONE step from your guide (docs/guides/<name>.md), then STOP and print the STOP block. Wait for "continue".
- Stay inside your owned folders. Schema (packages/db) and contracts (packages/contracts) are owned by Garvit: stop and ask if you need a change.
- Every external service sits behind a provider interface with a working mock. `*_PROVIDER=mock` must always run the full demo.
- No secrets in code. Add new env vars to .env.example.
- TypeScript strict. Validate all LLM output with zod.

## Keys & startup (never violate)
- NEVER write a real API key, token or password into any file (code, docs, tests, fixtures, .env.example). Placeholders only, e.g. `your-openai-api-key`.
- The app MUST start with `docker compose up` on a fresh clone with NO .env file and NO keys, and show the main screen.
- Every env var has a safe default in code and in docker-compose.yml, and is listed in .env.example with a placeholder.
- A feature that needs a missing key must show "key not set" (which key, which feature). It must never crash the app or block other features.
- Use `requireKey()` / `isKeySet()` from @nuskha/providers. Values starting with "your-" count as not set.
- `next build` must succeed with zero env vars: pages and routes that read the DB or env at request time use `export const dynamic = 'force-dynamic'`.

## Hard safety & privacy rules (never violate)
R1 AI never prescribes, never states a diagnosis to the patient, never says "you are fine / no need for a doctor".
R2 Red-flag check runs before questions and on every answer; any flag → EMERGENCY state, never the normal queue.
R3 AI "considerations" are doctor-only, labelled "AI-generated considerations, not a diagnosis"; never in any patient-facing payload.
R4 Nothing medical reaches the patient (print, call, SMS) before the doctor signs the prescription.
R5 Medicine alternatives shown to patients come only from the doctor's explicit list.
R6 Key voice-captured details (name, age, numbers, durations, medicines) are read back for confirmation.
R7 Follow-ups: no improvement / worse / danger sign → recommend revisit or emergency; never "no need to visit".
R8 Answers to doctors use only case data, with citations; otherwise "Not available".
R9 Prescription must include doctor name, qualification, registration number, date, patient details, "Teleconsultation", medicines, dose, frequency, duration, instructions, follow-up, signature.
R10 Prescribing is limited by consult mode via config/prescribing_rules.json (conservative default).
R11 Records are never deleted when doctor access expires; access is time-bound and audit-logged.
R12 Consent captured and stored (type, language, text version, method, time) before processing/sharing/calls/radar.
R13 Government views show only anonymised, aggregated data with minimum group size RADAR_K_MIN.
R14 AI voices are disclosed as AI at call start; doctor voice clone only with recorded consent (off by default).
