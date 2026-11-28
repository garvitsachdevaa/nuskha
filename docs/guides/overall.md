# Nuskha: Master Build Guide for Claude Code

This is the **master guide**: what we're building, how the pieces fit, the conventions every agent follows, and the **full build order** across all three team members. The per-person guides (`docs/guides/garvit.md`, `dev.md`, `abhinav.md`) contain the complete code for each step. This guide gives the order, the contracts, the key snippets and the integration checks.

> **How to use:**
> - **Team mode (normal):** each person runs their own guide. Use this file to understand dependencies and integration.
> - **Zero-key startup is a hard requirement:** the app must run with `docker compose up` and no `.env` (see rule 8).
> - **Solo mode (one agent builds everything):** tell Claude Code *"Read `CLAUDE.md`, `docs/guides/overall.md` and the three person guides. Follow the build order in section 8 of overall.md. Do one step at a time and stop after each."*

---

## 1. Global rules for every agent

1. **Never run `git add`, `git commit`, `git push`, `git merge`, `git rebase`, `git reset`, `git checkout -b`, `git stash`, or anything else that changes git state.** Read-only git (`status`, `diff`, `log`) is allowed. **Humans commit and push.**
2. **One step at a time.** After each step, print the STOP block and **wait for the user to reply `continue`**.
3. Stay inside the owner's paths for the step. Schema and contracts belong to Garvit: stop and ask before changing them.
4. Every external service sits behind a provider interface with a **working mock**. With all `*_PROVIDER=mock`, the full demo must run. The default mode is `auto` (real vendor if its key is set, otherwise "key not set").
5. **Never write a real key, token or password into any file.** Keys live only in a local `.env` (gitignored). Every env var is listed in `.env.example` with a **placeholder** value (e.g. `your-openai-api-key`), has a `${VAR:-default}` in `docker-compose.yml`, and has a safe default in code.
6. TypeScript strict. Validate every LLM output with zod.
7. Follow the hard rules **R1–R14** (section 2).
8. **Zero-key startup:** `docker compose up` on a fresh clone with **no `.env`** must start everything and show the main screen. A feature that needs a missing key shows **"key not set"** (which key, which feature) and never crashes the app or blocks other features.

**STOP template:**
```
🛑 STOP: Step <ID> complete.
Changed files: <list>
How to verify: <commands + expected result>
Needs your decision: <anything, or "nothing">
Suggested commit message: <conventional commit>
I have NOT run any git commands that change the repo. Please review, commit and push, then reply "continue".
```

---

## 2. Hard safety and privacy rules (R1–R14)

| # | Rule |
|---|---|
| R1 | AI never prescribes, never states a diagnosis to the patient, never says "you're fine / no need for a doctor". |
| R2 | Red-flag check runs before questions and on every answer and vitals entry; any flag → `EMERGENCY`, never the routine queue. |
| R3 | AI "considerations" are doctor-only, labelled *"AI-generated considerations, not a diagnosis"*; never in any booth, patient or telephony payload. |
| R4 | Nothing medical reaches the patient (print, call, SMS) before the doctor signs the prescription. |
| R5 | Alternatives shown to patients come only from the doctor's explicit list. |
| R6 | Key voice-captured details (name, age, numbers, durations, medicines, corrections) are read back for confirmation. |
| R7 | Follow-ups: same, worse or danger → recommend a revisit or emergency care; never "no need to visit". |
| R8 | Answers to doctors use only case data, with citations; otherwise "Not available". |
| R9 | The prescription includes doctor name, qualification, registration number, date, patient details, "Teleconsultation", medicines, dose, frequency, duration, instructions, follow-up and signature. |
| R10 | Prescribing is limited by consult mode via `config/prescribing_rules.json` (conservative default; verify with a medical/legal reviewer). |
| R11 | Records are never deleted when doctor access expires; access is time-bound and every read is audit-logged. |
| R12 | Consent (type, language, text version, method, time) is captured before processing, sharing, calls and radar use. |
| R13 | Government views show only anonymised, aggregated data with minimum group size `RADAR_K_MIN`. |
| R14 | AI voices are disclosed as automated at the start of every call; the doctor's voice clone only with recorded consent (off by default). |

---

## 3. What we're building

**Nuskha** is a voice-first, multilingual teleconsultation system for rural India. A patient speaks in their mother tongue at a booth in a government health centre. AI does safe intake (red flags, adaptive questions, vitals, reports, read-aloud confirmation). A government doctor reviews a cited summary, asks the AI or the patient questions, and dictates once. The patient gets a **bilingual printed prescription** and a **phone call in their language** (with teach-back), then optional reminders and check-ins. The government sees an anonymised **disease radar**.

**Demo story** (the build target):
1. Shubham speaks Telugu.
2. Red-flag check, then 3 adaptive questions (one skipped thanks to his history), then vitals, then a read-aloud confirmation where he corrects one line.
3. Dr. Rao sees a cited summary, asks the AI ("Not available"), then asks Shubham live, then dictates and signs.
4. The booth prints the prescription; the phone simulator rings in Telugu (explanation → teach-back → reminder opt-in); a "day 2" reminder plays → "taken".
5. A second fever-with-rash case triggers a radar alert on the government map.

---

## 4. Architecture, stack and voice models

```
apps/web (Next.js App Router)          apps/worker (Node)
 ├─ /booth      Dev                     ├─ Socket.IO server (+ POST /internal/emit)
 ├─ /doctor     Abhinav                 └─ cron jobs: sla, reminders, checkins (Abhinav), radar (Garvit)
 ├─ /rx/[id]/print  Abhinav
 ├─ /dev/phone  Abhinav (simulator)
 ├─ /gov        Garvit
 ├─ /patient    Garvit (PWA)
 ├─ /verify     Garvit
 └─ /api/*      per owner
packages/
 ├─ db          Prisma schema + client + seed (Garvit)
 ├─ contracts   zod schemas, socket events, DTOs (Garvit)
 ├─ providers   speech, llm, telephony, ocr, device + mocks + factory (Garvit; real speech: Dev; real telephony: Abhinav)
 ├─ agents      LLM agents (Dev: booth agents; Abhinav: doctor/call agents)
 ├─ clinical    red flags, question banks, specialty map (Dev); medicines (Abhinav)
 ├─ domain      session machine (Dev); routing, calls, followup, prescribing (Abhinav); access, consent, radar, audit (Garvit)
 └─ i18n        en/hi/te strings
```

**Stack:**
- pnpm workspaces, TypeScript, Next.js (App Router) + Tailwind, **Docker Compose** (db + migrate/seed + web + worker)
- `openai` npm SDK (AI agents, OCR, fallback speech)
- PostgreSQL (Docker) + Prisma
- Socket.IO, node-cron, zod, jose (auth), Leaflet (maps), `qrcode`, `ffmpeg-static`
- Vitest

**Voice and AI models** (verify current IDs in each provider's docs; all IDs live in `.env`):

| Job | Primary | Alternative | Open-source fallback |
|---|---|---|---|
| Speech-to-text | Sarvam Saarika (`SARVAM_STT_MODEL`) | OpenAI (`OPENAI_STT_MODEL`) or ElevenLabs Scribe | AI4Bharat IndicConformer |
| Translation | Sarvam Translate / Mayura (`SARVAM_TRANSLATE_MODEL`) | OpenAI LLM translation | AI4Bharat IndicTrans2 |
| Text-to-speech | Sarvam Bulbul (`SARVAM_TTS_MODEL`) | ElevenLabs (`ELEVENLABS_TTS_MODEL`) or OpenAI (`OPENAI_TTS_MODEL`) | AI4Bharat Indic Parler-TTS |
| Doctor voice (stretch) | ElevenLabs instant voice clone (with consent) | — | AI4Bharat IndicF5 |
| LLM agents + report reading (OCR) | OpenAI, `LLM_MODEL_SMART` (default `gpt-5`) | OpenAI, `LLM_MODEL_FAST` (default `gpt-5-mini`) for fast booth turns | — |

Pick TTS per language using Dev's blind A/B test (D1). **Model defaults are from mid-2026 knowledge; verify them at platform.openai.com/docs/models, docs.sarvam.ai and elevenlabs.io/docs.**

**One key is enough to try everything:** with only `OPENAI_API_KEY`, `auto` mode uses OpenAI for the AI agents, OCR, translation and (fallback) speech. Adding `SARVAM_API_KEY` switches speech and translation to Sarvam for better Indian-language quality. With **no keys**, the app still runs and each AI or voice feature shows "key not set".

---

## 5. Conventions

- **Provider access:** always `providers.stt() / tts() / translate() / llm() / telephony() / ocr() / device()` from `@nuskha/providers`. Never import a vendor SDK in app code.
- **Keys:** read them only with `requireKey('NAME', 'feature')` (throws `KeyNotSetError`) and check them with `isKeySet()`. Values starting with `your-` count as not set. Vendor clients are created **lazily** at call time, never at import, so a missing key can't crash startup.
- **Key not set in the UI:** API routes are wrapped in `withKeyHandling` → `503 { error: 'KEY_NOT_SET', key, feature }`; screens render `<KeyNotSet keyName feature />`. The main screen `/` shows a status chip for every key from `/api/status` (booleans only, never values).
- **Build without env:** `next build` must pass with zero env vars. Pages and routes that read the DB or env at request time declare `export const dynamic = 'force-dynamic'`. The browser gets the realtime URL at runtime from `/api/config`.
- **Agents:** one file per agent in `packages/agents/src/<name>.ts`, prompt in `packages/agents/prompts/<name>.md`, starting with the tag line `#agent:<name>` (the mock LLM uses it to return `llm/fixtures/<name>.json`). Each agent exports one function with typed input and zod-validated output.
- **Languages:** BCP-47 codes `hi-IN`, `te-IN`, `en-IN` (+ `ta-IN` for seed doctors). Internal processing is English; patient-facing text is always in the patient's language; medicine names stay in English.
- **Audio:** browser records `audio/webm`; the server converts it to 16 kHz mono WAV for STT. TTS outputs are cached by hash and stored under `storage/tts/`.
- **Realtime:** server code calls `emit(room, event, payload)`; rooms come from `ROOMS` in contracts; event names and payloads come from `SocketEvents`.
- **API style:** Next.js route handlers, JSON in and out, `requireRole(...)` on every protected route, `audit(...)` on every case read, errors as `{ error, reasons? }` with a proper status.
- **Doctor-only data:** use `toBoothSafe()` (Dev) or an equivalent stripper before any non-doctor response.
- **Config data files** carry a `version` field ending in `NOT-clinically-validated` or `TO-VERIFY` until reviewed.

---

## 6. Environment variables

The full list lives in `.env.example`, created in G1. Key groups:
- **Core:** `DATABASE_URL`, `AUTH_SECRET`, `APP_BASE_URL`, `STORAGE_DIR`, `DEMO_MODE`
- **Realtime:** `REALTIME_PORT`, `REALTIME_INTERNAL_URL`, `PUBLIC_REALTIME_URL` (served at runtime by `/api/config`), `INTERNAL_SECRET`
- **Provider switches:** `STT_PROVIDER`, `TTS_PROVIDER`, `TRANSLATE_PROVIDER`, `LLM_PROVIDER`, `OCR_PROVIDER`, `TELEPHONY_PROVIDER` (all default `auto`), `DEVICE_PROVIDER` (default `manual`)
- **Keys and models (all optional):** `OPENAI_API_KEY` + `LLM_MODEL_SMART`, `LLM_MODEL_FAST`, `OPENAI_STT_MODEL`, `OPENAI_TTS_MODEL`, `OPENAI_TTS_VOICE`; Sarvam; ElevenLabs; Exotel/Twilio
- **Defaults:** every variable has a default in `docker-compose.yml` (`${VAR:-default}`) and in code. **No `env_file` is used**, so Compose works with or without `.env`.
- **Clinical config:** `SLA_MINUTES`, `ACCESS_HOURS`, `ACCESS_GRACE_MINUTES`, `RADAR_*`, `DEMO_OTP`, `STT_CONFIDENCE_THRESHOLD`, `MISSED_DOSE_ALERT_N`

---

## 7. Canonical contracts (summary)

**Database entities:** `User`, `Patient`, `MedicalHistoryItem`, `Booth`, `BoothSession`, `Utterance`, `Vitals`, `ReportDoc`, `Case`, `CaseQA`, `Doctor`, `Prescription`, `PrescriptionItem`, `Consent`, `AccessGrant`, `FollowUpPlan`, `Reminder`, `CallLog`, `Appointment`, `RadarEvent` (no patient link), `RadarAlert`, `AuditLog`. **Full Prisma schema: Garvit's guide, step G3.**

**Shared zod schemas** (`@nuskha/contracts`): `SymptomJson`, `Citation`, `Fact`, `Highlight`, `CasePackage`, `DoctorOnlyConsiderations`, `RxItemDraft`, `RxDraft`, `UtteranceResponse`, `LANGS`, `ROOMS`, `SocketEvents`.

**Socket events:**

| Event | Room | Payload | From → To |
|---|---|---|---|
| `case:new` | `doctor:<id>` | `{caseId, urgency}` | routing → doctor app |
| `case:sla_nudge` | `doctor:<id>` | `{caseId, minutesLeft}` | SLA job → doctor app |
| `booth:wait_estimate` | `booth:<sessionId>` | `{minutes}` | booth submit → booth |
| `doctor:question` | `booth:<sessionId>` | `{qaId, text, audioUrl}` | doctor app → booth |
| `patient:answer` | `doctor:<id>` | `{qaId, answer, answerEn}` | booth/phone → doctor app |
| `rx:ready` | `booth:<sessionId>` | `{prescriptionId, printUrl}` | sign → booth |
| `call:incoming` | `phone:<patientId>` | `{callId}` | telephony mock → simulator |
| `radar:alert` | `gov` | `{alertId, district, cluster}` | radar job → gov app |

**Agents:**

| Agent | Owner | Tier | Purpose |
|---|---|---|---|
| intake | Dev | fast | Complaint → `SymptomJson` |
| considerations | Dev | smart | Doctor-only categories |
| question-planner | Dev | fast | Rank-then-generate next adaptive question (prefers bank, generates when no bank question fits). Falls back to deterministic `nextQuestion` with no key. |
| answer-parser | Dev | fast | Parse yes/no/number/choice answers (also used by calls) |
| redflag | Dev | fast | Add flags missed by rules (never remove) |
| report-summary | Dev | smart | OCR text → findings |
| case-summary | Dev | smart | `CasePackage` with citations |
| correction | Dev | fast | Apply a spoken correction |
| cross-question | Abhinav | smart | Ask-AI with citations |
| rx-structurer | Abhinav | smart | Dictation → `RxDraft` |
| patient-explainer | Abhinav | smart | Signed Rx → patient-language text + call segments |
| teachback | Abhinav | fast | Is the patient's restatement correct? |
| followup | Abhinav | fast | Better / same / worse / danger / unclear |
| radar-mapper | Dev (rule first) | fast | Symptoms → cluster |

**Cross-team functions:**
- `assignCase(caseId, opts?)`: Abhinav. Called by Dev on submit and on emergency.
- `grantAccess / canAccessCase / requestAccess / recordConsent / hasConsent / recordRadarEvent / audit`: Garvit.
- `evaluateRedFlags(textEn, vitals?)`: Dev. Also used by Abhinav's check-ins.
- `emit(room, event, payload)`: Garvit.

---

## 8. Build order (all steps)

Legend: **[G]** Garvit · **[D]** Dev · **[A]** Abhinav. "Needs" lists the steps that must be merged first.

### Phase 1: Foundation (Garvit only; Dev and Abhinav do non-code prep)

**G1 [G] Root configs.** `package.json` (with `pnpm.onlyBuiltDependencies` for Prisma/ffmpeg), `pnpm-workspace.yaml`, `tsconfig.base.json`, **`.env.example` listing every variable with placeholders**, `.gitignore` (ignores `.env`), `.prettierrc`, **`CLAUDE.md` (git rules, key rules, zero-key rule, R1–R14)**, `README.md` (quick start = `docker compose up --build`).

**G2 [G] Full structure + Docker → INITIAL COMMIT by Garvit.** Next.js app `@nuskha/web`, worker `@nuskha/worker`, packages `db, contracts, providers, agents, clinical, domain, i18n` (internal TS packages exporting `./src/index.ts`), `transpilePackages` in `next.config.ts`, placeholder pages labelled with owners, `/api/health`, `docs/guides/`. Plus:
- key helpers (`isKeySet`, `requireKey`, `KeyNotSetError`, `keyStatus`);
- `/api/status` and `/api/config`;
- a **main screen with key status chips** and the `<KeyNotSet />` component;
- `docker/Dockerfile`, `.dockerignore`, and `docker-compose.yml` (db with healthcheck → migrate/seed one-shot → web on :3000 + worker on :4001, all variables `${VAR:-default}`, no `env_file`).

**Acceptance:** fresh clone, no `.env` → `docker compose up --build` → http://localhost:3000 shows the main screen with every key "key not set".
```ts
// apps/web/next.config.ts
const nextConfig = { transpilePackages: ['@nuskha/contracts','@nuskha/providers','@nuskha/agents','@nuskha/clinical','@nuskha/domain','@nuskha/i18n','@nuskha/db'] };
export default nextConfig;
```
STOP → **Garvit runs the initial commit and push himself.**

**G3 [G] Database.** Full Prisma schema (garvit.md G3), client singleton (with a default `DATABASE_URL`), committed migrations, idempotent seed (2 booths, 3 doctors, 6 staff users with password `demo1234`, Shubham + Lakshmi with history, radar warm-up events). Docker's `migrate` service runs `prisma migrate deploy` + `seed --if-empty` on every `up`. `/api/status` reports the database state.

**G4 [G] Contracts, providers, mocks, LLM provider, routing stub.** Then **🔔 SYNC 1:** Dev and Abhinav pull `main` and branch.
```ts
// packages/providers/src/llm/openai.ts (core idea)
const client = new OpenAI({ apiKey: requireKey('OPENAI_API_KEY', 'AI assistant') }); // lazily, at call time
const res = await client.chat.completions.create({
  model,                                   // LLM_MODEL_SMART / LLM_MODEL_FAST
  max_completion_tokens: maxTokens ?? 4000,
  response_format: { type: 'json_object' },
  messages: [
    { role: 'system', content: `${system}\n\nRespond with ONE JSON object only.` },
    { role: 'user', content: user },
  ],
});
return schema.parse(JSON.parse(res.choices[0]?.message?.content ?? ''));   // retry once on failure
```
```ts
// packages/providers/src/factory.ts (core idea): auto mode
// auto → first registered vendor whose key is set; none set → stub that throws KeyNotSetError
llm: () => choose(llm, process.env.LLM_PROVIDER, [{ name: 'openai', key: 'OPENAI_API_KEY' }],
                  () => keyNotSetStub('OPENAI_API_KEY', 'AI assistant')),
stt: () => choose(stt, process.env.STT_PROVIDER,
                  [{ name: 'sarvam', key: 'SARVAM_API_KEY' }, { name: 'openai', key: 'OPENAI_API_KEY' }],
                  () => keyNotSetStub('SARVAM_API_KEY or OPENAI_API_KEY', 'Speech recognition')),
telephony: () => choose(telephony, process.env.TELEPHONY_PROVIDER,
                  [{ name: 'exotel', key: 'EXOTEL_TOKEN' }, { name: 'twilio', key: 'TWILIO_AUTH_TOKEN' }],
                  () => simulator),   // no key → phone simulator, not an error
```

### Phase 2: Core build (parallel)

**G5 [G] Auth, storage, audit, realtime.** JWT cookie (jose; dev-secret fallback with a warning), role middleware (`/dev/*` only when `DEMO_MODE`), login page (staff + patient OTP), `saveFile`/`/api/files`, `audit()`, Socket.IO worker with `/internal/emit` (defaults for secret and port), a never-throwing `emit()` helper, and a `useRealtime()` hook that reads the URL from `/api/config`.
```ts
// apps/web/lib/realtime.ts
export async function emit<E extends SocketEventName>(room: string, event: E, payload: SocketEvents[E]) {
  try {
    await fetch(`${process.env.REALTIME_INTERNAL_URL || 'http://localhost:4001'}/internal/emit`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-internal-secret': process.env.INTERNAL_SECRET || 'dev-only-internal-secret' },
      body: JSON.stringify({ room, event, payload }),
    });
  } catch { console.warn(`[realtime] event ${event} not delivered`); }
}
```

**G6 [G] Access + consent.** `grantAccess` (expires after `ACCESS_HOURS`), `canAccessCase` (+ grace), `requestAccess`, `revokeAccess`, `recordConsent`, `hasConsent`. Records never deleted.

**D1 [D] Real speech providers + A/B + accuracy scripts.** Sarvam STT/TTS/translate, ElevenLabs TTS, **OpenAI STT/TTS fallback**, all reading keys via `requireKey`; ffmpeg conversion to WAV, TTS cache, `scripts/voice-ab.ts`, `scripts/stt-accuracy.ts`. **Verify the request formats in the provider docs.**

**D2 [D] Clinical engine.** `redflags.json` + deterministic `evaluateRedFlags` (with negation guard), question banks for 8 categories, `symptom_categories.json`, `specialty_map.json`, deterministic `nextQuestion` with history skip.
```ts
export function evaluateRedFlags(textEn: string, vitals?: VitalsInput): Flag[]
// keywords rule | trigger+any rule | vitals rule; simple negation ("no sweating") guard
```

**D3 [D] Session state machine + start APIs.** `canTransition` (EMERGENCY allowed from anywhere), create/language/consent/identify/emergency/patient-left routes.

**D4 [D] Voice turn pipeline.** `handleTurn`: STT → translate → red flags (rules ∪ agent) → state logic (intake → questions → vitals) → reply translate → TTS. Emergency handler creates an EMERGENCY case and calls `assignCase`. Read-back rules (R6). Tap fallback route.

**A1 [A] Routing + SLA.** `assignCase` (emergency → on-call; else specialty + language + shortest queue; GP fallback; `grantAccess`; emit `case:new`), SLA job (nudge at 50%, reassign at breach, retry ROUTED), queue + availability APIs.

**A2 [A] Doctor app.** Queue (urgency, SLA, access timers, realtime toasts), case view with highlights, citation chips (resolve to utterance, report or vitals), report viewer, collapsed doctor-only considerations, access-expired → request access.

**A3 [A] Cross-questioning.** Ask-AI (numbered sources, citation post-validation, `available:false` when unknown), Ask-patient live via `doctor:question` → booth → `patient:answer`; phone fallback.

**🔔 SYNC 2:** merge all to `main`; run booth → doctor in **mock mode** together.

### Phase 3: Full flow

**G7 [G] Government app.** Doctor registry + verify (mock registry check), booth monitor map, metrics API. No patient identifiers.

**G8 [G] Disease radar.** `recordRadarEvent` (area from the booth, no patient id), detection job (observed ≥ k_min and ratio ≥ threshold vs a 4-window baseline), aggregated API with k_min suppression, map + alerts workflow (NEW → UNDER_REVIEW → CONFIRMED/DISMISSED).

**D5 [D] Booth kiosk UI.** Language picker, consent, identify (keypad + voice with read-back), push-to-talk talk screen, read-back yes/no, emergency screen, operator panel. With no speech key: `<KeyNotSet />` banner + operator typing mode.

**D6 [D] Vitals + reports.** Vitals entry (manual by default) with range checks and vitals red flags; report upload → OCR (OpenAI vision, or mock) → `report-summary` → proposed history. With no `OPENAI_API_KEY`, the file is still saved and the summary shows "key not set".

**D7 [D] Confirmation.** Line-by-line read-aloud, voice corrections via the `correction` agent, re-read (R6), confirm.

**A4 [A] Dictation → Rx** (no keys → manual prescription entry; preview falls back to English-only). STT dictation → `rx-structurer` → medicine matching (`medicines.json`) → transcript post-check → DRAFT; editor with per-row confirm, `checkItem` prescribing rules (video unlock), preview with back-translation; sign gate (R4/R9/R10).

**A5 [A] Explainer + print.** `patient-explainer` (validated against the Rx), HTML print page with Noto fonts, icons, alternatives, danger signs, QR → `/verify/<token>`; emit `rx:ready`.
```ts
// frequency "1-0-1" → [morning, afternoon, night]
const slots = freq.split('-').map((n) => Number(n) > 0); // [true,false,true] → 🌅 · 🌙
```

**A6 [A] Calls + simulator** (works with no keys: captions + keypad). Script engine (steps, gather, branching), RX_EXPLAIN (disclose → condition → medicines → alternatives → advice → danger → repeat? → teach-back ×2 → opt-in → goodbye), DOCTOR_QUESTION, CONSENT; phone simulator UI; "stop calls" anywhere.

**🔔 SYNC 3:** merge; first full end-to-end run with real voices.

### Phase 4: Finish

**D8 [D] Case packaging + waiting screen.** `case-summary` with DB-verified citations, considerations stored doctor-only, specialty, urgency, radar event (if consented), `assignCase`, wait estimate, live doctor questions, `rx:ready` → print.

**D9 [D] Tests + Telugu polish + STT accuracy report.**

**A7 [A] Reminders + check-ins.** Plan from the prescription (slot-grouped reminders, check-in days), reminder job with retries and quiet hours, check-in classification (red-flag rules first, then agent), conservative escalation (R7), demo fast-forward trigger.

**A8 [A] Stretch.** Real telephony adapter, video consult, consented doctor voice clone.

**A9 [A] Tests + polish.**

**G9 [G] Patient PWA.** OTP login, today's medicines with "taken", history, reminders, access revoke, booking, read-aloud on every screen.

**G10 [G] Verify page + metrics.** Public QR verification (minimal data), gov metrics (teach-back success, reminders taken %, SLA).

**G11 [G] Demo seed, smoke test, hard-rule sweep, README, backup video reminder.**

---

## 9. Integration checklist (run at each sync)

| Check | Pass condition |
|---|---|
| **Zero-key startup** | Fresh clone, no `.env`: `docker compose up --build` → main screen shows; all keys "key not set"; database "connected"; booth, doctor, gov and patient pages load; AI and voice features show "key not set" instead of errors |
| **No secrets in git** | `git grep -nE "sk-[A-Za-z0-9]{20,}"` finds nothing; `.env` is ignored |
| Mock end to end | `pnpm smoke` passes with all providers on `mock` |
| Booth → doctor | Submitted case appears in the doctor queue within 2 s (`case:new`) |
| Live question | Doctor's Ask-patient plays at the booth; the answer returns to the doctor |
| Emergency | A red-flag phrase shows the booth emergency screen and an EMERGENCY toast for the on-call doctor |
| Sign → outputs | Print opens at the booth; the phone simulator rings; nothing happens before sign |
| Follow-up | Fast-forward → reminder call → "taken" recorded |
| Radar | Demo case trips the seeded threshold → alert on `/gov/alerts` |
| Privacy | Gov/radar API has no patient identifiers; doctor access expires after `ACCESS_HOURS` |

---

## 10. Hard-rule test matrix

| Rule | Test owner | Test |
|---|---|---|
| R1 | Abhinav | Rx structurer drops invented items; explainer adds nothing |
| R2 | Dev | Emergency within one turn; no ROUTINE case |
| R3 | Dev + Garvit | Deep-scan booth, patient and telephony payloads for `considerations` |
| R4 | Abhinav | No call or print before `signedAt` |
| R5 | Abhinav | Alternatives ⊆ doctor's list |
| R6 | Dev | Name, age and duration always read back |
| R7 | Abhinav | Same/worse/danger never produce "no need to visit" |
| R8 | Abhinav | Ask-AI `available:false` when unknown; citations exist |
| R9 | Abhinav | Sign rejected without registration number or signature |
| R10 | Abhinav | LIST_A in an ASYNC first consult blocked; allowed in VIDEO |
| R11 | Garvit | Expired grant denies access; record still exists; reads audited |
| R12 | Dev + Garvit | No processing without DATA consent; no radar without RADAR consent; no calls without CALLS consent |
| R13 | Garvit | No identifiers in radar output; k_min suppression |
| R14 | Abhinav | Every call script starts with the disclosure |

---

## 11. Demo runbook

1. Start with `docker compose up --build` (add your local `.env` with real keys first; never commit it), or `pnpm db:seed:demo` + `pnpm dev` locally. Open three screens:
   - booth laptop `/booth` (operator login);
   - doctor laptop `/doctor` (Dr. Rao);
   - phone `/dev/phone/demo`.

   Keep `/gov/radar` on the projector tab.
2. Set the provider env vars to the real providers chosen in the A/B test. Keep a `.env.mock` ready to swap in.
3. Run the story from section 3. If any external service fails, switch to mock and continue.
4. Keep the backup video ready.

---

## 12. Troubleshooting

| Problem | Fix |
|---|---|
| No microphone at the booth | Use `localhost` or HTTPS; Chrome site settings → allow the mic |
| Audio won't autoplay | The first tap on the language screen unlocks audio; keep it in the flow |
| Telugu text looks broken in print | Use the HTML print page with Noto Sans Telugu, not a PDF library |
| STT errors in a noisy hall | Headset mic, read-back, tap fallback |
| Socket events not arriving | Check `PUBLIC_REALTIME_URL` (served by `/api/config`), that the worker is running, `INTERNAL_SECRET`, and that the room was joined |
| A feature says "key not set" | Expected without keys. Copy `.env.example` to `.env`, fill in the real key (never commit it), then `docker compose up --build` |
| `docker compose up` fails at build | `next build` must not need env vars: add `export const dynamic = 'force-dynamic'` to pages that read the DB or env |
| Prisma error in Docker | Ensure `openssl` is installed in the image and `prisma generate` runs before `next build` |
| ffmpeg error in Next.js | Add `ffmpeg-static` to `serverExternalPackages` in `next.config.ts` |
| LLM JSON parse failures | Check the prompt's schema text; the provider retries once; the mock fixture must validate |
