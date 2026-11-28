# Demo runbook: doctor + phone (Abhinav)

## Before the demo
1. Start the app: `docker compose up --build` (or `pnpm dev` for web + worker). Seeded logins use password `demo1234`.
2. Check everything with the smoke script (needs the app running; works with or without keys):
   `node scripts/doctor-smoke.mjs http://localhost:3000` → expect `18/18 checks passed`.
3. Decide the mode:
   - **No keys / offline:** everything works; AI features show "key not set", prescriptions are typed, calls are captions-only.
   - **Safe demo with fake AI:** set `LLM_PROVIDER=mock TRANSLATE_PROVIDER=mock TTS_PROVIDER=mock STT_PROVIDER=mock`.
   - **Real AI/voices:** set `OPENAI_API_KEY` (and `SARVAM_API_KEY` for Indian voices). If anything fails live, switch that provider to `mock` and continue.
4. Each doctor draws a signature once: Queue → **Profile** → Signature.

## Phone simulator on a real phone (same Wi-Fi)
1. Find the laptop's LAN IP (e.g. `192.168.1.20`).
2. Set `APP_BASE_URL=http://192.168.1.20:3000` and `PUBLIC_REALTIME_URL=http://192.168.1.20:4001`, then restart
   (the worker only accepts realtime connections from `APP_BASE_URL`).
3. On the phone open `http://192.168.1.20:3000/dev/phone/demo`.
4. **Keypad answers work over plain http. "Hold to speak" needs https on phones** (browsers block the microphone
   on insecure pages): use an https tunnel for spoken answers, or answer on the keypad.

## Demo script (≈4 minutes)
1. **Queue** (`/doctor`, Dr. Mehta): a new case pops in with a toast (or press **+ emergency** for the loud alert).
2. **Case view:** highlights with citation chips → click a chip to hear/see the patient's own words (Telugu + English).
3. **Ask AI** "Any allergies recorded?" → cited answer, or "Not in records → Ask the patient?" (R8).
4. **Dictate prescription:** "Pan 40 ek tablet subah khane se pehle 14 din, agar Pan na mile to Pantocid".
   Show: medicine matched, LIST_A blocked in an async first consult → **Start video consult** → allowed (R10).
5. **Confirm** the row → **Preview patient instructions** (patient language + English back-translation) → **Sign** (R4/R9).
6. **Print** opens (`Open printable prescription`): bilingual, 🌅☀️🌙 icons, danger signs, QR.
7. **Phone** rings: disclosure first (R14) → medicines → press 2 → teach-back → answer → opt-in **1**.
8. **⏩ Day 2, 8:00 AM** on the idle phone → reminder call → press **1** (taken).
9. **⏩ Day 3 check-in** → say/press "worse" (3) → revisit + book (R7); a danger answer ("chest pain") → "call 108" + red alert on the doctor's screen.

## If something goes wrong
- "key not set" banners: expected without keys; the feature falls back (typed prescription, captions-only calls).
- Phone doesn't ring: is the worker running? The simulator also polls every 5 s.
- Realtime not connecting from another device: `APP_BASE_URL` / `PUBLIC_REALTIME_URL` must use the LAN IP.
- Demo data piles up after many rehearsals: re-seed with `pnpm db:seed`.
