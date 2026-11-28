# Claude Code Guide: Garvit

**Scope:** repo foundation (structure, configs, DB, contracts, providers, auth, realtime, storage), **Docker setup that starts with no `.env` and no keys**, "key not set" handling, **initial commit**, access/consent services, government app (registry, booth monitor, disease radar), patient PWA, QR verify page, demo seed.

> **How to use:** save this file as `docs/guides/garvit.md` in the repo (after step G2) and tell Claude Code:
> *"Read `CLAUDE.md` and `docs/guides/garvit.md`. Do step G<n> only. Stop when done."*
> For G1 and G2 the repo is empty, so paste this guide into the chat or keep it in the folder before starting.

---

## Rules for the agent (read before every step)

1. **Never run `git add`, `git commit`, `git push`, `git merge`, `git rebase`, `git reset`, `git checkout -b`, or anything else that changes git state.** Read-only commands (`git status`, `git diff`, `git log`) are allowed. The human commits.
2. **Do exactly one step, then STOP.** At the end of each step, print the STOP block (see the template below) and wait for the user to reply `continue`.
3. Only edit files inside this guide's scope unless the step says otherwise. If another owner's file needs a change, **stop and ask**.
4. Keep every external service behind its provider interface, with a **working mock** (used only when `*_PROVIDER=mock`, e.g. tests and offline demos). The default is `auto`: real vendor if its key is set, otherwise "key not set".
5. **Never write a real key, token or password into any file.** Keys live only in `.env` (gitignored). Every new env var goes into `.env.example` (placeholder value), into `docker-compose.yml` (with a `${VAR:-default}`), and gets a safe default in code.
6. Follow the hard safety/privacy rules R1–R14 in `CLAUDE.md`.
7. TypeScript strict mode. No `any` unless commented why.
8. **Zero-key rule:** the app must start with `docker compose up` on a fresh clone with **no `.env`** and show the main screen. Features that need a missing key show **"key not set"** and must not break anything else.

**STOP template (print exactly this shape):**
```
🛑 STOP: Step G<n> complete.
Changed files: <list>
How to verify: <commands + what you should see>
Needs your decision: <anything, or "nothing">
Suggested commit message: <conventional commit, e.g. "feat(db): add prisma schema and seed">
I have NOT run any git commands that change the repo. Please review, commit and push, then reply "continue".
```

---

## Step G1: Root configuration files

**Goal:** create the root of the monorepo.

**Create these files:**

`package.json`
```json
{
  "name": "nuskha",
  "private": true,
  "packageManager": "pnpm@9.12.0",
  "scripts": {
    "dev": "pnpm --parallel --filter @nuskha/web --filter @nuskha/worker dev",
    "build": "pnpm -r build",
    "lint": "pnpm -r lint",
    "typecheck": "pnpm -r typecheck",
    "test": "vitest run",
    "db:up": "docker compose up -d db",
    "db:migrate": "pnpm --filter @nuskha/db migrate",
    "db:seed": "pnpm --filter @nuskha/db seed",
    "db:studio": "pnpm --filter @nuskha/db studio",
    "format": "prettier --write .",
    "up": "docker compose up --build",
    "down": "docker compose down"
  },
  "devDependencies": {
    "prettier": "^3.3.0",
    "tsx": "^4.19.0",
    "typescript": "^5.6.0",
    "vitest": "^2.1.0"
  },
  "pnpm": {
    "onlyBuiltDependencies": ["prisma", "@prisma/client", "@prisma/engines", "ffmpeg-static", "esbuild"]
  }
}
```
> Set `packageManager` to the pnpm version installed on this machine (`pnpm -v`). `onlyBuiltDependencies` allows the install scripts that Prisma and ffmpeg need (newer pnpm versions block them by default).

`pnpm-workspace.yaml`
```yaml
packages:
  - "apps/*"
  - "packages/*"
```

`tsconfig.base.json`
```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "resolveJsonModule": true,
    "isolatedModules": true,
    "noUncheckedIndexedAccess": true,
    "forceConsistentCasingInFileNames": true
  }
}
```

`docker-compose.yml` and `docker/Dockerfile` are created in **G2**, once the apps exist.

`.env.example`: **every** environment variable the project uses, with **placeholder values only**. Never put a real key in this file or anywhere else in the repo. The app must run without a `.env` at all: every variable here has a safe default in `docker-compose.yml` and in code. Placeholders that start with `your-` count as **not set**.
```bash
# ============================================================================
# Nuskha environment variables. Copy to .env ONLY if you want to change something.
# The app runs with NO .env at all (docker-compose.yml and the code have safe defaults).
# NEVER commit real keys. Values starting with "your-" are treated as NOT SET.
# ============================================================================

# --- Core ---
DATABASE_URL=postgresql://nuskha:nuskha@localhost:5432/nuskha   # inside docker: host is "db"
AUTH_SECRET=your-random-32-plus-character-secret                # dev fallback used if unset (warning logged)
APP_BASE_URL=http://localhost:3000
STORAGE_DIR=./storage                                           # inside docker: /repo/storage
DEMO_MODE=true                                                  # enables /dev/* (phone simulator, fast-forward) and DEMO_OTP

# --- Realtime (apps/worker) ---
REALTIME_PORT=4001
REALTIME_INTERNAL_URL=http://localhost:4001                     # server -> worker; inside docker: http://worker:4001
PUBLIC_REALTIME_URL=http://localhost:4001                       # browser -> worker (served at runtime via /api/config)
INTERNAL_SECRET=your-internal-secret                            # dev fallback used if unset

# --- Provider selection: auto | mock | <vendor> ---
# auto = use the first vendor whose key is set; if none is set, the feature shows "key not set".
# mock = fake responses for tests and offline demos.
STT_PROVIDER=auto            # auto | mock | sarvam | openai | elevenlabs
TTS_PROVIDER=auto            # auto | mock | sarvam | elevenlabs | openai
TRANSLATE_PROVIDER=auto      # auto | mock | sarvam | llm
LLM_PROVIDER=auto            # auto | mock | openai
OCR_PROVIDER=auto            # auto | mock | openai
TELEPHONY_PROVIDER=auto      # auto | simulator | exotel | twilio   (no key -> phone simulator)
DEVICE_PROVIDER=manual       # manual | mock

# --- OpenAI (AI agents, OCR, optional speech). Verify model names at platform.openai.com/docs/models ---
OPENAI_API_KEY=your-openai-api-key
LLM_MODEL_SMART=gpt-5
LLM_MODEL_FAST=gpt-5-mini
OPENAI_STT_MODEL=gpt-4o-transcribe
OPENAI_TTS_MODEL=gpt-4o-mini-tts
OPENAI_TTS_VOICE=alloy

# --- Sarvam (Indian-language speech + translation). Verify model IDs at docs.sarvam.ai ---
SARVAM_API_KEY=your-sarvam-api-key
SARVAM_STT_MODEL=saarika:v2.5
SARVAM_TTS_MODEL=bulbul:v3
SARVAM_TTS_SPEAKER=your-sarvam-speaker-name
SARVAM_TRANSLATE_MODEL=sarvam-translate:v1

# --- ElevenLabs (alternative voices). Verify model IDs at elevenlabs.io/docs ---
ELEVENLABS_API_KEY=your-elevenlabs-api-key
ELEVENLABS_TTS_MODEL=eleven_multilingual_v2
ELEVENLABS_STT_MODEL=scribe_v1
ELEVENLABS_VOICE_ID_HI=your-hindi-voice-id
ELEVENLABS_VOICE_ID_TE=your-telugu-voice-id

# --- Telephony (optional; without keys the phone simulator is used) ---
EXOTEL_SID=your-exotel-sid
EXOTEL_TOKEN=your-exotel-token
EXOTEL_CALLER_ID=your-exotel-caller-id
TWILIO_ACCOUNT_SID=your-twilio-account-sid
TWILIO_AUTH_TOKEN=your-twilio-auth-token
TWILIO_FROM_NUMBER=your-twilio-from-number

# --- Clinical and app config (safe defaults) ---
SLA_MINUTES=15
ACCESS_HOURS=24
ACCESS_GRACE_MINUTES=30
RADAR_WINDOW_DAYS=7
RADAR_RATIO_THRESHOLD=2.0
RADAR_K_MIN=5
DEMO_OTP=123456
STT_CONFIDENCE_THRESHOLD=0.7
MAX_QUESTIONS=12
HISTORY_SKIP_MONTHS=12
MISSED_DOSE_ALERT_N=3

# --- Mock-only ---
MOCK_STT_TEXT=I have chest burning for three days
```
> **Rule for every step after this:** whenever code reads a new environment variable, add it here (placeholder value), add a default for it in `docker-compose.yml`, and give it a safe default in code.

`.gitignore`
```
node_modules
.next
dist
.env
.env.*
!.env.example
storage/
*.log
.DS_Store
coverage
```

`.prettierrc`
```json
{ "singleQuote": true, "semi": true, "printWidth": 100, "trailingComma": "all" }
```

`CLAUDE.md` (rules every agent reads)
```markdown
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
```

`README.md`: project name, one-paragraph description, and a "Quick start" section:
```
docker compose up --build      # no .env and no keys needed
open http://localhost:3000
```
Plus a note: "Features that need an API key show 'key not set' until you copy `.env.example` to `.env` and fill in real keys. Never commit `.env`."

**Verify:** `pnpm -v` works; `git check-ignore .env` confirms `.env` is ignored; `.env.example` contains no real-looking keys.

🛑 **STOP** (use the template). Suggested commit message: `chore: root monorepo configuration`. *(Do not commit yet if you prefer a single initial commit after G2; the user decides.)*

---

## Step G2: Full folder and file structure (initial commit)

**Goal:** create every app and package folder with a minimal working skeleton, so each owner has a place to work. After this step, **Garvit makes the initial commit to `main` himself.**

**Target structure:**
```
nuskha/
  CLAUDE.md  README.md  package.json  pnpm-workspace.yaml  tsconfig.base.json
  docker-compose.yml  .env.example  .gitignore  .prettierrc  .dockerignore
  docker/Dockerfile
  docs/guides/            # garvit.md, dev.md, abhinav.md, overall.md (team copies the guides here)
  config/                 # prescribing_rules.json (Abhinav fills), app.json
  scripts/                # voice-ab.ts (Dev), smoke.ts (Garvit)
  apps/
    web/                  # Next.js (App Router, Tailwind)
      app/
        layout.tsx  page.tsx  globals.css
        login/page.tsx
        booth/page.tsx               # OWNER: Dev
        doctor/page.tsx              # OWNER: Abhinav
        gov/page.tsx                 # OWNER: Garvit
        patient/page.tsx             # OWNER: Garvit
        dev/phone/[patientId]/page.tsx   # OWNER: Abhinav (phone simulator)
        verify/[token]/page.tsx      # OWNER: Garvit
        api/
          health/route.ts
          auth/            # Garvit
          booth/           # Dev
          doctor/          # Abhinav
          telephony/       # Abhinav
          gov/             # Garvit
          patient/         # Garvit
          files/[...path]/route.ts   # Garvit
      lib/                 # auth.ts, db.ts, realtime.ts, storage.ts, audit.ts (Garvit)
      components/          # shared UI (Garvit); booth/, doctor/, gov/ subfolders by owner
      middleware.ts
      next.config.ts  package.json  tsconfig.json  postcss.config.mjs
    worker/                # Socket.IO server + cron jobs
      src/index.ts  src/socket.ts  src/jobs/   package.json  tsconfig.json
  packages/
    db/          prisma/schema.prisma  src/index.ts  src/seed.ts  package.json
    contracts/   src/index.ts (+ files in G4)  package.json
    providers/   src/{speech,llm,telephony,ocr,device}/  src/factory.ts  package.json
    agents/      src/  prompts/  package.json        # Dev + Abhinav add agents
    clinical/    data/  src/  package.json           # Dev (redflags, questions, specialty); Abhinav (medicines)
    domain/      src/  package.json                  # session machine (Dev), routing/calls/followup (Abhinav), access/consent/radar/audit (Garvit)
    i18n/        src/{en,hi,te}.json  src/index.ts  package.json
```

**Instructions:**
1. Create `apps/web` with create-next-app (TypeScript, Tailwind, App Router, ESLint, import alias `@/*`, pnpm). Name it `@nuskha/web` in its `package.json`. Add `"typecheck": "tsc --noEmit"`.
2. Every package `package.json` follows this pattern (internal TS packages, no build step):
```json
{
  "name": "@nuskha/contracts",
  "version": "0.0.0",
  "private": true,
  "type": "module",
  "main": "./src/index.ts",
  "types": "./src/index.ts",
  "exports": { ".": "./src/index.ts" },
  "scripts": { "typecheck": "tsc --noEmit" },
  "dependencies": { "zod": "^3.23.0" }
}
```
   Each package's `tsconfig.json`: `{ "extends": "../../tsconfig.base.json", "include": ["src"] }`.
3. `apps/web/next.config.ts`:
```ts
import type { NextConfig } from 'next';
const nextConfig: NextConfig = {
  transpilePackages: [
    '@nuskha/contracts', '@nuskha/providers', '@nuskha/agents',
    '@nuskha/clinical', '@nuskha/domain', '@nuskha/i18n', '@nuskha/db',
  ],
};
export default nextConfig;
```
4. Add workspace dependencies in `apps/web/package.json`: `"@nuskha/contracts": "workspace:*"` and the same for every package. Worker depends on `db`, `contracts`, `domain`, `providers`, `agents`.
5. `apps/worker/package.json` scripts: `"dev": "tsx watch src/index.ts"`, `"start": "tsx src/index.ts"`. Dependencies: `socket.io`, `node-cron`, `dotenv`.
6. Every placeholder page shows its owner and a "coming soon" message, for example:
```tsx
// apps/web/app/booth/page.tsx — OWNER: Dev
export default function BoothPage() {
  return <main className="p-8 text-2xl">Booth (coming soon)</main>;
}
```
7. `app/page.tsx`: a simple role picker linking to `/booth`, `/doctor`, `/gov`, `/patient`, `/dev/phone/demo`.
8. `app/api/health/route.ts` returns `{ ok: true }`.
9. Create `docs/guides/` with a README line: "Team guides live here: garvit.md, dev.md, abhinav.md, overall.md." Tell the user to copy the four guide files there before committing.
10. Run `pnpm install`, then `pnpm --filter @nuskha/web dev`. The role picker should load at http://localhost:3000.

11. **Key helpers** `packages/providers/src/keys.ts` (create now; the rest of providers comes in G4):
```ts
export const KEY_FEATURES: Record<string, string> = {
  OPENAI_API_KEY: 'AI assistant (summaries, questions, prescriptions), report reading, optional speech',
  SARVAM_API_KEY: 'Indian-language speech and translation',
  ELEVENLABS_API_KEY: 'Alternative natural voices',
  EXOTEL_TOKEN: 'Real phone calls (Exotel)',
  TWILIO_AUTH_TOKEN: 'Real phone calls (Twilio)',
};

export function isKeySet(name: string): boolean {
  const v = process.env[name]?.trim();
  return !!v && !/^(your[-_]|<|changeme|change-me|placeholder|xxx)/i.test(v);
}

export class KeyNotSetError extends Error {
  constructor(public keyName: string, public feature: string) {
    super(`${keyName} not set`);
  }
}

export function requireKey(name: string, feature: string): string {
  if (!isKeySet(name)) throw new KeyNotSetError(name, feature);
  return process.env[name]!.trim();
}

/** Status for the UI. Booleans only, never key values. */
export function keyStatus() {
  return Object.entries(KEY_FEATURES).map(([key, feature]) => ({ key, feature, set: isKeySet(key) }));
}
```
   Export them from `packages/providers/src/index.ts`.

12. **Status and runtime config endpoints** (both `export const dynamic = 'force-dynamic'`):
   - `GET /api/status` returns `{ keys: keyStatus(), database: 'connected' | 'not connected' | 'not configured', demoMode }`. The database check arrives in G3; for now return `'not configured'`. **Never return key values.**
   - `GET /api/config` returns `{ realtimeUrl: process.env.PUBLIC_REALTIME_URL ?? 'http://localhost:4001', demoMode: process.env.DEMO_MODE !== 'false' }`. The browser reads the realtime URL at runtime, so nothing is baked into the build.

13. **Main screen** `app/page.tsx` (public, `force-dynamic`): the title "Nuskha", role cards (Booth, Doctor, Government, Patient, Phone simulator), and a **System status** panel from `/api/status`:
   - one chip per key: ✅ "set" or 🔑 **"key not set"** + the feature it enables;
   - the database state.

   The page must render even if the status call fails (show "status unavailable"). Also create the shared component `components/KeyNotSet.tsx`:
```tsx
export function KeyNotSet({ keyName, feature }: { keyName: string; feature: string }) {
  return (
    <div role="status" className="rounded-lg border border-amber-400 bg-amber-50 p-3 text-amber-900">
      🔑 <b>{keyName}</b> key not set: {feature} is unavailable. Add it to <code>.env</code> and restart.
    </div>
  );
}
```

14. **Docker.** `docker/Dockerfile`:
```dockerfile
FROM node:20-bookworm-slim AS app
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*
RUN corepack enable
WORKDIR /repo
COPY . .
RUN pnpm install --frozen-lockfile
# Prisma client generation is added in G3, once the schema exists:
# RUN pnpm --filter @nuskha/db exec prisma generate
RUN pnpm --filter @nuskha/web build
ENV NODE_ENV=production
```
   `.dockerignore`:
```
node_modules
**/node_modules
.next
**/.next
.env
.env.*
!.env.example
storage
.git
```
   `docker-compose.yml`: the full stack. **No `env_file`**: every variable uses `${VAR:-default}`, so it works with or without a `.env`. Compose reads `.env` automatically if it exists.
```yaml
name: nuskha

x-app-env: &app-env
  NODE_ENV: production
  DATABASE_URL: postgresql://nuskha:nuskha@db:5432/nuskha
  AUTH_SECRET: ${AUTH_SECRET:-dev-only-insecure-secret-change-me-000000}
  APP_BASE_URL: ${APP_BASE_URL:-http://localhost:3000}
  STORAGE_DIR: /repo/storage
  DEMO_MODE: ${DEMO_MODE:-true}
  REALTIME_PORT: 4001
  REALTIME_INTERNAL_URL: http://worker:4001
  PUBLIC_REALTIME_URL: ${PUBLIC_REALTIME_URL:-http://localhost:4001}
  INTERNAL_SECRET: ${INTERNAL_SECRET:-dev-only-internal-secret}
  STT_PROVIDER: ${STT_PROVIDER:-auto}
  TTS_PROVIDER: ${TTS_PROVIDER:-auto}
  TRANSLATE_PROVIDER: ${TRANSLATE_PROVIDER:-auto}
  LLM_PROVIDER: ${LLM_PROVIDER:-auto}
  OCR_PROVIDER: ${OCR_PROVIDER:-auto}
  TELEPHONY_PROVIDER: ${TELEPHONY_PROVIDER:-auto}
  DEVICE_PROVIDER: ${DEVICE_PROVIDER:-manual}
  OPENAI_API_KEY: ${OPENAI_API_KEY:-}
  LLM_MODEL_SMART: ${LLM_MODEL_SMART:-gpt-5}
  LLM_MODEL_FAST: ${LLM_MODEL_FAST:-gpt-5-mini}
  OPENAI_STT_MODEL: ${OPENAI_STT_MODEL:-gpt-4o-transcribe}
  OPENAI_TTS_MODEL: ${OPENAI_TTS_MODEL:-gpt-4o-mini-tts}
  OPENAI_TTS_VOICE: ${OPENAI_TTS_VOICE:-alloy}
  SARVAM_API_KEY: ${SARVAM_API_KEY:-}
  SARVAM_STT_MODEL: ${SARVAM_STT_MODEL:-saarika:v2.5}
  SARVAM_TTS_MODEL: ${SARVAM_TTS_MODEL:-bulbul:v3}
  SARVAM_TTS_SPEAKER: ${SARVAM_TTS_SPEAKER:-}
  SARVAM_TRANSLATE_MODEL: ${SARVAM_TRANSLATE_MODEL:-sarvam-translate:v1}
  ELEVENLABS_API_KEY: ${ELEVENLABS_API_KEY:-}
  ELEVENLABS_TTS_MODEL: ${ELEVENLABS_TTS_MODEL:-eleven_multilingual_v2}
  ELEVENLABS_STT_MODEL: ${ELEVENLABS_STT_MODEL:-scribe_v1}
  ELEVENLABS_VOICE_ID_HI: ${ELEVENLABS_VOICE_ID_HI:-}
  ELEVENLABS_VOICE_ID_TE: ${ELEVENLABS_VOICE_ID_TE:-}
  EXOTEL_SID: ${EXOTEL_SID:-}
  EXOTEL_TOKEN: ${EXOTEL_TOKEN:-}
  EXOTEL_CALLER_ID: ${EXOTEL_CALLER_ID:-}
  TWILIO_ACCOUNT_SID: ${TWILIO_ACCOUNT_SID:-}
  TWILIO_AUTH_TOKEN: ${TWILIO_AUTH_TOKEN:-}
  TWILIO_FROM_NUMBER: ${TWILIO_FROM_NUMBER:-}
  SLA_MINUTES: ${SLA_MINUTES:-15}
  ACCESS_HOURS: ${ACCESS_HOURS:-24}
  ACCESS_GRACE_MINUTES: ${ACCESS_GRACE_MINUTES:-30}
  RADAR_WINDOW_DAYS: ${RADAR_WINDOW_DAYS:-7}
  RADAR_RATIO_THRESHOLD: ${RADAR_RATIO_THRESHOLD:-2.0}
  RADAR_K_MIN: ${RADAR_K_MIN:-5}
  DEMO_OTP: ${DEMO_OTP:-123456}
  STT_CONFIDENCE_THRESHOLD: ${STT_CONFIDENCE_THRESHOLD:-0.7}
  MAX_QUESTIONS: ${MAX_QUESTIONS:-12}
  HISTORY_SKIP_MONTHS: ${HISTORY_SKIP_MONTHS:-12}
  MISSED_DOSE_ALERT_N: ${MISSED_DOSE_ALERT_N:-3}
  MOCK_STT_TEXT: ${MOCK_STT_TEXT:-I have chest burning for three days}

services:
  db:
    image: postgres:16
    environment:
      POSTGRES_USER: nuskha
      POSTGRES_PASSWORD: nuskha
      POSTGRES_DB: nuskha
    ports: ["5432:5432"]
    volumes: [nuskha_pg:/var/lib/postgresql/data]
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U nuskha -d nuskha"]
      interval: 3s
      timeout: 3s
      retries: 30

  migrate:
    build: { context: ., dockerfile: docker/Dockerfile }
    command: ["pnpm", "--filter", "@nuskha/db", "run", "deploy-and-seed"]
    environment: *app-env
    depends_on:
      db: { condition: service_healthy }

  web:
    build: { context: ., dockerfile: docker/Dockerfile }
    command: ["pnpm", "--filter", "@nuskha/web", "start"]
    environment: *app-env
    ports: ["3000:3000"]
    volumes: [nuskha_storage:/repo/storage]
    depends_on:
      migrate: { condition: service_completed_successfully }

  worker:
    build: { context: ., dockerfile: docker/Dockerfile }
    command: ["pnpm", "--filter", "@nuskha/worker", "start"]
    environment: *app-env
    ports: ["4001:4001"]
    volumes: [nuskha_storage:/repo/storage]
    depends_on:
      migrate: { condition: service_completed_successfully }

volumes:
  nuskha_pg: {}
  nuskha_storage: {}
```
   For now (before G3), `packages/db/package.json` has a placeholder script `"deploy-and-seed": "node -e \"console.log('no schema yet')\""` so the `migrate` service exits successfully. `apps/web` `start` script: `next start -p 3000 -H 0.0.0.0`.

15. Make sure `pnpm-lock.yaml` exists and is **not** gitignored, so Garvit includes it in the initial commit (the Dockerfile uses `--frozen-lockfile`). Do not commit it yourself.

**Verify:**
- `pnpm install` succeeds, `pnpm typecheck` passes, and `pnpm --filter @nuskha/web build` succeeds **with no env vars set**.
- **Zero-key test:** in a fresh clone with **no `.env`**, run `docker compose up --build`. http://localhost:3000 shows the main screen with every key chip reading "key not set", and `/api/health` returns `{ ok: true }`.

🛑 **STOP.** Tell the user explicitly:
```
This is the INITIAL COMMIT step. Garvit should:
1. Copy buildplan.md and the four guides into docs/ and docs/guides/.
2. git add -A && git commit -m "chore: initial repo structure" && git push origin main
(I will not run these commands.)
3. Tell Dev and Abhinav the structure is on main (they still wait for G4 before coding).
```

---

## Step G3: Database schema, client and seed

**Goal:** the full Prisma schema, migration, client export and demo seed data.

**Install:** in `packages/db`: `prisma`, `@prisma/client`, `bcryptjs`, `tsx`. Scripts:
```json
"scripts": {
  "migrate": "prisma migrate dev",
  "deploy": "prisma migrate deploy",
  "generate": "prisma generate",
  "seed": "tsx src/seed.ts",
  "seed:if-empty": "tsx src/seed.ts --if-empty",
  "deploy-and-seed": "prisma migrate deploy && tsx src/seed.ts --if-empty",
  "studio": "prisma studio",
  "typecheck": "tsc --noEmit"
}
```
- Replace G2's placeholder `deploy-and-seed` script with the real one above.
- In `docker/Dockerfile`, uncomment `RUN pnpm --filter @nuskha/db exec prisma generate` (it must come **before** the web build).
- Commit the generated `prisma/migrations/` folder; `migrate deploy` in Docker needs it.
- `/api/status` now checks the database with `prisma.$queryRaw\`SELECT 1\`` inside try/catch and reports `connected` or `not connected`. It never throws.

**`packages/db/prisma/schema.prisma`** (PostgreSQL is required because of list fields):
```prisma
generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}

enum Role { OPERATOR DOCTOR GOV_ADMIN SURVEILLANCE_OFFICER }
enum Sex { MALE FEMALE OTHER }
enum SessionState {
  IDLE LANGUAGE_SELECT CONSENT IDENTIFY CHIEF_COMPLAINT REDFLAG_CHECK ADAPTIVE_QUESTIONS
  VITALS REPORT_UPLOAD CONFIRMATION CASE_SUBMITTED WAITING_FOR_DOCTOR LIVE_CONSULT
  RX_READY FOLLOWUP_OPT_IN END EMERGENCY
}
enum Speaker { PATIENT AI OPERATOR DOCTOR }
enum HistoryType { CONDITION MEDICATION ALLERGY SURGERY HABIT FAMILY }
enum HistoryStatus { ACTIVE PAST UNKNOWN }
enum DataSource { PATIENT_STATEMENT REPORT DOCTOR }
enum SiteType { AAM JAN_AUSHADHI ANGANWADI OTHER }
enum BoothStatus { ONLINE OFFLINE MAINTENANCE }
enum Urgency { EMERGENCY PRIORITY ROUTINE }
enum CaseStatus {
  SUBMITTED ROUTED ASSIGNED IN_REVIEW LIVE_CONSULT RX_DRAFTED SIGNED DELIVERED CLOSED
  REASSIGNED ESCALATED PATIENT_LEFT
}
enum ConsultMode { ASYNC LIVE_AUDIO VIDEO }
enum ConsentType { DATA SHARE_DOCTOR CALLS RADAR VIDEO }
enum CaptureMethod { VOICE BUTTON THUMB }
enum CallType { RX_EXPLAIN REMINDER CHECKIN DOCTOR_QUESTION CONSENT }
enum CallStatus { QUEUED RINGING ANSWERED NO_ANSWER FAILED COMPLETED }
enum AlertStatus { NEW UNDER_REVIEW CONFIRMED DISMISSED }
enum RxStatus { DRAFT SIGNED }
enum ReportType { LAB PRESCRIPTION IMAGING DISCHARGE OTHER }
enum AppointmentMode { BOOTH HOME_VIDEO }

model User {
  id           String   @id @default(cuid())
  email        String   @unique
  name         String
  passwordHash String
  role         Role
  doctorId     String?  @unique
  doctor       Doctor?  @relation(fields: [doctorId], references: [id])
  boothId      String?
  createdAt    DateTime @default(now())
}

model Patient {
  id                String               @id @default(cuid())
  abhaId            String?
  name              String
  age               Int
  sex               Sex
  phone             String
  preferredLanguage String               @default("hi-IN")
  village           String?
  district          String
  state             String
  createdAt         DateTime             @default(now())
  history           MedicalHistoryItem[]
  sessions          BoothSession[]
  cases             Case[]
  consents          Consent[]
  followUps         FollowUpPlan[]
  calls             CallLog[]
  appointments      Appointment[]
  reports           ReportDoc[]
  @@index([phone])
}

model MedicalHistoryItem {
  id                 String        @id @default(cuid())
  patientId          String
  patient            Patient       @relation(fields: [patientId], references: [id])
  type               HistoryType
  value              String
  status             HistoryStatus @default(UNKNOWN)
  source             DataSource
  sourceRef          String?
  confirmedByPatient Boolean       @default(false)
  recordedAt         DateTime      @default(now())
}

model Booth {
  id           String         @id @default(cuid())
  name         String
  siteType     SiteType
  state        String
  district     String
  block        String?
  villageCode  String?
  lat          Float
  lng          Float
  status       BoothStatus    @default(ONLINE)
  sessions     BoothSession[]
  appointments Appointment[]
}

model BoothSession {
  id         String       @id @default(cuid())
  boothId    String
  booth      Booth        @relation(fields: [boothId], references: [id])
  patientId  String?
  patient    Patient?     @relation(fields: [patientId], references: [id])
  operatorId String?
  language   String?
  state      SessionState @default(IDLE)
  emergency  Boolean      @default(false)
  context    Json         @default("{}")
  startedAt  DateTime     @default(now())
  endedAt    DateTime?
  utterances Utterance[]
  vitals     Vitals[]
  reports    ReportDoc[]
  consents   Consent[]
  case       Case?
}

model Utterance {
  id            String       @id @default(cuid())
  sessionId     String
  session       BoothSession @relation(fields: [sessionId], references: [id])
  speaker       Speaker
  language      String
  audioUrl      String?
  textOriginal  String
  textEn        String?
  sttConfidence Float?
  createdAt     DateTime     @default(now())
}

model Vitals {
  id         String       @id @default(cuid())
  sessionId  String
  session    BoothSession @relation(fields: [sessionId], references: [id])
  bpSys      Int?
  bpDia      Int?
  pulse      Int?
  spo2       Int?
  tempC      Float?
  weightKg   Float?
  source     String       @default("MANUAL")
  capturedAt DateTime     @default(now())
}

model ReportDoc {
  id         String        @id @default(cuid())
  sessionId  String?
  session    BoothSession? @relation(fields: [sessionId], references: [id])
  patientId  String
  patient    Patient       @relation(fields: [patientId], references: [id])
  fileUrl    String
  docType    ReportType    @default(OTHER)
  ocrText    String?
  aiSummary  Json?
  reportDate DateTime?
  uploadedAt DateTime      @default(now())
}

model Case {
  id                     String        @id @default(cuid())
  sessionId              String        @unique
  session                BoothSession  @relation(fields: [sessionId], references: [id])
  patientId              String
  patient                Patient       @relation(fields: [patientId], references: [id])
  chiefComplaintEn       String
  chiefComplaintOriginal String
  symptomJson            Json
  package                Json?
  considerations         Json?
  specialtyRequired      String        @default("General Medicine")
  urgency                Urgency       @default(ROUTINE)
  status                 CaseStatus    @default(SUBMITTED)
  assignedDoctorId       String?
  assignedDoctor         Doctor?       @relation(fields: [assignedDoctorId], references: [id])
  consultMode            ConsultMode   @default(ASYNC)
  isFirstConsult         Boolean       @default(true)
  slaDueAt               DateTime?
  assignedAt             DateTime?
  openedAt               DateTime?
  closedAt               DateTime?
  createdAt              DateTime      @default(now())
  qas                    CaseQA[]
  prescription           Prescription?
  accessGrants           AccessGrant[]
}

model CaseQA {
  id           String    @id @default(cuid())
  caseId       String
  case         Case      @relation(fields: [caseId], references: [id])
  question     String
  questionLang String
  questionEn   String?
  answeredBy   String?
  answer       String?
  answerEn     String?
  available    Boolean?
  citations    Json?
  createdAt    DateTime  @default(now())
  answeredAt   DateTime?
}

model Doctor {
  id                 String         @id @default(cuid())
  name               String
  qualification      String
  registrationNumber String
  council            String
  specialties        String[]
  languages          String[]
  verified           Boolean        @default(false)
  available          Boolean        @default(false)
  onCall             Boolean        @default(false)
  maxQueue           Int            @default(5)
  phone              String?
  signatureUrl       String?
  voiceCloneConsent  Boolean        @default(false)
  voiceId            String?
  user               User?
  cases              Case[]
  prescriptions      Prescription[]
  accessGrants       AccessGrant[]
}

model Prescription {
  id                   String             @id @default(cuid())
  caseId               String             @unique
  case                 Case               @relation(fields: [caseId], references: [id])
  doctorId             String
  doctor               Doctor             @relation(fields: [doctorId], references: [id])
  status               RxStatus           @default(DRAFT)
  provisionalDiagnosis String?
  adviceEn             String?
  advicePatient        String?
  followUpDays         Int?
  dangerSigns          Json?
  dangerSignsPatient   Json?
  callScript           Json?
  dictationAudioUrl    String?
  dictationText        String?
  signedAt             DateTime?
  qrToken              String             @unique @default(cuid())
  createdAt            DateTime           @default(now())
  items                PrescriptionItem[]
  followUps            FollowUpPlan[]
}

model PrescriptionItem {
  id                  String       @id @default(cuid())
  prescriptionId      String
  prescription        Prescription @relation(fields: [prescriptionId], references: [id])
  medicineGeneric     String
  medicineBrand       String?
  strength            String?
  form                String?
  dose                String
  frequency           String
  timing              String
  durationDays        Int
  instructionsEn      String?
  instructionsPatient String?
  allowedAlternatives String[]
  category            String?
  confirmedByDoctor   Boolean      @default(false)
}

model Consent {
  id          String        @id @default(cuid())
  patientId   String?
  patient     Patient?      @relation(fields: [patientId], references: [id])
  sessionId   String?
  session     BoothSession? @relation(fields: [sessionId], references: [id])
  type        ConsentType
  granted     Boolean
  language    String
  textVersion String
  capturedVia CaptureMethod
  createdAt   DateTime      @default(now())
}

model AccessGrant {
  id        String    @id @default(cuid())
  caseId    String
  case      Case      @relation(fields: [caseId], references: [id])
  doctorId  String
  doctor    Doctor    @relation(fields: [doctorId], references: [id])
  grantedAt DateTime  @default(now())
  expiresAt DateTime
  revokedAt DateTime?
  reason    String?
}

model FollowUpPlan {
  id             String       @id @default(cuid())
  patientId      String
  patient        Patient      @relation(fields: [patientId], references: [id])
  prescriptionId String
  prescription   Prescription @relation(fields: [prescriptionId], references: [id])
  optedIn        Boolean      @default(false)
  active         Boolean      @default(true)
  quietStart     String       @default("21:30")
  quietEnd       String       @default("07:00")
  checkinDays    Int[]
  createdAt      DateTime     @default(now())
  reminders      Reminder[]
}

model Reminder {
  id           String       @id @default(cuid())
  planId       String
  plan         FollowUpPlan @relation(fields: [planId], references: [id])
  medicineName String
  dueAt        DateTime
  status       String       @default("PENDING")
  attempts     Int          @default(0)
  callId       String?
}

model CallLog {
  id        String     @id @default(cuid())
  patientId String
  patient   Patient    @relation(fields: [patientId], references: [id])
  type      CallType
  language  String
  status    CallStatus @default(QUEUED)
  script    Json
  stepIndex Int        @default(0)
  responses Json       @default("[]")
  relatedId String?
  attempts  Int        @default(0)
  createdAt DateTime   @default(now())
  startedAt DateTime?
  endedAt   DateTime?
}

model Appointment {
  id        String          @id @default(cuid())
  patientId String
  patient   Patient         @relation(fields: [patientId], references: [id])
  boothId   String?
  booth     Booth?          @relation(fields: [boothId], references: [id])
  specialty String
  slotStart DateTime
  mode      AppointmentMode
  status    String          @default("BOOKED")
}

model RadarEvent {
  id          String   @id @default(cuid())
  state       String
  district    String
  block       String?
  villageCode String?
  cluster     String
  ageBand     String
  sex         Sex
  week        String
  createdAt   DateTime @default(now())
  @@index([district, cluster, createdAt])
}

model RadarAlert {
  id         String      @id @default(cuid())
  district   String
  areaCode   String
  cluster    String
  windowDays Int
  observed   Int
  baseline   Float
  ratio      Float
  status     AlertStatus @default(NEW)
  reviewedBy String?
  notes      String?
  createdAt  DateTime    @default(now())
}

model AuditLog {
  id        String   @id @default(cuid())
  actorType String
  actorId   String?
  action    String
  entity    String
  entityId  String?
  meta      Json?
  createdAt DateTime @default(now())
}
```
> `RadarEvent` deliberately has **no** patient link (R13).

**`packages/db/src/index.ts`**
```ts
import { PrismaClient } from '@prisma/client';
const g = globalThis as unknown as { prisma?: PrismaClient };
export const prisma = g.prisma ?? new PrismaClient();
if (process.env.NODE_ENV !== 'production') g.prisma = prisma;
export * from '@prisma/client';
```

**`packages/db/src/seed.ts`** must create:
- **Booths:** "AAM Kothapalli" (Telangana, Nalgonda, block "Kothapalli", lat 17.05, lng 79.27, AAM) and "Jan Aushadhi Kendra Nalgonda" (JAN_AUSHADHI, lat 17.06, lng 79.27).
- **Doctors:**
  - Dr. A. Rao: MBBS, MD (General Medicine), reg `TSMC/12345`, council "Telangana State Medical Council", specialties `["General Medicine"]`, languages `["te-IN","en-IN","hi-IN"]`, verified, available.
  - Dr. S. Mehta: MBBS, DM (Cardiology), reg `DMC/67890`, "Delhi Medical Council", `["Cardiology"]`, `["hi-IN","en-IN"]`, verified, available, onCall true.
  - Dr. K. Iyer: Orthopaedics, `["ta-IN","en-IN"]`, verified, **not** available.
- **Users** (password `demo1234`, bcrypt): `operator@nuskha.dev` (OPERATOR, boothId = Kothapalli), `dr.rao@nuskha.dev`, `dr.mehta@nuskha.dev`, `dr.iyer@nuskha.dev` (DOCTOR, linked), `gov@nuskha.dev` (GOV_ADMIN), `dso@nuskha.dev` (SURVEILLANCE_OFFICER).
- **Patient** "Shubham Reddy", 45, MALE, phone `9000000001`, `te-IN`, village Kothapalli, district Nalgonda, state Telangana. History: `MEDICATION` "Antacid (occasional)", status ACTIVE, source PATIENT_STATEMENT, confirmed, recordedAt 2025-08-01.
- **Patient** "Lakshmi Devi", 62, FEMALE, `9000000002`, `te-IN`. History: CONDITION "Hypertension", ACTIVE.
- **Radar warm-up:** 5 `RadarEvent` with cluster `FEVER_RASH`, district Nalgonda, block Kothapalli, spread over the last 5 days, plus ~3 per week of `FEVER_RASH` in the 4 earlier weeks as baseline (so a 6th case triggers an alert in G8).
- Make the seed **idempotent**: delete in dependency order first, or upsert.
- With `--if-empty`, the seed does nothing if any `Booth` row already exists. Docker runs this on every `docker compose up`, so restarts keep your data.

**Run (local):** `pnpm db:up`, then `pnpm db:migrate --name init`, then `pnpm db:seed`. No `.env` is needed: code falls back to `postgresql://nuskha:nuskha@localhost:5432/nuskha`. Add this fallback in `packages/db/src/index.ts` by setting `process.env.DATABASE_URL ??= '...'` before creating the client.

**Verify:**
- `pnpm db:studio` shows the seeded rows.
- **Zero-key test:** in a fresh clone with no `.env`, `docker compose up --build` migrates, seeds and serves the main screen, with the database chip reading "connected" and every key reading "key not set".

🛑 **STOP.** Suggested commit message: `feat(db): prisma schema, migration and demo seed`.

---

## Step G4: Contracts, provider interfaces, mocks, LLM provider, routing stub

**Goal:** everything Dev and Abhinav need to start in parallel. **After this step: 🔔 SYNC 1.** Garvit pushes; Dev and Abhinav pull and branch.

### 4.1 `packages/contracts/src/` (zod + types)

`language.ts`
```ts
export const LANGS = ['hi-IN', 'te-IN', 'en-IN', 'ta-IN'] as const;
export type LangCode = (typeof LANGS)[number];
export const LANG_NAMES: Record<LangCode, string> = {
  'hi-IN': 'हिन्दी', 'te-IN': 'తెలుగు', 'en-IN': 'English', 'ta-IN': 'தமிழ்',
};
```

`citation.ts`
```ts
import { z } from 'zod';
export const CitationSchema = z.object({
  kind: z.enum(['patient_statement', 'report', 'vitals', 'history']),
  ref: z.string(),   // utterance id | report id | vitals id | history id
  label: z.string(), // e.g. "Patient said at 10:42"
});
export type Citation = z.infer<typeof CitationSchema>;
export const FactSchema = z.object({ text: z.string(), citations: z.array(CitationSchema).min(1) });
export type Fact = z.infer<typeof FactSchema>;
```

`symptom.ts`
```ts
import { z } from 'zod';
export const SymptomSchema = z.object({
  name: z.string(),
  site: z.string().nullish(),
  duration: z.string().nullish(),
  severity: z.enum(['mild', 'moderate', 'severe']).nullish(),
  onset: z.string().nullish(),
  pattern: z.string().nullish(),
});
export const SymptomJsonSchema = z.object({
  symptoms: z.array(SymptomSchema),
  associated: z.array(z.string()),
  negatives: z.array(z.string()),
});
export type SymptomJson = z.infer<typeof SymptomJsonSchema>;
```

`case.ts`
```ts
import { z } from 'zod';
import { CitationSchema, FactSchema } from './citation';
export const HighlightSchema = z.object({
  severity: z.enum(['CRITICAL', 'IMPORTANT', 'INFO']),
  text: z.string(),
  citations: z.array(CitationSchema).min(1),
});
export const CasePackageSchema = z.object({
  oneLine: z.string(),
  highlights: z.array(HighlightSchema),
  sections: z.object({
    symptoms: z.array(FactSchema),
    history: z.array(FactSchema),
    medicines: z.array(FactSchema),
    allergies: z.array(FactSchema),
    vitals: z.array(FactSchema),
    reports: z.array(FactSchema),
  }),
  specialty: z.object({ name: z.string(), confidence: z.number().min(0).max(1) }),
});
export type CasePackage = z.infer<typeof CasePackageSchema>;

// Doctor-only (R3). Never include in booth/patient/telephony payloads.
export const ConsiderationSchema = z.object({ category: z.string(), rationale: z.string() });
export const DoctorOnlyConsiderationsSchema = z.object({
  label: z.literal('AI-generated considerations, not a diagnosis'),
  items: z.array(ConsiderationSchema),
});
export type DoctorOnlyConsiderations = z.infer<typeof DoctorOnlyConsiderationsSchema>;
```

`prescription.ts`
```ts
import { z } from 'zod';
export const RxItemDraftSchema = z.object({
  medicineGeneric: z.string(),
  medicineBrand: z.string().nullish(),
  strength: z.string().nullish(),
  form: z.string().nullish(),
  dose: z.string(),
  frequency: z.string(),           // "1-0-1"
  timing: z.enum(['BEFORE_FOOD', 'AFTER_FOOD', 'ANY']),
  durationDays: z.number().int().positive(),
  instructionsEn: z.string().nullish(),
  allowedAlternatives: z.array(z.string()).default([]),
  unclear: z.boolean().default(false),   // structurer flags unclear names/doses
});
export const RxDraftSchema = z.object({
  provisionalDiagnosis: z.string().nullish(),
  items: z.array(RxItemDraftSchema),
  adviceEn: z.string().nullish(),
  followUpDays: z.number().int().nullish(),
  dangerSigns: z.array(z.string()).default([]),
});
export type RxDraft = z.infer<typeof RxDraftSchema>;
```

`socket.ts`
```ts
export const ROOMS = {
  booth: (sessionId: string) => `booth:${sessionId}`,
  doctor: (doctorId: string) => `doctor:${doctorId}`,
  phone: (patientId: string) => `phone:${patientId}`,
  gov: 'gov',
} as const;

export type SocketEvents = {
  'case:new': { caseId: string; urgency: 'EMERGENCY' | 'PRIORITY' | 'ROUTINE' };
  'case:sla_nudge': { caseId: string; minutesLeft: number };
  'booth:wait_estimate': { minutes: number };
  'doctor:question': { qaId: string; text: string; audioUrl: string };
  'patient:answer': { qaId: string; answer: string; answerEn: string };
  'rx:ready': { prescriptionId: string; printUrl: string };
  'call:incoming': { callId: string };
  'radar:alert': { alertId: string; district: string; cluster: string };
};
export type SocketEventName = keyof SocketEvents;
```

`api.ts`
```ts
import type { LangCode } from './language';
export type UtteranceResponse = {
  transcript: string;
  replyText: string;
  replyAudioUrl: string;
  state: string;
  readBack?: { text: string; field: string };
  emergency?: boolean;
};
export type BoothLang = LangCode;
```

`index.ts` re-exports everything.

### 4.2 `packages/providers/src/` (interfaces + mocks + factory)

`speech/types.ts`
```ts
import type { LangCode } from '@nuskha/contracts';
export interface SttResult { text: string; language: LangCode; confidence: number }
export interface SpeechToText {
  stt(audio: Buffer, opts: { language?: LangCode; mimeType: string }): Promise<SttResult>;
}
export interface TextToSpeech {
  tts(text: string, opts: { language: LangCode; voice?: string }): Promise<{ audio: Buffer; mimeType: string }>;
}
export interface Translator {
  translate(text: string, opts: { from: LangCode; to: LangCode }): Promise<string>;
}
```

`speech/mock.ts`: STT returns text from a fixture map keyed by audio byte length, or `process.env.MOCK_STT_TEXT`, defaulting to "I have chest burning for three days" with confidence 0.95. TTS returns a short silent WAV buffer (generate a 0.3 s 16 kHz silent WAV header + zeros). Translate returns `[<to>] <text>` so mock mode is visibly working.

`llm/types.ts`
```ts
import type { z } from 'zod';
export interface LlmJsonArgs<T> {
  tier: 'smart' | 'fast';
  system: string;
  user: string;
  schema: z.ZodType<T>;
  maxTokens?: number;
}
export interface LlmProvider { json<T>(args: LlmJsonArgs<T>): Promise<T> }
```

`llm/openai.ts` (real; Garvit owns). Uses the official `openai` npm SDK. **Verify current model names and parameters at platform.openai.com/docs.** Model IDs come from env (`LLM_MODEL_SMART`, `LLM_MODEL_FAST`).
```ts
import OpenAI from 'openai';
import type { LlmJsonArgs, LlmProvider } from './types';
import { requireKey } from '../keys';

let cached: OpenAI | null = null;
function client() {
  // Created lazily so a missing key never crashes startup; requireKey throws KeyNotSetError at call time.
  const apiKey = requireKey('OPENAI_API_KEY', 'AI assistant');
  if (!cached) cached = new OpenAI({ apiKey });
  return cached;
}

export const openaiLlm: LlmProvider = {
  async json<T>({ tier, system, user, schema, maxTokens }: LlmJsonArgs<T>): Promise<T> {
    const model = tier === 'smart'
      ? process.env.LLM_MODEL_SMART || 'gpt-5'
      : process.env.LLM_MODEL_FAST || 'gpt-5-mini';
    let lastErr: unknown;
    for (let attempt = 0; attempt < 2; attempt++) {
      const res = await client().chat.completions.create({
        model,
        max_completion_tokens: maxTokens ?? 4000,   // reasoning models also spend tokens on thinking
        response_format: { type: 'json_object' },  // JSON mode: the word "JSON" must appear in the messages
        messages: [
          { role: 'system', content: `${system}\n\nRespond with ONE JSON object only. No markdown, no commentary.` },
          { role: 'user', content: attempt === 0 ? user : `${user}\n\nYour previous output did not match the JSON schema. Try again.` },
        ],
      });
      const text = res.choices[0]?.message?.content ?? '';
      try {
        return schema.parse(JSON.parse(text));
      } catch (e) {
        lastErr = e;
      }
    }
    throw new Error(`LLM JSON parse failed: ${String(lastErr)}`);
  },
};
```
Also create `speech/llm-translate.ts`, a `Translator` that calls `providers.llm().json(...)` with `#agent:translate` and returns `{ text }`. It's registered as translate provider `llm`.

`llm/mock.ts`: returns canned outputs by a `system` prompt tag. Every agent prompt starts with a tag line like `#agent:intake`; the mock reads it and returns a fixture from `llm/fixtures/<agent>.json`, validated with the schema. Create placeholder fixtures for: `intake`, `redflag`, `question-planner`, `report-summary`, `case-summary`, `cross-question`, `rx-structurer`, `patient-explainer`, `followup`, `teachback`, `radar-mapper`. Dev and Abhinav will refine their fixtures.

`telephony/types.ts`
```ts
export interface CallSegment { text: string; audioUrl: string }
export interface Gather { kind: 'speech' | 'dtmf' | 'both'; prompt?: CallSegment; timeoutSec?: number }
export interface TelephonyProvider {
  placeCall(args: { callId: string; patientId: string; to: string; language: string }): Promise<void>;
}
```
`telephony/mock.ts`: `placeCall` emits `call:incoming` to room `phone:<patientId>` via the realtime emit helper (import the helper from a small shared util in providers that POSTs to `REALTIME_INTERNAL_URL/internal/emit`).

`ocr/types.ts`: `ocr(file: Buffer, mimeType: string): Promise<{ text: string }>`. Mock returns fixture text of a lab report.

`device/types.ts`: `readVitals(): Promise<Partial<{ bpSys: number; bpDia: number; pulse: number; spo2: number; tempC: number; weightKg: number }>>`. Mock returns plausible values.

`telephony/mock.ts` is registered under both names `simulator` and `mock`: it **is** the phone simulator, and it needs no key.

`device/manual.ts`: `readVitals()` returns `{}` so the operator types the readings (default `DEVICE_PROVIDER=manual`). `device/mock.ts` returns plausible values.

`factory.ts`: **auto mode.** Use the first vendor whose key is set. If none is set, return a stub that throws `KeyNotSetError`, so the feature shows "key not set" while the rest of the app keeps working. `mock` is only used when explicitly chosen (tests, offline demos).
```ts
import { mockStt, mockTts, mockTranslate } from './speech/mock';
import { llmTranslate } from './speech/llm-translate';
import { mockLlm } from './llm/mock';
import { openaiLlm } from './llm/openai';
import { mockTelephony } from './telephony/mock';
import { mockOcr } from './ocr/mock';
import { mockDevice } from './device/mock';
import { manualDevice } from './device/manual';
import { isKeySet, KeyNotSetError } from './keys';
import type { SpeechToText, TextToSpeech, Translator } from './speech/types';
import type { LlmProvider } from './llm/types';
import type { TelephonyProvider } from './telephony/types';
import type { OcrProvider } from './ocr/types';

type Reg<T> = Record<string, () => T>;
// Real speech providers are registered by Dev (D1: sarvam, openai, elevenlabs), OCR by Dev (D6: openai),
// telephony by Abhinav (A8: exotel, twilio).
const stt: Reg<SpeechToText> = { mock: () => mockStt };
const tts: Reg<TextToSpeech> = { mock: () => mockTts };
const translate: Reg<Translator> = { mock: () => mockTranslate, llm: () => llmTranslate };
const llm: Reg<LlmProvider> = { mock: () => mockLlm, openai: () => openaiLlm };
const ocr: Reg<OcrProvider> = { mock: () => mockOcr };
const telephony: Reg<TelephonyProvider> = { mock: () => mockTelephony, simulator: () => mockTelephony };

export const registerStt = (n: string, f: () => SpeechToText) => { stt[n] = f; };
export const registerTts = (n: string, f: () => TextToSpeech) => { tts[n] = f; };
export const registerTranslate = (n: string, f: () => Translator) => { translate[n] = f; };
export const registerOcr = (n: string, f: () => OcrProvider) => { ocr[n] = f; };
export const registerTelephony = (n: string, f: () => TelephonyProvider) => { telephony[n] = f; };

/** A stand-in whose every method rejects with KeyNotSetError. */
export function keyNotSetStub<T extends object>(keyName: string, feature: string): T {
  return new Proxy({} as T, {
    get: () => async () => { throw new KeyNotSetError(keyName, feature); },
  });
}

function choose<T>(reg: Reg<T>, mode: string | undefined, auto: { name: string; key: string }[], missing: () => T): T {
  const m = (mode || 'auto').trim();
  if (m === 'auto') {
    const hit = auto.find((a) => reg[a.name] && isKeySet(a.key));
    return hit ? reg[hit.name]!() : missing();
  }
  const f = reg[m];
  if (!f) throw new Error(`Unknown provider "${m}". Check your .env`);
  return f(); // an explicitly chosen vendor still throws KeyNotSetError at call time if its key is missing
}

export const providers = {
  stt: () => choose(stt, process.env.STT_PROVIDER,
    [{ name: 'sarvam', key: 'SARVAM_API_KEY' }, { name: 'openai', key: 'OPENAI_API_KEY' }, { name: 'elevenlabs', key: 'ELEVENLABS_API_KEY' }],
    () => keyNotSetStub<SpeechToText>('SARVAM_API_KEY or OPENAI_API_KEY', 'Speech recognition')),
  tts: () => choose(tts, process.env.TTS_PROVIDER,
    [{ name: 'sarvam', key: 'SARVAM_API_KEY' }, { name: 'elevenlabs', key: 'ELEVENLABS_API_KEY' }, { name: 'openai', key: 'OPENAI_API_KEY' }],
    () => keyNotSetStub<TextToSpeech>('SARVAM_API_KEY or OPENAI_API_KEY', 'Spoken replies')),
  translate: () => choose(translate, process.env.TRANSLATE_PROVIDER,
    [{ name: 'sarvam', key: 'SARVAM_API_KEY' }, { name: 'llm', key: 'OPENAI_API_KEY' }],
    () => keyNotSetStub<Translator>('SARVAM_API_KEY or OPENAI_API_KEY', 'Translation')),
  llm: () => choose(llm, process.env.LLM_PROVIDER,
    [{ name: 'openai', key: 'OPENAI_API_KEY' }],
    () => keyNotSetStub<LlmProvider>('OPENAI_API_KEY', 'AI assistant')),
  ocr: () => choose(ocr, process.env.OCR_PROVIDER,
    [{ name: 'openai', key: 'OPENAI_API_KEY' }],
    () => keyNotSetStub<OcrProvider>('OPENAI_API_KEY', 'Report reading')),
  telephony: () => choose(telephony, process.env.TELEPHONY_PROVIDER,
    [{ name: 'exotel', key: 'EXOTEL_TOKEN' }, { name: 'twilio', key: 'TWILIO_AUTH_TOKEN' }],
    () => mockTelephony), // no telephony key → phone simulator (not an error)
  device: () => (process.env.DEVICE_PROVIDER === 'mock' ? mockDevice : manualDevice),
};
```
Add `openai` and `zod` to `packages/providers`. Name the OCR interface `OcrProvider` in `ocr/types.ts`.

### 4.3 Routing stub (`packages/domain/src/routing.ts`)
Abhinav replaces it in A1. Signature must stay stable:
```ts
import { prisma } from '@nuskha/db';
export async function assignCase(caseId: string): Promise<{ doctorId: string | null; etaMinutes: number }> {
  const doc = await prisma.doctor.findFirst({ where: { verified: true, available: true } });
  if (!doc) return { doctorId: null, etaMinutes: 30 };
  await prisma.case.update({
    where: { id: caseId },
    data: { assignedDoctorId: doc.id, status: 'ASSIGNED', assignedAt: new Date() },
  });
  return { doctorId: doc.id, etaMinutes: 15 };
}
```

**Verify:**
- `pnpm typecheck` passes.
- Vitest: with `LLM_PROVIDER=mock`, `providers.llm().json()` returns a schema-valid `intake` fixture.
- **Vitest zero-key test:** with every key env var unset and providers on `auto`, calling `providers.llm().json(...)`, `providers.stt().stt(...)` and `providers.ocr().ocr(...)` rejects with `KeyNotSetError` (it does not crash at import), `providers.telephony()` returns the simulator, and `keyStatus()` reports `set: false` for all keys. A placeholder value like `your-openai-api-key` also counts as not set.
- Add `withKeyHandling` for API routes (`apps/web/lib/api.ts`):
```ts
import { NextResponse } from 'next/server';
import { KeyNotSetError } from '@nuskha/providers';
export function withKeyHandling<A extends unknown[]>(handler: (...args: A) => Promise<Response>) {
  return async (...args: A) => {
    try {
      return await handler(...args);
    } catch (e) {
      if (e instanceof KeyNotSetError) {
        return NextResponse.json(
          { error: 'KEY_NOT_SET', key: e.keyName, feature: e.feature, message: `${e.keyName} key not set` },
          { status: 503 },
        );
      }
      throw e;
    }
  };
}
```
  plus a client helper `fetchJson()` that returns `{ keyNotSet: { key, feature } }` on a `KEY_NOT_SET` response, so any screen can render `<KeyNotSet />`. **Every API route that may use a provider must be wrapped in `withKeyHandling`.**

🛑 **STOP.** Suggested commit message: `feat(core): contracts, provider interfaces, mocks, LLM provider, routing stub`.
Then tell the user: **"🔔 SYNC 1: push to main and tell Dev and Abhinav to pull and create their branches."**

---

## Step G5: Auth, middleware, storage, audit, realtime server

**Branch:** `garvit/foundation` (Garvit creates it).

### 5.1 Auth (`apps/web/lib/auth.ts`)
Use `jose` for an HTTP-only JWT cookie `nuskha_session`.
```ts
import { SignJWT, jwtVerify } from 'jose';
import { cookies } from 'next/headers';
const DEV_SECRET = 'dev-only-insecure-secret-change-me-000000';
if (!process.env.AUTH_SECRET) console.warn('[nuskha] AUTH_SECRET not set: using an insecure dev secret. Set it in .env for anything beyond local demos.');
const secret = new TextEncoder().encode(process.env.AUTH_SECRET || DEV_SECRET);
export type Session =
  | { kind: 'staff'; userId: string; role: 'OPERATOR' | 'DOCTOR' | 'GOV_ADMIN' | 'SURVEILLANCE_OFFICER'; doctorId?: string; boothId?: string }
  | { kind: 'patient'; patientId: string };

export async function createSession(s: Session) {
  const token = await new SignJWT(s).setProtectedHeader({ alg: 'HS256' }).setExpirationTime('12h').sign(secret);
  (await cookies()).set('nuskha_session', token, { httpOnly: true, sameSite: 'lax', path: '/' });
}
export async function getSession(): Promise<Session | null> {
  const t = (await cookies()).get('nuskha_session')?.value;
  if (!t) return null;
  try { return (await jwtVerify(t, secret)).payload as unknown as Session; } catch { return null; }
}
```
- `POST /api/auth/login` (email + password with bcrypt) for staff; `POST /api/auth/patient-login` (phone + OTP; OTP must equal `DEMO_OTP` in demo mode); `POST /api/auth/logout`.
- `middleware.ts`: protect `/booth` (OPERATOR), `/doctor` (DOCTOR), `/gov` (GOV_ADMIN or SURVEILLANCE_OFFICER), `/patient` (patient). Verify the JWT with `jose` (edge-compatible). Redirect to `/login?next=...` if needed. `/verify/*` is always public. `/dev/*` (phone simulator, fast-forward) is public only when `DEMO_MODE` is not `false`; otherwise it returns 404. The main screen `/` and `/api/status`, `/api/config` and `/api/health` are always public.
- `app/login/page.tsx`: staff login form + a "Patient login" tab (phone + OTP).
- Helper `requireRole(...roles)` for API routes, returning 401/403 JSON.

### 5.2 Storage (`apps/web/lib/storage.ts`)
```ts
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
const root = path.resolve(process.cwd(), process.env.STORAGE_DIR ?? '../../storage');
export async function saveFile(buf: Buffer, ext: string, folder = 'misc') {
  const name = `${folder}/${randomUUID()}.${ext}`;
  await mkdir(path.join(root, folder), { recursive: true });
  await writeFile(path.join(root, name), buf);
  return `/api/files/${name}`;
}
export async function readStored(rel: string) { return readFile(path.join(root, rel)); }
```
`app/api/files/[...path]/route.ts` streams the file with the correct content type. Audio files (`tts/`, `utterances/`) are allowed for authenticated sessions **and** the phone simulator. Reports require a doctor with an active AccessGrant (use G6's `canAccessCase` once it exists; until then, any logged-in staff).

### 5.3 Audit (`apps/web/lib/audit.ts`)
`audit(actor, action, entity, entityId?, meta?)` writes an `AuditLog` row. Must be called on every case data read (R11).

### 5.4 Realtime server (`apps/worker/src/socket.ts` + `index.ts`)
```ts
import 'dotenv/config';
import { createServer } from 'node:http';
import { Server } from 'socket.io';

const httpServer = createServer((req, res) => {
  if (req.method === 'POST' && req.url === '/internal/emit') {
    if (req.headers['x-internal-secret'] !== (process.env.INTERNAL_SECRET || 'dev-only-internal-secret')) { res.writeHead(401).end(); return; }
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      const { room, event, payload } = JSON.parse(body);
      io.to(room).emit(event, payload);
      res.writeHead(200, { 'content-type': 'application/json' }).end('{"ok":true}');
    });
    return;
  }
  res.writeHead(404).end();
});

export const io = new Server(httpServer, { cors: { origin: process.env.APP_BASE_URL || 'http://localhost:3000' } });
io.on('connection', (socket) => {
  socket.on('join', (room: string) => socket.join(room)); // demo: trust; TODO verify JWT in handshake
});
httpServer.listen(Number(process.env.REALTIME_PORT ?? 4001), () => console.log('realtime up'));
```
Make sure the worker loads the root `.env` **if it exists** (`dotenv.config({ path: '../../.env' })` doesn't fail when the file is missing) and defaults `INTERNAL_SECRET` to `dev-only-internal-secret` and `REALTIME_PORT` to 4001. It must start with no `.env`.

`apps/web/lib/realtime.ts` (server-side emit)
```ts
import type { SocketEventName, SocketEvents } from '@nuskha/contracts';
export async function emit<E extends SocketEventName>(room: string, event: E, payload: SocketEvents[E]) {
  const url = process.env.REALTIME_INTERNAL_URL || 'http://localhost:4001';
  try {
    await fetch(`${url}/internal/emit`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-internal-secret': process.env.INTERNAL_SECRET || 'dev-only-internal-secret' },
      body: JSON.stringify({ room, event, payload }),
    });
  } catch {
    console.warn(`[realtime] worker unreachable; event ${event} not delivered`); // never crash a request
  }
}
```
`apps/web/components/useRealtime.ts` (client hook)
```ts
'use client';
import { useEffect } from 'react';
import { io } from 'socket.io-client';
export function useRealtime(room: string, handlers: Record<string, (p: any) => void>) {
  useEffect(() => {
    let s: ReturnType<typeof io> | null = null;
    let cancelled = false;
    // Runtime config: nothing is baked into the build, so docker works without build-time env vars.
    fetch('/api/config').then((r) => r.json()).then(({ realtimeUrl }) => {
      if (cancelled) return;
      s = io(realtimeUrl);
      s.emit('join', room);
      Object.entries(handlers).forEach(([e, h]) => s!.on(e, h));
    }).catch(() => console.warn('Realtime unavailable'));
    return () => { cancelled = true; s?.disconnect(); };
  }, [room]); // eslint-disable-line react-hooks/exhaustive-deps
}
```
Create `apps/worker/src/jobs/index.ts` that registers jobs with `node-cron`. It's empty for now; Abhinav adds SLA/reminder jobs and Garvit adds the radar job.

**Verify:**
- Login works for each seeded role and route protection redirects correctly.
- A test page can `emit` to a room and a second browser tab receives it.
- `/api/files/...` serves an uploaded file.

🛑 **STOP.** Suggested commit message: `feat(platform): auth, storage, audit log and realtime server`.

---

## Step G6: Access grants and consent services

**Files:** `packages/domain/src/access.ts`, `consent.ts`, `audit.ts` (domain-level helper), API under `app/api/patient/access/`.

- `grantAccess(caseId, doctorId, reason)` creates an AccessGrant with `expiresAt = now + ACCESS_HOURS`.
- `canAccessCase(doctorId, caseId)` returns true if there's a non-revoked grant with `expiresAt + ACCESS_GRACE_MINUTES > now`.
- `requestAccess(caseId, doctorId)` creates a pending CallLog of type `CONSENT` (Abhinav's call engine will voice it). Accept triggers `grantAccess`.
- `revokeAccess(grantId, patientId)` sets `revokedAt`.
- **Records are never deleted** (R11). Expiry only gates access.
- `recordConsent({ patientId?, sessionId?, type, granted, language, textVersion, capturedVia })` and `hasConsent(patientId|sessionId, type)`.
- Consent text versions live in `packages/i18n/src/<lang>.json` under `consent.<type>.v1`.
- Vitest tests:
  - An expired grant denies access, but the case still exists.
  - A revoked grant denies access.
  - Consent is required before `hasConsent` returns true.

🛑 **STOP.** Suggested commit message: `feat(domain): time-bound access grants and consent records`.

---

## Step G7: Government app (registry, booths, doctors)

**Branch:** `garvit/gov`. Routes under `app/gov/`, APIs under `app/api/gov/`.

1. **Layout:** sidebar with Doctors · Booths · Disease Radar · Alerts · Metrics. Role guard: GOV_ADMIN sees everything; SURVEILLANCE_OFFICER sees Radar + Alerts.
2. **Doctors page:** a table (name, specialties, languages, verified, available, queue size, cases today, median response minutes, SLA breaches) and an "Add doctor" form (name, qualification, registration number, council, specialties multi-select, languages, phone). A **Verify** button sets `verified=true` and writes an AuditLog row. The registry check is mocked: show "Registry check: mock OK", with a TODO to integrate India's Healthcare Professionals Registry.
3. **Booths page:** a Leaflet map + table (status, sessions today, emergencies today, average wait). Use `react-leaflet` loaded with `dynamic(..., { ssr: false })` and OpenStreetMap tiles.
4. **APIs:** `GET/POST /api/gov/doctors`, `PATCH /api/gov/doctors/:id/verify`, `GET /api/gov/booths`, `GET /api/gov/metrics`.
5. **No patient identifiers anywhere in `/gov`** (R13).

🛑 **STOP.** Suggested commit message: `feat(gov): doctor registry, verification and booth monitor`.

---

## Step G8: Disease radar and alerts

**Files:** `packages/domain/src/radar.ts`, `apps/worker/src/jobs/radar.ts`, `app/gov/radar/page.tsx`, `app/gov/alerts/page.tsx`, `app/api/gov/radar/route.ts`, `app/api/gov/alerts/...`.

1. **Event creation:** export `recordRadarEvent({ boothId, cluster, age, sex })`. It computes `ageBand` (`0-4, 5-14, 15-29, 30-44, 45-59, 60+`) and ISO `week`, copies state/district/block/villageCode from the **booth** (not the patient), and stores **no patient id**. Dev calls this on case submit, with the cluster from the radar-mapper agent or a rule map.
2. **Clusters (fixed enum):** `FEVER`, `FEVER_RASH`, `FEVER_BLEEDING`, `DIARRHOEA`, `VOMITING`, `COUGH`, `BREATHLESSNESS`, `JAUNDICE`, `RASH`, `OTHER`.
3. **Detection (`detectAlerts()`)**, run every 5 minutes by the worker:
```ts
// for each (district, block ?? district, cluster):
// observed = count in last RADAR_WINDOW_DAYS days
// baseline = max(1, mean count of the previous 4 windows)
// if observed >= RADAR_K_MIN && observed / baseline >= RADAR_RATIO_THRESHOLD
//   and there's no NEW/UNDER_REVIEW alert for the same area+cluster in the last window
//   → create RadarAlert, emit('gov', 'radar:alert', {...})
```
4. **Radar API:** return aggregated cells `{ areaCode, district, lat, lng, cluster, count }`. **Suppress any cell with count < RADAR_K_MIN** (R13). Area lat/lng come from the booths in that area (centroid).
5. **Radar page:** Leaflet heat circles (radius by count), cluster filter, time window selector, and a live toast on `radar:alert`.
6. **Alerts page:** a list of NEW → UNDER_REVIEW → CONFIRMED/DISMISSED alerts with notes. Only SURVEILLANCE_OFFICER or GOV_ADMIN can change status. Each change is audited. **No auto-publishing.**
7. **Tests:**
   - A cell below k_min is never returned.
   - The seeded data + 1 new FEVER_RASH event in Kothapalli creates an alert.
   - Radar responses contain no `patientId`, `name` or `phone` keys (deep-scan the JSON).

🛑 **STOP.** Suggested commit message: `feat(gov): anonymised disease radar with alert workflow`.

---

## Step G9: Patient PWA (minimal)

**Routes:** `app/patient/*`. Mobile-first, large text, a 🔊 read-aloud button on every screen. The button calls `/api/patient/tts?text=...&lang=...`, which uses `providers.tts()` and returns an audio URL.

1. **Login:** phone + OTP (`DEMO_OTP`). If several patients share the phone, show "Who is this for?" with names.
2. **Home ("Today"):** medicines due today from Reminders, each with a "Taken" button that sets the Reminder status to TAKEN.
3. **History:** visits (cases), prescriptions (link to the print page), uploaded reports.
4. **Reminders:** change times, pause/stop the plan (sets `FollowUpPlan.active=false`).
5. **Access:** list active AccessGrants (doctor name, expiry) with a Revoke button.
6. **Book appointment:** specialty or "Not sure", then booth slot or home video, creating an `Appointment` (no real scheduling logic needed).
7. Add a `manifest.json` + icons so it installs as a PWA.
8. If the read-aloud TTS key isn't set, the 🔊 button shows `<KeyNotSet />` instead of failing. Everything else works without keys.

🛑 **STOP.** Suggested commit message: `feat(patient): minimal PWA with medicines, history, reminders and access control`.

---

## Step G10: QR verification page and metrics

1. `app/verify/[token]/page.tsx` (public): looks up the Prescription by `qrToken`. Show only doctor name, registration number, date, the medicines list and "Signed ✓", or "Not found / not signed". **No diagnosis, no patient phone or address.**
2. `GET /api/gov/metrics`: consults today, median time-to-doctor, SLA breaches, emergencies, teach-back success rate (from CallLog responses once Abhinav ships A6), reminders taken %.
3. `app/gov/metrics/page.tsx`: simple cards + one line chart (consults per day).

🛑 **STOP.** Suggested commit message: `feat: public prescription verification and gov metrics`.

---

## Step G11: Demo seed, smoke test, README, hard-rule test sweep

1. `packages/db/src/seed-demo.ts` (`pnpm db:seed:demo`): resets demo tables and re-creates the G3 seed + radar warm-up, ready for a fresh demo run.
2. `scripts/smoke.ts` (`pnpm smoke`), against a running dev server in **mock mode**:
   1. Create a booth session.
   2. Post 4 mock utterances.
   3. Confirm.
   4. Submit.
   5. Assert the case is assigned.
   6. Call Abhinav's dictation endpoint with fixture audio.
   7. Sign.
   8. Assert `rx:ready`.
   9. Assert a CallLog exists.
   10. Assert a radar alert was created.
3. **Zero-key acceptance check** (`scripts/zero-key-check.md`, run manually before the demo):
   1. Fresh clone into a new folder; confirm there's no `.env`.
   2. `docker compose up --build`.
   3. Main screen loads, all keys show "key not set", and the database shows "connected".
   4. Log in as operator, doctor and gov: pages load. Booth voice, Ask-AI and dictation show "key not set" instead of crashing. The government map and patient app work.
   5. The phone simulator page loads.
   6. `git grep -nE "sk-[A-Za-z0-9]{20,}|xi-api-key: ['\"][A-Za-z0-9]{20,}"` returns nothing (no real keys committed).
4. **Cross-team hard-rule test sweep** (`tests/hard-rules.test.ts` at root): import the response builders from each module and assert:
   - R3: no booth, patient or telephony payload contains `considerations`.
   - R4: no CallLog of type RX_EXPLAIN exists for an unsigned prescription.
   - R13: no radar or government API response contains patient identifiers.
5. **README:**
   - **Quick start:** `docker compose up --build`, then http://localhost:3000. No `.env` and no keys needed.
   - **Adding keys:** `cp .env.example .env`, fill in only the keys you have, then `docker compose up --build` again. **Never commit `.env`.**
   - **Local dev without Docker:** `pnpm i`, `pnpm db:up`, `pnpm db:migrate`, `pnpm db:seed`, `pnpm dev`.
   - Seeded logins; provider modes (`auto` / `mock` / vendor); what shows "key not set" and which key enables it; demo script; troubleshooting.
6. Remind the user to **record a backup video** of the full flow.

🛑 **STOP.** Suggested commit message: `chore: demo seed, smoke test, hard-rule tests and README`.
