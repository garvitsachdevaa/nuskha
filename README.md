# Nuskha

Nuskha is a voice-first, multilingual teleconsultation system for rural India. A patient speaks in their mother tongue at a booth in a government health centre; AI does safe intake (red flags, adaptive questions, vitals, reports, read-aloud confirmation). A government doctor reviews a cited summary, asks the AI or the patient questions, and dictates once. The patient gets a bilingual printed prescription and a phone call in their language, with optional reminders and check-ins, and the government sees an anonymised disease radar.

> **AI never diagnoses or prescribes.** A registered government doctor approves and signs everything a patient receives. See the hard rules R1–R14 in [`CLAUDE.md`](CLAUDE.md).

## Quick start (no keys needed)

```bash
docker compose up --build
```

Then open **http://localhost:3000**. No `.env` and no API keys are needed: the main screen shows a status chip for every key, the database, and links to every app. Features that need a missing key show **"key not set"** instead of failing; everything else works.

Requirements: [Docker Desktop](https://www.docker.com/products/docker-desktop/). Ports **3000** (web), **4001** (realtime) and **5432** (Postgres) must be free.

## Adding API keys

```bash
cp .env.example .env      # Windows PowerShell: Copy-Item .env.example .env
# fill in ONLY the keys you have (leave the rest as "your-...")
docker compose up --build
```

**Never commit `.env`** (it is gitignored). Share keys through the team password vault, never in chat. If a key is ever committed: revoke it at the provider first, then remove it from git history.

One key is enough to try everything: with only `OPENAI_API_KEY`, `auto` mode uses OpenAI for the AI agents, report reading, translation and (fallback) speech. Adding `SARVAM_API_KEY` switches speech and translation to Sarvam for better Indian-language quality.

### What needs which key

| Feature | Key | Without it |
|---|---|---|
| AI assistant: intake, questions, case summary, Ask-AI, prescription drafting, patient explanation | `OPENAI_API_KEY` | "key not set"; doctor types the prescription manually; explanation falls back to English |
| Report reading (OCR) | `OPENAI_API_KEY` | Report file is still saved; summary shows "key not set" |
| Speech recognition, spoken replies, translation | `SARVAM_API_KEY` *or* `OPENAI_API_KEY` | Booth: "key not set" + operator typing mode; patient 🔊 button: "key not set"; calls: captions only |
| Alternative voices | `ELEVENLABS_API_KEY` | Not used |
| Real phone calls | `EXOTEL_*` or `TWILIO_*` | The **phone simulator** is used (not an error) |

### Provider modes

Each external service has a switch in `.env`: `STT_PROVIDER`, `TTS_PROVIDER`, `TRANSLATE_PROVIDER`, `LLM_PROVIDER`, `OCR_PROVIDER`, `TELEPHONY_PROVIDER` (and `DEVICE_PROVIDER`).

- `auto` (default): use the first vendor whose key is set; if none is set, the feature shows "key not set".
- `mock`: canned responses. **The full demo runs with every provider on `mock`** - use this if keys, credits or the network fail during the demo:
  `docker compose -f docker-compose.yml -f docker/compose.mock.yml up --build`
  (mock speech always "hears" chest burning; a typed complaint mentioning a rash gives a fever-with-rash case for the radar).
- a vendor name (`openai`, `sarvam`, `elevenlabs`, `exotel`, `twilio`, `simulator`): force that vendor.

Values that start with `your-` count as **not set**.

## Local development (without Docker for the apps)

Needs **Node.js ≥ 22.13** and **pnpm 11** (`npm i -g pnpm@11.4.0`), plus Docker for Postgres.

```bash
pnpm install           # also generates the Prisma client
pnpm db:up             # Postgres in Docker
pnpm db:migrate        # apply migrations
pnpm db:seed           # demo data
pnpm dev               # web on :3000 + realtime worker on :4001
```

No `.env` is needed here either (code defaults to `postgresql://nuskha:nuskha@localhost:5432/nuskha`). A root `.env`, if present, is read by the web app, the worker and Prisma.

Other commands: `pnpm test` (Vitest; DB tests skip when Postgres is down), `pnpm typecheck`, `pnpm lint`, `pnpm db:studio`, `pnpm db:seed:demo`, `pnpm down`.

### End-to-end smoke test

```bash
docker compose -f docker-compose.yml -f docker/compose.mock.yml up --build -d
pnpm db:seed:demo        # Docker: docker compose exec web pnpm --filter @nuskha/db seed:demo
pnpm smoke               # 75 checks: booth → doctor → sign → print → call → radar alert
pnpm db:seed:demo        # reset again before a real demo
```

Two patients go all the way through: Shubham by voice (chest burning → doctor → R10 video unlock → sign → `rx:ready` at the booth → print → explanation call) and Lakshmi by typed answers (fever with rash → radar alert 6 vs usual 3). Privacy rules R3/R4/R13/R14 are checked along the way. Abhinav's `node scripts/doctor-smoke.mjs` covers the doctor side in more depth.

## Seeded logins

Password for every staff account: **`demo1234`**. The login page has a "Demo accounts" list (demo mode only).

| Role | Login | Lands on |
|---|---|---|
| Booth operator (AAM Kothapalli) | `operator@nuskha.dev` | `/booth` |
| Doctor, General Medicine (te/en/hi) | `dr.rao@nuskha.dev` | `/doctor` |
| Doctor, Cardiology, on call | `dr.mehta@nuskha.dev` | `/doctor` |
| Doctor, Orthopaedics (unavailable) | `dr.iyer@nuskha.dev` | `/doctor` |
| Government health admin | `gov@nuskha.dev` | `/gov/doctors` |
| District surveillance officer | `dso@nuskha.dev` | `/gov/radar` |
| Patient Shubham Reddy (Telugu) | phone `9000000001`, OTP `123456` | `/patient` |
| Patient Lakshmi Devi (Telugu) | phone `9000000002`, OTP `123456` | `/patient` |

Public pages: `/` (main screen), `/verify/<token>` (prescription QR check). `/dev/*` (phone simulator, fast-forward) exists only while `DEMO_MODE` is not `false`.

## Demo

### Before the demo

```bash
pnpm db:seed:demo      # Docker: docker compose exec web pnpm --filter @nuskha/db seed:demo
```

This wipes all data, re-creates the seed, deletes per-visit recordings and uploads (keeps the TTS cache), and prints every URL and login. It refuses to run when `DEMO_MODE=false`. Then run the checklist in [`scripts/zero-key-check.md`](scripts/zero-key-check.md) once.

**Warm up before going live:** the very first booth conversation after a restart is slow (speech and translation caches are empty). Run one practice visit, or Dev's `pnpm tsx scripts/warm-tts.ts`, then `pnpm db:seed:demo`.

**Record a backup video of the full flow** in case the live demo fails.

### Screens

- Booth laptop: `/booth` (operator)
- Doctor laptop: `/doctor` (Dr. Rao)
- Patient's phone: `/dev/phone/demo` - on a real phone over the LAN, set `APP_BASE_URL` and `PUBLIC_REALTIME_URL` in `.env` to `http://<laptop-ip>:3000` / `:4001`
- Projector: `/gov/radar` (surveillance officer)

### Story (3 minutes)

1. Shubham speaks Telugu: "chest burning for 3 days".
2. Red-flag check passes; three adaptive questions (one skipped thanks to his antacid history); vitals; read-aloud confirmation where he corrects one line.
3. The case appears in Dr. Rao's queue with cited highlights. Ask-AI "any cardiac history?" → "Not available", so the doctor asks Shubham live; he answers at the booth.
4. The doctor dictates once (Hindi/English), edits the draft and signs.
5. The booth prints the bilingual prescription (QR → `/verify/...`); the phone simulator rings in Telugu: explanation → teach-back → reminder opt-in.
6. Fast-forward: a "day 2" reminder call → "taken".
7. A second fever-with-rash case at Kothapalli: the radar goes from 5 to 6 against a usual 3 (2.0×) → a live alert on `/gov/radar`; the officer marks it under review on `/gov/alerts`.

If an external service fails mid-demo, set that provider to `mock` in `.env`, restart, and continue.

## Repository layout

```
apps/web        Next.js 16 app: /booth (Dev) /doctor /rx /dev/phone (Abhinav) /gov /patient /verify (Garvit), /api/*
apps/worker     Socket.IO realtime server + cron jobs (radar, SLA, reminders)
packages/db         Prisma schema, migrations, seeds (Garvit)
packages/contracts  zod schemas, socket events, shared types (Garvit)
packages/providers  speech / LLM / telephony / OCR / device behind interfaces, with mocks + key helpers
packages/agents     LLM agents (one file + prompt per agent)
packages/clinical   red flags, question banks, specialty map, medicines (clinical content)
packages/domain     business logic: session machine, routing, calls, access, consent, radar, patient app
packages/i18n       UI strings (en / hi / te) and consent texts
config/             app.json, prescribing_rules.json
docs/               build plan, spec, team brief, per-person guides
tests/              cross-team hard-rule tests
```

Ownership and the build order: [`docs/buildplan.md`](docs/buildplan.md) and [`docs/guides/`](docs/guides/). The schema and contracts are owned by Garvit; ask before changing them.

> **To verify before any real use:** `config/prescribing_rules.json` (telemedicine prescribing limits per consult mode), the red-flag rules and question banks, and the Hindi/Telugu texts must be reviewed by a licensed doctor, a medical/legal reviewer and native speakers. Their `version` fields are marked `NOT-clinically-validated` / `TO-VERIFY`.

## Troubleshooting

| Problem | Fix |
|---|---|
| A feature says "key not set" | Expected without keys. Copy `.env.example` to `.env`, fill in the real key (never commit it), restart |
| `docker compose up` fails at build | `next build` must not need env vars: pages/routes that read the DB or env need `export const dynamic = 'force-dynamic'` |
| Docker build fails installing pnpm | The image needs Node ≥ 22.13 for pnpm 11 (`docker/Dockerfile` uses `node:22`) |
| `pnpm db:migrate` → `P1000 Authentication failed` | Another Postgres (e.g. a Windows `postgresql-x64-*` service) is on port 5432. Stop it (admin PowerShell: `Stop-Service postgresql-x64-17`) |
| Prisma error in Docker | `openssl` must be in the image and `prisma generate` must run before `next build` (both are in the Dockerfile) |
| pnpm warns that build scripts were ignored | pnpm 11 reads the allow-list from `allowBuilds:` in `pnpm-workspace.yaml`, not from `package.json` |
| Socket events not arriving | Check the worker is running, `PUBLIC_REALTIME_URL` (served by `/api/config`), `INTERNAL_SECRET`, and that the page joined the room. Test page: `/dev/realtime` in two tabs |
| No microphone at the booth | Use `localhost` or HTTPS; allow the mic in Chrome site settings |
| Audio won't autoplay | The first tap on the language screen unlocks audio; keep it in the flow |
| Telugu looks broken in print | Use the HTML print page (Noto fonts), not a PDF library |
| Times look off by ~30 s between host scripts and Docker | Docker Desktop's clock can drift; time-window queries tolerate small skew |
| `web`/`worker` stay "Created" and `migrate` shows "running" for minutes though its log ends with the seed line | Docker Desktop missed the container's exit. `docker compose rm -f -s migrate` then `docker compose up -d` (data is kept) |
| `pnpm smoke` says "demo data is fresh … count=6" | A previous run already used the radar case: `pnpm db:seed:demo`, then run again |
| Maps are blank | OpenStreetMap tiles need internet access |
