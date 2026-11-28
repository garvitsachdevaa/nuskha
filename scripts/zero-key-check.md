# Zero-key acceptance check

Run this **by hand before the demo** (and at every sync). It proves the hard requirement:
a fresh clone with **no `.env` and no API keys** starts with `docker compose up` and nothing crashes.
Takes about 10 minutes.

## 1. Fresh clone, no `.env`

```powershell
cd $env:TEMP
git clone https://github.com/garvitsachdevaa/nuskha.git nuskha-zero-key-check
cd nuskha-zero-key-check
Test-Path .env            # must print False
```

> Stop any other Nuskha stack first (`docker compose down` in your working copy): ports 3000, 4001 and 5432 must be free.
> If something else holds port 5432 (e.g. a local PostgreSQL service), stop it.

## 2. Start everything

```powershell
docker compose up --build
```

Wait for `web` to log that it is ready. In a second terminal:

```powershell
docker compose ps -a      # db healthy · migrate exited (0) · web running · worker running
```

## 3. Main screen

Open http://localhost:3000

- [ ] Main screen loads with the role cards
- [ ] **System status:** database = **connected**
- [ ] Every key chip reads **🔑 key not set** (OPENAI, SARVAM, ELEVENLABS, EXOTEL, TWILIO)
- [ ] http://localhost:3000/api/health → `{"ok":true}`

## 4. Every role's pages load (demo password `demo1234`; the login page has a "Demo accounts" list)

| Log in as | Open | Expect |
|---|---|---|
| `operator@nuskha.dev` | `/booth` | Booth loads. **Voice** shows "key not set" (Sarvam/OpenAI), operator typing works. No crash. |
| `dr.rao@nuskha.dev` | `/doctor` | Queue loads. **Ask-AI** and **Dictation** show "key not set"; manual prescription entry works. |
| `gov@nuskha.dev` | `/gov/doctors`, `/gov/booths`, `/gov/radar`, `/gov/alerts`, `/gov/metrics` | All load. Booth map and radar map show OpenStreetMap tiles (needs internet). Radar shows Kothapalli · Fever with rash · 5. |
| `dso@nuskha.dev` | `/gov` | Lands on Disease Radar; sees only Radar + Alerts. |
| Patient tab: `9000000001`, OTP `123456` | `/patient` | All 5 tabs load (Telugu). 🔊 button shows "key not set" instead of failing. |

- [ ] Phone simulator loads: http://localhost:3000/dev/phone/demo
- [ ] A made-up QR link shows "Not found / not signed": http://localhost:3000/verify/abcdefghijklmnopqrstuvwxyz

## 5. AI / voice routes fail politely (503, not 500)

With any logged-in session these return **503** with `{"error":"KEY_NOT_SET", ...}`, never 500:

- [ ] Patient read-aloud: log in as the patient, then open `/api/patient/tts?text=hello&lang=en-IN` → 503 `KEY_NOT_SET`
- [ ] Booth utterance and doctor Ask-AI / dictation routes (Dev's and Abhinav's) → 503 `KEY_NOT_SET`

## 6. No real keys in git

```powershell
git grep -nE "sk-[A-Za-z0-9]{20,}|xi-api-key: ['\"][A-Za-z0-9]{20,}|gho_[A-Za-z0-9]{20,}"
```

- [ ] Prints **nothing**
- [ ] `git check-ignore .env` prints `.env`
- [ ] `.env.example` contains only placeholders (`your-...`)

## 7. Clean up

```powershell
docker compose down -v
cd ..
Remove-Item -Recurse -Force nuskha-zero-key-check
```

If any box is unchecked, fix it before the demo. A feature that needs a key must show **"key not set"**
(which key, which feature) and must never crash the app or block other features.
