# UI redesign Phase 2: booth kiosk. Implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebuild the booth kiosk to spec §6.2 on the Phase 1 foundations:
- one KioskShell (top bar, step dots, bottom bar with Back / Listen again / Operator, English operator strip)
- every prompt spoken
- a VoiceOrb mic you tap (not hold)
- equal-weight consent with operator-assisted consent for AI-draft languages
- sex chosen with pictograms
- a two-panel vitals screen
- read-back cards
- a calm waiting screen
- an emergency screen whose alert reaches the operator even when the patient wears the headset
- an English operator drawer
- a state-aware idle timeout

**Architecture:**
- `components/booth/kiosk/` holds the shell and a context. The context gives screens these functions: `speak(text)`, `replay()`, `setBack(fn)`, `setOperatorNote(text)`.
- Screens keep calling the existing booth API (`components/booth/api.ts`).
- New server pieces:
  - `POST /api/booth/speak`: TTS for a prompt, saved under a content hash
  - `GET /api/booth/sessions/[id]/emergency`: the red-flag reasons
  - `POST /api/booth/sessions/[id]/emergency/ack`: audit log entry "108 called"
  - consent route accepts `OPERATOR_ASSISTED` and stores `textVersion: 'v1-draft'` for AI-draft languages
  - vitals route supports skipping with a reason (no empty row)
- New strings go into en/hi/te `booth.*`. The 20 draft languages fall back to English per key: booth `pick()` gets an English fallback. Today it returns the raw key.

**Tech stack:** as in Phase 1. Prisma migration for one enum value.

**Deferred (noted, not built):**
- name by voice: typed by the operator for now
- versioned short consent text `v1-short`: full v1 text is shown and spoken
- changing language mid-session: the operator restarts the session
- translating the new strings into the 20 draft languages: they get English per key

---

### Task 1: Server pieces

- [ ] **Speak endpoint.** `app/api/booth/speak/route.ts`
  - Role: OPERATOR.
  - Body: zod `{ text: string(1..600), lang: LANGS }`.
  - Behaviour: `providers.tts().tts(text, {language})`, then `saveNamedFile(buf, 'tts-prompts', sha256(lang+text)+ext)`, returns `{ audioUrl }`.
  - Errors go through `withKeyHandling`, so a missing key gives a 503 "key not set".
- [ ] **Emergency reasons.** `GET` in `emergency/route.ts` returns `{ flags: ctx.flags.map(f => f.label) }`.
- [ ] **Emergency acknowledgement.** `emergency/ack/route.ts` (`POST`) calls `audit(session,'EMERGENCY_ACK','BoothSession',id,{ action: '108_CALLED' })` and returns `{ ok: true }`.
- [ ] **Consent schema.** Add `OPERATOR_ASSISTED` to `enum CaptureMethod`, plus a migration `20261130_operator_assisted_consent`.
- [ ] **Consent route.**
  - Accept `OPERATOR_ASSISTED`.
  - `textVersion = LANG_META[lang].status === 'reviewed' ? 'v1' : 'v1-draft'`.
  - Write a test with a pure helper, `consentTextVersion(lang)`, in `lib/consent-version.ts`.
- [ ] **Vitals route.**
  - Body adds `skipReason?: string`.
  - When every value is missing and a `skipReason` is given: create no vitals row, still run the red-flag sweep on text, `audit(...,'VITALS_SKIPPED',...)`, then transition.
  - When every value is missing and no reason is given: return 400 `NO_VALUES`.
  - Translate the "Your readings are saved." TTS text into the patient language before speaking it (today English text is spoken with the patient's voice).
- [ ] **Tests.** `consent-version.test.ts` covers te → v1 and sat → v1-draft.

### Task 2: Kiosk core (`components/booth/kiosk/`)

- [ ] **`KioskContext.tsx`.**
  - Provider props: `{ sessionId, lang, boothName }`.
  - State: `lastPrompt`, `speaking`, `backHandler`, `operatorNote`.
  - `speak(text)`:
    - If `langMeta(lang).tts` is false, set `operatorNote = 'Please read the prompt aloud (no voice for <Language>)'`.
    - Otherwise POST `/api/booth/speak`, play the audio, and set `speaking` while it plays.
    - Failures are silent to the patient; a 503 sets the operator note "Voice key not set: operator reads aloud".
  - `replay()` plays `lastPrompt` again.
  - `useSpeakOnce(text)` speaks once per distinct text, after i18n loads.
- [ ] **`KioskShell.tsx`.** Sets `data-density="kiosk"` and `lang`/`dir` from `langAttrs(lang)`.
  - **Top bar** (72px): Monogram + booth name; step dots (Stepper `dots`) when the state is in steps 0–5; language chip (display only) + session timer (mm:ss since mount, `tabular-nums`).
  - **Main:** the remaining height, scrolling, centred content with `max-w-5xl`.
  - **Bottom bar** (68px):
    - Back (`secondary` kiosk button, hidden when there is no handler)
    - Listen again (`Volume2`, disabled until something has been spoken)
    - Operator (opens the drawer)
    - beneath them, a 28px operator strip in English, on a muted background with `lang="en"`: state label, operator note, and TranslationStatus
- [ ] **`VoiceOrb.tsx`.** Props `{ onAudio(blob), disabled, labels }`. States: idle / listening / thinking (prop `busy`) / speaking (from context).
  - Tap to start, tap to stop.
  - Cap at 45s: auto-stops, with a visible timer.
  - Level meter from an AnalyserNode (respects `motion-safe`).
  - 160px circle with a lucide `Mic` / `Square` icon, `aria-pressed`, and an `aria-label` per state.
  - The speaking state shows an "AI voice" badge (R14).
  - Replace `usePushToTalk` with `useRecorder`, which exposes `level` and `elapsed` and has the same never-throws contract.
- [ ] **`ReadBackCard.tsx`.** Props `{ heard, english?, onYes, onChange, changeSlot?, progress?: {current,total} }`.
  - Card titled "We heard", the value in `text-h1`.
  - A small button to hear the value again.
  - Two equal-size buttons: Yes (primary, `Check` icon) and Change (secondary, `Pencil` icon).
- [ ] **`Keypad.tsx`.** Digits 1–9, backspace, 0 and confirm, using 72px secondary keys on `border-input`, with an optional `.` key.

### Task 3: Screens

- [ ] **Home** (`BoothHome.tsx`, inside a simple frame rather than the shell, because no session exists yet).
  - Wordmark and booth name.
  - One kiosk-size "Start new patient" button.
  - A status card with a Database row and a Voice row, each a StatusPill (Ready / Key not set: typing mode). A failed status fetch shows "Status unavailable".
  - No emoji, no "← Home" link.
- [ ] **Language.** The kiosk `LanguageSheet` content, rendered inline (not as a sheet).
  - Suggested languages: Telangana region default plus te/ur/hi/en.
  - The greeting is spoken in rotation through the suggested languages.
  - Picking "Other" sets the operator note.
  - No dev note, no language codes.
- [ ] **Consent** (R12).
  - Title per consent type, then the full consent text in the patient language, spoken.
  - Pictogram for each type.
  - Required/optional line.
  - Yes and No are **equal-weight neutral buttons**, same size, with `Check` / `X` icons (A4).
  - For AI-draft languages: the reviewed English text is shown below, and the operator taps "Consent explained by operator" → `capturedVia: 'OPERATOR_ASSISTED'`.
  - Step dots for the 4 consents.
  - Back goes to the previous consent.
  - Declining shows a localised end screen.
- [ ] **Identify.**
  - Substeps: phone (Keypad) → name (large input typed by the operator, with the hint "Helper types the name") → age (Keypad) → sex (3 pictogram tiles, **required**) → for whom (2 tiles) → summary card with a Change link per row → submit.
  - Back walks through the substeps.
  - Errors are localised.
- [ ] **Talk.**
  - The first prompt is the localised chief-complaint question, spoken.
  - Bubbles labelled "You" / "Nuskha assistant (AI)".
  - VoiceOrb, or a typing fallback for the operator when there is no voice key.
  - Read-back uses ReadBackCard.
  - "Thinking" shows in the orb.
- [ ] **Vitals.** Two panels.
  - Left (patient): pictogram and the spoken `vitalsTransition`.
  - Right (operator, English): 6 fields with the unit inside, the normal range as hint, out-of-range highlight, an "Unavailable" checkbox per field, a "Read from device" button with a Device badge, Save, and "Skip vitals" (ConfirmDialog with a required reason).
  - No placeholder numbers.
- [ ] **Reports.**
  - Prompt in the patient language, spoken.
  - Large dashed drop zone using the `Camera` icon.
  - Uploaded thumbnails/cards open in a Dialog, never a new tab.
  - Secondary "Skip" button / primary "Continue".
- [ ] **Confirmation** (R6).
  - ReadBackCard with dot progress.
  - Change opens a VoiceOrb (tap to talk) to re-record the line.
  - Back goes to the previous line.
  - Auto-plays each line.
- [ ] **Waiting.**
  - Calm card: "A government doctor is looking at your details", ETA in minutes with Latin digits, "Please stay seated".
  - A doctor question takes over the screen, with a VoiceOrb and a "Sent ✓" confirmation.
  - Submit failure shows ErrorState with Retry (English for the operator).
  - All text localised and spoken.
- [ ] **Prescription ready / End.** Localised full cards. The print opens in a hidden iframe rather than `window.open`. If that fails, the operator strip shows a link.
- [ ] **Emergency** (R2).
  - Full red band, Call108 pictogram, localised title and body ("The helper is calling 108 for you now").
  - The operator strip shows `RED FLAG: <reasons>`, fetched from the GET route.
  - Operator alert:
    - a flashing red top border (`motion-safe`) and a flashing tab title
    - a Notification API alert when permission is granted
    - an alarm tone only when the operator turns "Sound" on
  - A large operator button "108 called ✓" (ack route) stops the alert.
  - Tele-MANAS variant: calm info colours with 14416.
  - No `tel:` button for the patient.
- [ ] **Operator drawer** (replaces OperatorPanel). A Sheet from the end side, in English.
  - PIN gate (env PIN, demo default 1234).
  - Shows: current state, language + TranslationStatus, the red-flag reasons, and the speech/voice key status.
  - Actions: Replay prompt, Manual emergency (ConfirmDialog), Patient left (ConfirmDialog), Restart session (ConfirmDialog), Notifications permission button.
- [ ] **Idle timeout.**
  - Active outside WAITING / CASE_SUBMITTED / LIVE_CONSULT / EMERGENCY / RX_READY.
  - After 90s with no touch/key: a localised overlay "Are you still there?" with a big "I am here" button. The overlay is spoken.
  - After 60s more: the overlay switches to operator mode, "Patient may have left. End session?", with End (patient-left + restart) and Keep. It never wipes automatically.

### Task 4: Strings

- [ ] Add the new `booth.*` keys to `en.json`, `hi.json` and `te.json`: steps, back, listenAgain, consent titles/required/optional/assisted, ended, identify sex/summary/errors, talk prompts/labels, reports prompt, confirm labels, waiting, rxReady, idle, emergency body fix, other language, errors.
- [ ] `i18n-context.pick` falls back to the English tree per key.

### Task 5: Cleanup + verification

- [ ] Delete `components/booth/ui.tsx`, `LanguagePicker.tsx`, `OperatorPanel.tsx` and `usePushToTalk.ts` once nothing imports them.
- [ ] Run `pnpm test`, `pnpm -r typecheck` and `pnpm --filter @nuskha/web lint`, then apply the migration (`pnpm db:migrate` against the dev DB).
- [ ] Re-run `booth-stages.mjs` (scratchpad) to park sessions at every stage. Take Playwright screenshots at 1280×800 in te and ur, and check: no overflow below 800px, all prompts spoken (network shows `/api/booth/speak`), and the emergency operator alert works.
- [ ] The user commits.
