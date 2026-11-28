# Claude Code Guide: Abhinav

**Scope:** routing + SLA, doctor app (queue, case view, citations), cross-questioning (Ask-AI, Ask-patient-live), dictation → prescription draft, prescribing rules, edit + sign, patient explainer, printable bilingual prescription with QR, call engine + phone simulator, explanation call with teach-back, reminders, check-ins and escalation. Stretch: real telephony, video, doctor voice clone.

> **How to use:** after Garvit's step G4 is on `main`, pull, create branch `abhinav/doctor`, then tell Claude Code:
> *"Read `CLAUDE.md` and `docs/guides/abhinav.md`. Do step A<n> only. Stop when done."*

---

## Rules for the agent (read before every step)

1. **Never run `git add`, `git commit`, `git push`, `git merge`, `git rebase`, `git reset`, `git checkout -b`, `git stash` or anything that changes git state.** Read-only git is fine. The human commits.
2. **Do exactly one step, then STOP** with the STOP block below. Wait for `continue`.
3. **Owned paths:**
   - `apps/web/app/doctor/**`, `apps/web/app/api/doctor/**`, `apps/web/components/doctor/**`
   - `apps/web/app/rx/**` (print page)
   - `apps/web/app/dev/phone/**`, `apps/web/app/api/telephony/**`, `apps/web/app/api/dev/**`
   - `packages/domain/src/{routing,calls,followup,prescribing}.ts`
   - `packages/agents/src/{cross-question,rx-structurer,patient-explainer,teachback,followup}.ts` + fixtures
   - `packages/providers/src/telephony/{exotel,twilio,real}.ts` (read credentials only via `requireKey`)
   - `packages/clinical/data/medicines.json`, `config/prescribing_rules.json`
   - worker jobs `apps/worker/src/jobs/{sla,reminders,checkins}.ts`
4. **Not yours:** Prisma schema, contracts, factory, middleware (Garvit); booth files (Dev). Need a change? **Stop and ask.** Exceptions: you may add one import line `import './telephony/real';` to `packages/providers/src/index.ts`, and register your jobs in `apps/worker/src/jobs/index.ts`.
5. Every provider keeps a working mock (used when `*_PROVIDER=mock`). The **phone simulator** is the default call path and needs no key.
7. **Keys:** never write a real key into any file. Read keys only through `requireKey()` from `@nuskha/providers`. Wrap every doctor/telephony API route in `withKeyHandling`. With no keys, the doctor app must load and work for everything that doesn't need AI (queue, case view, typed prescription, sign, print, simulator captions). AI features show `<KeyNotSet />`. The app must start with `docker compose up` and no `.env`.
6. Follow hard rules R1–R14 in `CLAUDE.md`. Most important for you: **R1, R4, R5, R7, R8, R9, R10, R14**.

**STOP template:**
```
🛑 STOP: Step A<n> complete.
Changed files: <list>
How to verify: <commands + expected result>
Needs your decision: <anything, e.g. a middleware/schema request for Garvit, or "nothing">
Suggested commit message: <conventional commit>
I have NOT run any git commands that change the repo. Please review, commit and push, then reply "continue".
```

---

## Before the repo is ready (no Claude Code needed)

While Garvit builds G1–G4:
1. Get an **OpenAI API key** (platform.openai.com) and check current model names there. Keep it in the team vault and your local `.env` only. **Never commit it.** The app runs without it (AI features show "key not set").
2. Draft **`medicines.json`**: about 60 common generic medicines with brand names, strengths, forms and a one-line simple purpose. See the format in A4.
3. Draft **`prescribing_rules.json`**: conservative defaults (A4). Read India's **Telemedicine Practice Guidelines (2020)** and note which medicine lists are allowed in which consult mode. **Mark everything "to verify".**
4. Write the **call scripts** in English: explanation, teach-back, reminder, check-in. Then get Hindi + Telugu versions checked by native speakers.
5. Sketch the **printed prescription layout** (A4 + 80 mm thermal).
6. Optional: start telephony sign-up (Exotel/Twilio). **KYC can take days**, so the simulator is plan A.

---

## Step A1: Routing, SLA and doctor queue

**Files:** `packages/domain/src/routing.ts` (replace Garvit's stub, **keeping the signature**), `apps/worker/src/jobs/sla.ts`, `app/api/doctor/queue/route.ts`, `app/api/doctor/me/availability/route.ts`.

**`assignCase(caseId)`:**
```ts
import { prisma } from '@nuskha/db';
import { grantAccess } from './access';         // Garvit's G6
import { emitServer } from './realtime-emit';    // thin wrapper around POST /internal/emit (create it if missing; same shape as apps/web/lib/realtime.ts)

const ACTIVE = ['ASSIGNED', 'IN_REVIEW', 'LIVE_CONSULT', 'RX_DRAFTED'] as const;
const SLA = Number(process.env.SLA_MINUTES ?? 15);

export async function assignCase(caseId: string, opts: { excludeDoctorId?: string } = {}) {
  const c = await prisma.case.findUniqueOrThrow({ where: { id: caseId }, include: { patient: true } });
  const doctors = await prisma.doctor.findMany({
    where: { verified: true, ...(c.urgency === 'EMERGENCY' ? {} : { available: true }), id: { not: opts.excludeDoctorId } },
    include: { cases: { where: { status: { in: [...ACTIVE] } }, select: { id: true } } },
  });
  const queue = (d: (typeof doctors)[number]) => d.cases.length;

  let pick;
  if (c.urgency === 'EMERGENCY') {
    // R2: never wait in the routine queue. Prefer on-call, then anyone verified.
    pick = doctors.find((d) => d.onCall) ?? doctors.sort((a, b) => queue(a) - queue(b))[0];
  } else {
    const fits = (spec: string) =>
      doctors
        .filter((d) => d.specialties.includes(spec) && queue(d) < d.maxQueue)
        .sort((a, b) =>
          // language overlap first, then shortest queue
          Number(b.languages.includes(c.patient.preferredLanguage)) - Number(a.languages.includes(c.patient.preferredLanguage)) ||
          queue(a) - queue(b));
    pick = fits(c.specialtyRequired)[0] ?? fits('General Medicine')[0];   // GP fallback
  }

  if (!pick) {
    await prisma.case.update({ where: { id: caseId }, data: { status: 'ROUTED' } });  // SLA job retries
    return { doctorId: null, etaMinutes: 30 };
  }

  const now = new Date();
  const sla = c.urgency === 'EMERGENCY' ? 2 : SLA;
  await prisma.case.update({
    where: { id: caseId },
    data: {
      assignedDoctorId: pick.id, status: 'ASSIGNED', assignedAt: now,
      slaDueAt: new Date(now.getTime() + sla * 60_000),
      specialtyRequired: pick.specialties.includes(c.specialtyRequired) ? c.specialtyRequired : 'General Medicine',
    },
  });
  await grantAccess(caseId, pick.id, 'assignment');                         // R11
  await emitServer(`doctor:${pick.id}`, 'case:new', { caseId, urgency: c.urgency });
  const etaMinutes = c.urgency === 'EMERGENCY' ? 2 : Math.min(SLA, (queue(pick) + 1) * 4);
  return { doctorId: pick.id, etaMinutes };
}
```

**SLA job** (every minute, registered in the worker):
- ASSIGNED cases with `openedAt` null past 50% of the SLA → `case:sla_nudge` to the doctor.
- Past `slaDueAt` with `openedAt` null → status `REASSIGNED`, AuditLog row, then `assignCase(caseId, { excludeDoctorId })`.
- `ROUTED` (unassigned) cases → try `assignCase` again.
- EMERGENCY not opened within 2 minutes → reassign + emit to every on-call doctor.

**APIs:**
- `GET /api/doctor/queue`: the doctor's active cases with urgency, SLA due time, access expiry, patient first name + age only, booth name. Sort EMERGENCY first.
- `PATCH /api/doctor/me/availability` `{ available, maxQueue }`. Turning unavailable doesn't drop current cases.

Routing needs no API keys; it must work in a zero-key setup.

**Verify:** a vitest test (mock DB or a test DB):
- a cardiology case goes to Dr. Mehta;
- with Mehta unavailable, it goes to Dr. Rao (GP fallback);
- an EMERGENCY case is assigned even when everyone is unavailable;
- an SLA breach reassigns the case.

🛑 **STOP.** Suggested commit message: `feat(routing): specialty and language aware assignment, emergency path, SLA reassignment`.

---

## Step A2: Doctor app: queue and case view

**Routes:** `app/doctor/page.tsx` (queue), `app/doctor/case/[id]/page.tsx`, `components/doctor/*`. **API:** `GET /api/doctor/cases/[id]`.

**`GET /api/doctor/cases/[id]`:**
1. `requireRole('DOCTOR')` and `canAccessCase(doctorId, caseId)` (Garvit's G6). If expired, return 403 `{ reason: 'ACCESS_EXPIRED' }` and the UI offers **Request access** (calls `requestAccess`).
2. `audit(...)` on every read (R11).
3. Set `openedAt` (first time) and status `IN_REVIEW`.
4. Return: patient basics, `package` (CasePackage), `considerations` (doctor-only), vitals, report list (file URL + AI summary), the history list, and utterances (id, original text, English text, audio URL, time) so citation chips can resolve.

**Queue page:** cards with urgency badge (🔴 EMERGENCY / 🟠 PRIORITY / ⚪ ROUTINE), SLA countdown, access-expiry countdown, chief complaint one-liner. An Available/Unavailable toggle in the header. `useRealtime('doctor:<id>')`: `case:new` plays a sound and shows a toast (EMERGENCY gets a loud alert); `case:sla_nudge` shows a banner.

**Case view layout:**
- **Header:** name, age, sex, booth, patient language, urgency, SLA timer, access expiry.
- **Left column:** one-line summary; **highlights** (CRITICAL red, IMPORTANT amber, INFO grey); sections (symptoms, history, medicines, allergies, vitals, reports). Each fact has **citation chips**. Clicking a chip shows the source: the original-language text + English + ▶ audio for utterances, the file + summary for reports, the readings for vitals.
- **Right column:** report viewer (image/PDF iframe), vitals card, and a collapsed panel **"AI-generated considerations, not a diagnosis"** (R3).
- **Action bar:** Ask AI · Ask patient · Start video · Dictate prescription · Refer · Return to queue.
- History items proposed from reports (unconfirmed) show a "Confirm" button, which sets the source to DOCTOR.

🛑 **STOP.** Suggested commit message: `feat(doctor): queue with SLA/access timers and cited case view`.

---

## Step A3: Cross-questioning (Ask-AI, Ask-patient-live)

**Files:** `packages/agents/src/cross-question.ts`, `app/api/doctor/cases/[id]/ask-ai/route.ts`, `ask-patient/route.ts`, `components/doctor/AskPanel.tsx`.

**Ask-AI (R8):**
- Input `{ question, language }` (doctor may type or speak; if spoken, use STT first).
- Translate the question to English if needed.
- Agent `cross-question` (smart) gets **only** the case data as numbered sources:
```
#agent:cross-question
You answer a doctor's question using ONLY the sources below. Each source has an id.
Rules:
- If the answer is in the sources, answer briefly and cite source ids.
- If it is not in the sources, return available=false. Never guess, never use outside knowledge about this patient.
- Do not give a diagnosis or treatment advice.
Output: { "available": boolean, "answer": string, "citations": [{ "kind", "ref", "label" }] }
SOURCES:
[utt_ckx1] (patient_statement, 10:42) "chest burning for 3 days after food"
[vit_ab2] (vitals) BP 138/88, pulse 84, SpO2 98, temp 37.1
[rep_77] (report 2025-11-02) Lipid profile: LDL 162 (high)
...
```
- **Post-validate:** every citation `ref` must be one of the provided ids, otherwise set `available=false`. Store a `CaseQA` (`answeredBy: 'AI'`). Translate the answer to the doctor's language if they didn't ask in English.
- UI: if `available=false`, show **"Not in records. Ask the patient?"**, which pre-fills Ask-patient.
- **Key not set:** without `OPENAI_API_KEY`, Ask-AI returns `KEY_NOT_SET` and the panel shows `<KeyNotSet keyName="OPENAI_API_KEY" feature="Ask AI" />`. Ask-patient still works.

**Ask-patient (live):**
1. Create a `CaseQA` (question in the doctor's language + English).
2. Translate to the patient's language, TTS (cached), save the audio.
3. If the booth session is in `WAITING_FOR_DOCTOR` and the case isn't `PATIENT_LEFT`, emit `doctor:question` `{ qaId, text, audioUrl }` to `booth:<sessionId>`. Dev's waiting screen plays it and posts the answer, which arrives on `patient:answer` in your doctor room.
4. Otherwise, start a `DOCTOR_QUESTION` call (A6). Until A6 exists, show "Patient has left; phone follow-up coming in A6".
5. UI: Q&A thread with status (sent / answered), showing the answer in the patient's original language + English.
6. **Key not set:** if translation or TTS keys are missing, send the question **as text only** (the booth displays it; the operator reads it out) and show `<KeyNotSet />` for "spoken questions". Never block the doctor.

🛑 **STOP.** Suggested commit message: `feat(doctor): ask-AI with enforced citations and live ask-patient via booth`.

---

## Step A4: Dictation → prescription draft, prescribing rules, edit, sign

**Files:**
- `packages/agents/src/rx-structurer.ts`
- `packages/domain/src/prescribing.ts`
- `packages/clinical/data/medicines.json`, `config/prescribing_rules.json`
- APIs: `app/api/doctor/cases/[id]/dictation/route.ts`, `app/api/doctor/prescriptions/[id]/route.ts` (PUT), `preview/route.ts`, `sign/route.ts`, `app/api/doctor/cases/[id]/consult-mode/route.ts`
- `components/doctor/RxEditor.tsx`, `DictateButton.tsx`

**`medicines.json` format** (about 60 entries; categories are **placeholders to verify** against the Telemedicine Practice Guidelines lists):
```json
{
  "version": "0.1-demo-categories-TO-VERIFY",
  "medicines": [
    { "generic": "Paracetamol", "brands": ["Crocin", "Dolo", "Calpol"], "strengths": ["500 mg", "650 mg"], "forms": ["tablet", "syrup"], "category": "LIST_O", "purposeEn": "fever and pain" },
    { "generic": "Pantoprazole", "brands": ["Pan", "Pantocid"], "strengths": ["40 mg"], "forms": ["tablet"], "category": "LIST_A", "purposeEn": "acidity and gas" },
    { "generic": "Oral Rehydration Salts", "brands": ["Electral"], "strengths": [], "forms": ["sachet"], "category": "LIST_O", "purposeEn": "dehydration from loose motions" },
    { "generic": "Amlodipine", "brands": ["Amlong", "Stamlo"], "strengths": ["5 mg"], "forms": ["tablet"], "category": "LIST_A", "purposeEn": "blood pressure" }
  ]
}
```

**`config/prescribing_rules.json`** (conservative demo defaults, **verify with a legal/medical reviewer**):
```json
{
  "version": "0.1-demo-TO-VERIFY",
  "rules": [
    { "mode": "ASYNC",      "consult": "FIRST",     "allowed": ["LIST_O"] },
    { "mode": "LIVE_AUDIO", "consult": "FIRST",     "allowed": ["LIST_O"] },
    { "mode": "VIDEO",      "consult": "FIRST",     "allowed": ["LIST_O", "LIST_A"] },
    { "mode": "ASYNC",      "consult": "FOLLOW_UP", "allowed": ["LIST_O", "LIST_B"] },
    { "mode": "LIVE_AUDIO", "consult": "FOLLOW_UP", "allowed": ["LIST_O", "LIST_B"] },
    { "mode": "VIDEO",      "consult": "FOLLOW_UP", "allowed": ["LIST_O", "LIST_A", "LIST_B"] }
  ],
  "neverAllowed": ["PROHIBITED"]
}
```

**`prescribing.ts`:**
```ts
export function checkItem(category: string | undefined, mode: 'ASYNC' | 'LIVE_AUDIO' | 'VIDEO', firstConsult: boolean) {
  // unknown category → { ok:false, reason:'UNKNOWN_MEDICINE' }
  // neverAllowed → { ok:false, reason:'NOT_ALLOWED_IN_TELECONSULT' }
  // not in allowed list → { ok:false, reason:'NEEDS_VIDEO_OR_FOLLOWUP', suggestMode:'VIDEO' }
  // else { ok:true }
}
```

**Dictation flow:**
1. **Dictate:** the doctor records once (mixed Hindi/English is fine). `POST /dictation` (audio) → STT (language from the doctor's settings; code-mixed is OK) → save the dictation text + audio.
2. Agent `rx-structurer` (smart) → `RxDraft` (Garvit's contract):
```
#agent:rx-structurer
Convert the doctor's dictation into a prescription draft.
Rules:
- Include ONLY medicines the doctor said. Never add, never substitute.
- Keep doses, frequency (as "1-0-1" morning-afternoon-night), timing (BEFORE_FOOD/AFTER_FOOD/ANY), duration in days exactly as said.
- If a name or dose is unclear, set "unclear": true for that item.
- allowedAlternatives: only alternatives the doctor explicitly said (e.g. "if Pan not available give Pantocid").
- dangerSigns: only those the doctor said; if none were said, return [].
Output RxDraft JSON.
```
3. **Medicine matching:** normalise, then match generic or brand (case-insensitive, Levenshtein ≤ 2). Brand → generic. Not found → `unclear: true`. Attach `category` from `medicines.json`.
4. **Post-check:** every item's medicine name (or brand) must appear in the dictation transcript (fuzzy). Otherwise drop the item and flag it. This is the second guard for R1/R5.
5. Save the `Prescription` (DRAFT) + items (`confirmedByDoctor: false`).

**Key not set fallback:** dictation needs speech + `OPENAI_API_KEY`. If either is missing, the Dictate button shows `<KeyNotSet />` and the editor opens **empty for manual entry**: the doctor types the prescription with a medicine search over `medicines.json`. Every other rule (confirm rows, prescribing checks, sign) still applies.

**RxEditor UI:**
- Editable rows: generic, brand, strength, form, dose, frequency (three toggles M/A/N), timing, days, alternatives (chips, doctor-entered only).
- Each row has **☐ Confirm**. Unclear rows are highlighted red.
- **Prescribing check per row** via `checkItem(category, case.consultMode, case.isFirstConsult)`. Blocked rows show the reason and a **"Start video consult"** button. That button calls `POST /consult-mode` `{ mode: 'VIDEO' }` and opens the video panel (stub until A8).
- Fields: provisional diagnosis (doctor-only wording), advice, follow-up days, danger signs (doctor can add common ones from a pick-list).

**Preview (`POST /preview`):** runs A5's patient explainer and returns the patient-language text, an **English back-translation** (translate the patient text back to English so the doctor can check it), and audio. The doctor reads the back-translation side by side.
- **Key not set:** if the explainer (OpenAI) or translation key is missing, preview returns a deterministic **English-only** explanation built from the prescription fields (template: medicine, dose, M/A/N, food timing, days), with `translationAvailable: false`. Show `<KeyNotSet />` ("patient-language instructions"). If TTS is missing, return no audio. Signing is still allowed; print and calls use the English text.

**Sign (`POST /sign`), R4 + R9 + R10:** reject (400 with reasons) unless:
- all rows are confirmed and none is unclear;
- every row passes `checkItem`;
- the doctor has a registration number, qualification and signature;
- a preview exists and matches the current draft (hash of items + advice; regenerate the preview if the draft changed).

Then set `status: SIGNED`, `signedAt`, case status `SIGNED`, persist the explainer output (`advicePatient`, `instructionsPatient`, `dangerSignsPatient`, `callScript`), AuditLog, and trigger A5 (print ready) + A6 (call).

🛑 **STOP.** Suggested commit message: `feat(doctor): dictation to prescription draft with medicine matching, prescribing rules and signing`.

---

## Step A5: Patient explainer + printable bilingual prescription

**Files:** `packages/agents/src/patient-explainer.ts`, `app/rx/[id]/print/page.tsx` (+ `print.css`), `app/api/rx/[id]/route.ts`.

**Explainer agent (smart):** input = the **approved draft only** + the patient language + the patient name.
```
#agent:patient-explainer
Write simple spoken-style text in <language> for a patient who may not read well.
Use ONLY the prescription given. Do not add medicines, diagnoses, or advice that is not in it.
Keep medicine names in English. After each name add a short simple purpose in brackets if provided.
Output: {
  "advicePatient": string,
  "items": [{ "id": string, "instructionsPatient": string }],
  "dangerSignsPatient": string[],
  "callSegments": [{ "id": "condition"|"med_<id>"|"alternatives"|"advice"|"danger"|"closing", "text": string }]
}
```
Validate: the `items` ids equal the prescription item ids (no extra, none missing), and `callSegments` contains no medicine name that isn't in the prescription (R1, R5).

**Print page** `app/rx/[id]/print/page.tsx`:
- **R4:** 404 unless the prescription is `SIGNED`.
- Access: the OPERATOR of the case's booth or the assigned DOCTOR. **Ask Garvit (in "Needs your decision") to allow `/rx/*` for those roles in `middleware.ts`.**
- Render **HTML** (not a PDF library). The browser shapes Telugu/Devanagari text correctly; PDF libraries often break Indic scripts. Use `next/font/google` `Noto_Sans_Telugu` + `Noto_Sans_Devanagari` + `Noto_Sans`.
- **Layout** (R9):
  - **Header:** "Nuskha · Teleconsultation", doctor name, qualification, **registration number**, council, booth name, date/time.
  - **Patient:** name, age, sex, case id.
  - **Assessment:** the doctor's provisional diagnosis (English) + `advicePatient` (patient language).
  - **Medicines table:** Generic (English, bold) | Strength/Form | How to take (patient language) | 🌅 ☀️ 🌙 icons from the frequency (filled/empty), 🍽️ before/after food, tablet count | Days.
  - **Alternatives** (only doctor-listed, R5).
  - **Danger signs** box (bold, patient language): "Come back immediately if…"
  - **Follow-up:** "See the doctor again in N days."
  - **QR code** (`qrcode` package → data URL) of `${APP_BASE_URL}/verify/${qrToken}`.
  - Doctor's signature image + "Digitally signed".
- `?format=thermal` switches to an 80 mm-wide CSS layout; `?autoprint=1` calls `window.print()` on load.
- The print page needs **no API keys**. If patient-language text is missing (`translationAvailable: false`), print the English instructions and the icons. The icons alone carry the dosing for patients who can't read.

**On sign** (from A4): emit `rx:ready` `{ prescriptionId, printUrl: '/rx/<id>/print?autoprint=1' }` to `booth:<sessionId>`.

🛑 **STOP.** Suggested commit message: `feat(rx): patient explainer and bilingual printable prescription with QR`.

---

## Step A6: Call engine, phone simulator and explanation call (with teach-back)

**Files:**
- `packages/domain/src/calls.ts`: the script engine
- `packages/agents/src/teachback.ts`
- `app/api/telephony/calls/[id]/step/route.ts` (GET), `respond/route.ts` (POST)
- `app/dev/phone/[patientId]/page.tsx`: the phone simulator
- `packages/providers/src/telephony/mock.ts`: refine Garvit's mock if needed

**Script model** (stored in `CallLog.script`):
```ts
export type Seg = { text: string; audioUrl: string };
export type Step = {
  id: string;
  say: Seg[];
  gather?: { kind: 'speech' | 'dtmf' | 'both'; expect: 'YES_NO' | 'REPEAT_OR_NEXT' | 'TEACHBACK' | 'TAKEN' | 'FEELING' | 'FREE' };
  on?: Partial<Record<'YES' | 'NO' | 'REPEAT' | 'CORRECT' | 'WRONG' | 'BETTER' | 'SAME' | 'WORSE' | 'DANGER' | 'UNCLEAR' | 'STOP' | 'DEFAULT', string>>; // next step id
  end?: boolean;
};
```
- `buildRxExplainScript(prescriptionId)`. All texts are in the patient's language from the persisted explainer output. TTS each segment (cached, R14 voice).
  1. `disclose`: "Namaste <name>. This is Nuskha's automated assistant, calling on behalf of Dr. <name>. This call is recorded." **(R14, always first)**
  2. `condition` → `med_<id>` (one per item) → `alternatives` (if any) → `advice` → `danger`
  3. `repeat?` (gather REPEAT_OR_NEXT: "Press 1 or say 'repeat' to hear again; press 2 to continue") → REPEAT → `condition`
  4. `teachback` (gather TEACHBACK): "To make sure it's clear, can you tell me how you will take <most complex medicine>?" → CORRECT → `praise`; WRONG/UNCLEAR → `reexplain` (that medicine again) → `teachback2` → CORRECT → `praise`; else → `teachback_flag` (record failure; it'll show on gov metrics and prompts a human callback)
  5. `optin` (gather YES_NO): "Would you like calls to remind you to take your medicines and to check how you're feeling?" → YES → record `Consent(CALLS, VOICE)` + `createPlanFromPrescription` (A7) → `optin_yes`; NO → `goodbye`
  6. `goodbye` (end)
- **"stop"** or **"stop calls"** at any gather → plan inactive + `goodbye` (applies to every script).
- `respond`:
  1. Receive `{ stepId, audio? | digit? }`.
  2. Speech → STT + translate.
  3. Classify:
     - `YES_NO` / `REPEAT_OR_NEXT` / `TAKEN`: digits map directly; speech goes through Dev's `answer-parser` agent.
     - `TEACHBACK`: the `teachback` agent compares the patient's words with the item (dose, frequency, timing) → `CORRECT | WRONG | UNCLEAR`.
     - `FEELING`: A7's follow-up agent.
  4. Append to `CallLog.responses`, then return the next step (or end).
- **Trigger on sign:** if the patient has a phone **and** CALLS consent from the booth, create CallLog `RX_EXPLAIN` → `providers.telephony().placeCall(...)`. The mock emits `call:incoming` to `phone:<patientId>`. Retry no-answer twice, 2 minutes apart.
- Also build `DOCTOR_QUESTION` (disclose → question → gather FREE → write `CaseQA` answer + emit `patient:answer`) and `CONSENT` (access re-grant: "Dr. X wants to see your records again for your follow-up. Press 1 to allow." → Garvit's `grantAccess`).

**Phone simulator** `app/dev/phone/[patientId]/page.tsx` (`demo` → resolves seeded Shubham):
- Looks like a phone: idle screen → **incoming call** ("Nuskha Health", ringtone, Answer / Decline) → in-call screen: caption of the current segment (patient language + small English), plays segments in order, then shows **keypad** (1–9, *, #) and a **🎤 hold-to-speak** button when gathering → "Call ended".
- `useRealtime(ROOMS.phone(patientId), { 'call:incoming': ... })`, `GET /step`, `POST /respond`.
- Mobile-first so it can run on a real phone over the LAN (use `APP_BASE_URL` with the laptop's IP for the demo).
- **Key not set:** the simulator works with no keys. If a step has no audio (TTS key missing), show the caption text with a small `<KeyNotSet keyName="SARVAM_API_KEY or OPENAI_API_KEY" feature="Spoken call audio" />`, and accept keypad answers. Speech answers need an STT key; otherwise the mic button is disabled with the same notice.
- `/dev/*` routes exist only when `DEMO_MODE` is not `false` (Garvit's middleware).

🛑 **STOP.** Suggested commit message: `feat(calls): script engine, phone simulator, explanation call with teach-back and opt-in`.

---

## Step A7: Reminders, check-ins and escalation

**Files:** `packages/domain/src/followup.ts`, `packages/agents/src/followup.ts`, worker jobs `reminders.ts`, `checkins.ts`, `app/api/dev/followup/trigger/route.ts` (demo only).

**`createPlanFromPrescription(prescriptionId)`:**
- Slot times: morning 08:00, afternoon 14:00, night 20:00 (patient can change in the PWA; Garvit's G9).
- For each day of the longest duration, **one Reminder per slot** containing all medicines due in that slot (`medicineName` = joined list), so the patient gets fewer calls.
- `checkinDays`: [3, 7] plus `followUpDays` if set.

**Reminder job** (every minute):
- Due reminders (PENDING, `dueAt <= now`, plan active, outside quiet hours unless the patient explicitly chose that time) → CallLog `REMINDER`.
- Script: disclose (short) → "<Name> ji, it's time for <medicines> (<simple purposes>), <after food>." → gather `TAKEN` ("Say 'taken' or press 1").
  - TAKEN → status `TAKEN`.
  - No / no answer → retry after 10 minutes, max 2 attempts → `MISSED`.
- After `MISSED_DOSE_ALERT_N` (default 3) misses, flag the plan for the next check-in to mention, and show it on metrics.

**Check-in job** (10:00 on check-in days) → CallLog `CHECKIN`:
- "How are you feeling compared to before: better, the same, or worse?"
- Classification (R7, conservative): first run Dev's `evaluateRedFlags(textEn)`; any flag → `DANGER`. Otherwise the `followup` agent → `BETTER | SAME | WORSE | DANGER | UNCLEAR`.
  - **BETTER:** "Good. Please complete all your medicines."
  - **SAME** (at or after the expected improvement day) or **WORSE:** "Please visit the health centre or see the doctor again. Press 1 to book a visit." → creates an `Appointment` at the patient's last booth, next day 10:00. **Never** "no need to visit."
  - **DANGER:** "This needs urgent care. Please call 108 now or go to the nearest hospital." Plus an alert to the original doctor (`doctor:<id>` toast) and a metrics flag.
  - **UNCLEAR:** ask once more; still unclear → flag for a human callback.
- "Stop calls" → plan inactive immediately.

**Demo trigger** (only when `DEMO_MODE` is not `false`; Docker runs with `NODE_ENV=production`, so don't gate on `NODE_ENV`): `POST /api/dev/followup/trigger` `{ planId, type: 'REMINDER' | 'CHECKIN' }` fires the next reminder or check-in now. Add a small "⏩ Day 2, 8:00 AM" button on the simulator page.

🛑 **STOP.** Suggested commit message: `feat(followup): reminder and check-in calls with conservative escalation`.

---

## Step A8: Stretch: real telephony, video, doctor voice

Only if time allows. Each item must stay behind a flag, with mocks remaining the default.

1. **Real telephony** (`telephony/exotel.ts` or `twilio.ts` + `telephony/real.ts` registration; read credentials with `requireKey('EXOTEL_TOKEN', ...)` or `requireKey('TWILIO_AUTH_TOKEN', ...)`. In `auto` mode, missing credentials fall back to the simulator): map the same script engine to the provider's webhooks. Play the cached TTS audio URLs (they must be publicly reachable, e.g. via a tunnel), gather DTMF/speech, and post results into the same `respond` logic. **Verify the provider docs; Indian numbers may require KYC.**
2. **Video:** a "Start video consult" panel with a WebRTC room link shown on both doctor and booth (any simple hosted WebRTC service, or a mock showing local webcam previews). Set `consultMode = VIDEO` so the prescribing rules unlock (A4).
3. **Doctor voice clone (R14):** needs `ELEVENLABS_API_KEY`; without it, the profile shows `<KeyNotSet />` and the standard voice is used. in the doctor profile, a consent checkbox + a 1–2 minute voice recording → ElevenLabs instant voice clone → store `Doctor.voiceId`. RX_EXPLAIN uses it only if `voiceCloneConsent` is true. The disclosure line still says it's an automated assistant.

🛑 **STOP.** Suggested commit message: `feat(stretch): real telephony adapter, video consult, consented doctor voice`.

---

## Step A9: Tests and demo polish

**Tests** (vitest):
- **R4:** no `RX_EXPLAIN` CallLog and no print page (404) before `signedAt`.
- **R5:** explainer output and call segments contain no medicine/alternative absent from the signed prescription.
- **R1:** rx-structurer output items ⊆ dictated medicines (fuzzy); an added fake item is dropped.
- **R8:** Ask-AI on a fact not in the case → `available:false`; any returned citation ref must exist.
- **R10:** a LIST_A medicine in an ASYNC first consult is blocked; it's allowed after switching to VIDEO.
- **R7:** SAME/WORSE/DANGER never produce a "no need to visit" message (scan the scripts).
- **R14:** every call script's first step is the disclosure.
- **Zero-key:** with no keys (providers `auto`), the queue and case view load. Ask-AI and dictation return 503 `KEY_NOT_SET`; manual prescription entry → sign → print works; an RX_EXPLAIN call reaches the simulator with captions only.

**Polish:**
- Hindi + Telugu call scripts checked by native speakers.
- Simulator works on a real phone over the LAN.
- Rehearse the doctor + phone parts of the demo (dictation, sign, print, call, teach-back, day-2 reminder).

🛑 **STOP.** Suggested commit message: `test(doctor,calls): hard-rule tests and demo polish`.
