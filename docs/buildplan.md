# Nuskha: Build Plan

*Team: **Garvit** (foundation + government + patient app), **Dev** (booth + voice), **Abhinav** (doctor + prescriptions + calls)*

---

## 1. What we're building for the demo

One end-to-end story:

1. Shubham speaks **Telugu** at the booth.
2. The red-flag check runs, then adaptive questions, vitals and confirmation (read aloud).
3. The case reaches a **doctor**, who asks the AI and the patient questions and **dictates** the prescription.
4. The booth **prints** a bilingual prescription, and Shubham's **phone rings** in Telugu (explanation + teach-back + reminder opt-in).
5. A "day 2" **reminder call** plays.
6. The **government map** raises a fever-cluster alert.

Full product spec: `nuskha-technical-spec.md`. Team summary: `nuskha-team-brief.md`.

---

## 2. Who owns what

| Area | Owner | What it includes |
|---|---|---|
| **Repo foundation** | **Garvit** | Monorepo structure, all folders and files, configs, **Docker Compose stack that starts with no `.env` and no keys**, `.env.example` with every variable (placeholders only), key status + "key not set" handling, DB schema + seed, shared contracts, provider interfaces + mocks, OpenAI LLM provider, auth, realtime server, file storage, audit log. **Garvit makes the initial commit.** |
| **Government app** | **Garvit** | Doctor registry + verification, booth monitor, disease radar (aggregation, alerts, map), metrics |
| **Patient app (PWA)** | **Garvit** | Phone + OTP (mock) login, today's medicines, history, reminder controls, access/consent controls, QR verify page |
| **Voice pipeline** | **Dev** | Real speech providers (Sarvam / ElevenLabs): speech-to-text, text-to-speech, translation; voice A/B test |
| **Booth app** | **Dev** | Booth state machine, language + consent + identify, push-to-talk voice loop, red-flag engine + emergency screen, adaptive questions, vitals, report upload + OCR summary, confirmation read-aloud, case packaging + submit, waiting screen (live doctor questions, print) |
| **Clinical content** | **Dev** (reviewed by a doctor) | `redflags.json`, question banks (chest pain, fever, joint pain, general), `specialty_map.json` |
| **Doctor app** | **Abhinav** | Routing + SLA, queue, case view with highlights/citations, Ask-AI, Ask-patient-live, dictation → prescription draft, prescribing rules, edit + sign |
| **Outputs + calls** | **Abhinav** | Patient explainer agent, printable bilingual prescription (HTML print + QR), telephony mock + **phone simulator**, explanation call with **teach-back**, reminders, check-ins, escalation |
| **Medicines & rules content** | **Abhinav** | `medicines.json` (common generics), `prescribing_rules.json` (conservative), call scripts |
| **Pitch & evidence** | **Everyone** (lead: Garvit) | Doctor quotes, dialect speech-recognition test, timed mock consult, slides, rehearsal |

---

## 3. Git workflow (read this first)

1. **Claude Code agents never run `git add`, `git commit`, `git push`, or any command that changes git history, and never write real API keys into any file.** They may run read-only commands (`git status`, `git diff`). This rule is in `CLAUDE.md` at the repo root and in every guide.
2. **Every guide is split into steps.** After each step the agent **stops**, reports what changed and suggests a commit message. **You** review, commit and push, then type `continue`.
3. **Branches:**
   - Garvit: `garvit/foundation`, then `garvit/gov`
   - Dev: `dev/booth`
   - Abhinav: `abhinav/doctor`
4. **The initial commit is made by Garvit on `main`** (repo structure only). After that, everyone works on branches and opens PRs into `main`. Merge small and often, at least at every sync point.
5. **The DB schema (`packages/db/prisma/schema.prisma`) is owned by Garvit.** If Dev or Abhinav need a field, their agent stops and asks. The person tells Garvit, Garvit adds it in a migration, then the others pull.
6. **Shared contracts** (`packages/contracts`) are owned by Garvit. Changes follow the same rule.
7. `.env` is never committed. Keys are shared via a password manager.

**How to run a guide in Claude Code:** put the guides in `docs/guides/` (Garvit adds them in the initial commit). Then tell your agent:

> "Read `CLAUDE.md` and `docs/guides/<your-name>.md`. Do step **X** only. Stop when the step is done."

---

## 4. Timeline and sync points

Times are hours from kick-off. Adjust to your hackathon's length.

| Phase | Hours | Garvit | Dev | Abhinav |
|---|---|---|---|---|
| **0. Setup** | 0–1 | Create GitHub repo, invite team | Create Sarvam + ElevenLabs accounts (optional) | Create OpenAI API key (optional) |
| **1. Foundation** | 1–5 | **G1–G2**: structure → **initial commit to `main`**. **G3**: DB + seed. **G4**: contracts + providers + mocks | (no repo yet) Draft red-flag rules + question banks in a doc; record 20 dialect samples | (no repo yet) Draft `medicines.json`, prescribing rules, call scripts, prescription layout |
| 🔔 **Sync 1** | ~5 | Push G4 → `main` | Pull `main`, create `dev/booth` | Pull `main`, create `abhinav/doctor` |
| **2. Core build** | 5–20 | **G5** auth + realtime + storage; **G6** access + consent | **D1** speech providers + A/B test; **D2** clinical engine; **D3** session machine; **D4** voice turn | **A1** routing + SLA; **A2** doctor UI; **A3** cross-questioning |
| 🔔 **Sync 2** | ~20 | Merge all to `main`; run the booth → doctor flow in mock mode together | | |
| **3. Full flow** | 20–34 | **G7** government app; **G8** radar | **D5** booth UI; **D6** vitals + reports; **D7** confirmation | **A4** dictation → Rx; **A5** explainer + print; **A6** phone simulator + explanation call |
| 🔔 **Sync 3** | ~34 | Merge; first full end-to-end run with real voices | | |
| **4. Finish** | 34–42 | **G9** patient app; **G10** verify + metrics | **D8** case packaging + waiting screen; **D9** tests + Telugu polish | **A7** reminders + check-ins; **A8** stretch (real calls / video / doctor voice); **A9** tests |
| **5. Demo** | 42–48 | **G11** demo seed + smoke test + README | Rehearse booth part | Rehearse doctor + phone part |

**Fallback rules:**
- **No keys at all:** the app still starts with `docker compose up` and shows its main screen. Each AI or voice feature shows **"key not set"**, and everything else (queue, manual prescription, print, phone simulator captions, government map, patient app) keeps working.
- **Something external fails during the demo** (keys, credits, network): set that provider's env var to `mock` and continue. The full demo must also run in mock mode.

---

## 5. How the pieces connect

```
Booth (Dev) ──submit case──► API ──assign──► Doctor app (Abhinav)
     ▲                         │                    │
     │ doctor questions,       │                    │ sign Rx
     │ wait time, Rx ready     ▼                    ▼
     └──── Realtime server (Garvit) ◄──── print page + phone calls (Abhinav)
                               │
                               └──► Radar events ──► Government map (Garvit)
```

- **Contracts** (Garvit, `packages/contracts`): Zod schemas for `SymptomJson`, `CasePackage`, `PrescriptionDraft`, socket event names and payloads. Everyone imports from here.
- **Providers** (Garvit makes interfaces, mocks, the key helpers and the real OpenAI LLM provider; Dev makes real speech (Sarvam, ElevenLabs, OpenAI fallback) and OpenAI OCR; Abhinav makes real telephony). Default mode `auto`: a vendor is used only if its key is set.
- **Routing** (`packages/domain/src/routing.ts`): Garvit stubs it in G4; Abhinav implements it in A1; Dev calls `assignCase()` on submit.
- **Realtime:** API routes call `emit(room, event, payload)` (Garvit's helper). Rooms: `booth:<sessionId>`, `doctor:<doctorId>`, `phone:<patientId>`, `gov`.

---

## 6. Setup we need to do (from our end)

### 6.1 Accounts and keys

> **All keys are optional.** The app starts and shows its main screen with no `.env` and no keys; features that need a key show "key not set". **Never commit real keys**: they go only into your local `.env` (gitignored). `.env.example` lists every variable with **placeholder values** (like `your-openai-api-key`), which the app treats as not set.

| Item | Who | Notes |
|---|---|---|
| GitHub repo `nuskha` (private), invite Dev + Abhinav | Garvit | Optional: protect `main` (PRs only after the initial commit) |
| **OpenAI API key** (platform.openai.com) | Abhinav | AI agents, report reading, translation and fallback speech. Check current model names at platform.openai.com/docs/models |
| **Sarvam AI API key** (dashboard.sarvam.ai) | Dev | Primary speech-to-text, translation and Indian-language voices. Check free credits |
| **ElevenLabs API key** (elevenlabs.io) | Dev | Alternative natural voices; doctor-voice clone (stretch, with consent) |
| Bhashini registration (bhashini.gov.in) | Dev (optional) | Free government language APIs. Good for the pitch ("aligned with Bhashini") |
| Telephony: Exotel or Twilio | Abhinav (optional) | **Real calls to Indian numbers usually need business KYC and take days.** Plan on the **phone simulator** for the demo |
| Password manager / shared vault for `.env` values | Garvit | Never paste keys in chat or commit them |

### 6.2 Software on each laptop
- Node.js LTS (20 or newer), **pnpm**, Git
- **Docker Desktop**: `docker compose up --build` starts the database, migrations + seed, the web app (http://localhost:3000) and the realtime worker. **No `.env` needed.**
- **Claude Code** (install per docs.claude.com/en/docs/claude-code/overview)
- VS Code, Chrome (microphone access for the booth and phone simulator)

### 6.3 Demo hardware
- **Booth laptop** + **USB noise-cancelling headset** (or a good USB mic) + an external speaker
- **Printer** (A4 or 80 mm thermal) connected to the booth laptop
- **Doctor laptop** (second screen)
- **Phone or tablet** to open the phone simulator (the "patient's phone")
- Optional: a real BP monitor, with the reading typed in by the operator
- Projector/HDMI adapter; a mobile hotspot as network backup

### 6.4 Content and evidence (start at hour 0, in parallel)
- **Red-flag list + question banks** for chest pain, fever and joint pain. Ask a doctor to review them. Owner: Dev.
- **Medicine list** (about 60 common generics) + **prescribing rules** (conservative). Owner: Abhinav.
- **20 dialect voice samples** (Hindi + Telugu, noisy and quiet) to measure speech-recognition accuracy. Owner: Dev.
- **3–5 doctor or health-officer conversations** for pitch quotes. **Timed mock consult** with and without Nuskha. Owner: Garvit.
- Seed data (doctors, booths, Shubham's history, radar events). Owner: Garvit (G3, G11).

---

## 7. Voice models (human-like, multilingual)

> ⚠️ These are based on knowledge as of mid-2026. **Check the current model names, Telugu support and pricing on each provider's docs before Phase 2.** All model IDs live in `.env`, so switching is a config change.

| Job | Primary | Alternative | Open-source fallback | Why |
|---|---|---|---|---|
| **Speech-to-text** (patient's Hindi/Telugu, code-mixed, noisy) | **Sarvam Saarika** (e.g. `saarika:v2.5`) | **OpenAI** (`gpt-4o-transcribe`) or ElevenLabs **Scribe** | AI4Bharat **IndicConformer** | Sarvam is trained for Indian languages, accents and Hindi-English mixing |
| **Translation** (patient language ↔ English) | **Sarvam Translate** (e.g. `sarvam-translate:v1`, or `mayura:v1`) | OpenAI (LLM translation) | AI4Bharat **IndicTrans2** | Handles Indian languages and medical phrasing |
| **Text-to-speech** (patient-facing voice) | **Sarvam Bulbul** (latest version, e.g. v3) | **ElevenLabs** (`eleven_multilingual_v2` or newer, e.g. `eleven_v3`), or OpenAI (`gpt-4o-mini-tts`) | AI4Bharat **Indic Parler-TTS** | Bulbul sounds natural in Indian languages. ElevenLabs is often the most human-sounding; **confirm Telugu quality** |
| **Doctor's own voice** (stretch, only with consent) | **ElevenLabs Instant Voice Clone** | — | AI4Bharat **IndicF5** | Needs the doctor's recorded consent (rule R14) |
| **AI agents + report reading** (summaries, questions, prescription structuring, OCR) | **OpenAI**, `LLM_MODEL_SMART` (default `gpt-5`) | OpenAI, `LLM_MODEL_FAST` (default `gpt-5-mini`) for fast booth turns | — | JSON-mode output, multilingual reasoning, vision for reports |

**One key is enough to try the whole flow:** with only `OPENAI_API_KEY`, `auto` mode uses OpenAI for AI, OCR, translation and speech. Adding `SARVAM_API_KEY` switches speech and translation to Sarvam for better Indian-language quality.

**Voice A/B test (Dev, step D1):** generate the same 5 Telugu and 5 Hindi sentences with Sarvam and ElevenLabs. The team listens blind and votes. Pick per language. It's fine to mix providers, for example Sarvam for Telugu and ElevenLabs for Hindi.

---

## 8. Risks and fallbacks

| Risk | Fallback |
|---|---|
| API keys or credits not ready | App still starts; features show "key not set". For a full demo without keys, set `*_PROVIDER=mock` |
| Someone commits a key by accident | Revoke it immediately at the provider, remove it from git history, add the new key only to `.env`. `git grep` check in G11 |
| Speech recognition weak in a noisy hall | Headset mic; read-back of key details; tap buttons for yes/no |
| Real phone calls not possible | Phone simulator on a phone or tablet (looks and sounds like a call) |
| Indic text breaks in printed PDF | We print **HTML** with Noto fonts through the browser (correct Indic text shaping) |
| Merge conflicts | Owners only edit their folders; schema/contracts changes go through Garvit |
| Live demo failure | Backup screen recording of the full flow (G11) |

---

## 9. Definition of done (demo-ready)

- [ ] **Fresh clone, no `.env`: `docker compose up --build` shows the main screen**; every key shows "key not set"; no page crashes
- [ ] `.env.example` lists every variable with placeholders; no real key anywhere in git
- [ ] Full flow runs end to end with real voices in Hindi + Telugu, **and** in full mock mode
- [ ] Emergency phrase at the booth shows the emergency screen within one turn
- [ ] Doctor sees highlights with citations; Ask-AI says "Not available" when it should
- [ ] Prescription prints bilingual with icons + QR; nothing reaches the patient before signing
- [ ] Phone simulator: explanation, teach-back, reminder opt-in, day-2 reminder with "taken"
- [ ] Government map raises the seeded fever cluster alert; no patient identifiers visible
- [ ] Hard-rule tests pass (`pnpm test`)
- [ ] Backup video recorded; pitch rehearsed 10 times
