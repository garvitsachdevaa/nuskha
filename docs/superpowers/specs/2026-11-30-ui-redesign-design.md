# Nuskha UI/UX redesign: design spec

- Date: 2026-11-30
- Owner: Garvit (all UI/UX on branch `garvit/ui-redesign`)
- Inputs: five UI reviews, the lead direction and the critic pass in `../ui-review/` (outside the repo, kept for reference)
- Status: draft, waiting for owner review

## 1. Goal and scope

Replace the current UI, which looks like five prototypes and has been called "basic and childish", with one professional, calm and trustworthy system across every app:

- landing and login
- booth kiosk
- doctor console
- printout
- phone simulator
- government console
- patient app
- QR verify

Nothing is cut. The work is delivered in phases (section 10).

**Who does what.** Garvit restyles every app, including the booth (Dev's code) and doctor, print and phone (Abhinav's code). Dev and Abhinav fix only the functional bugs in their own code (section 9). They merge small and early, because Garvit is restyling the same files.

**Product decisions already made:**

| Topic | Decision |
|---|---|
| Branding | Text only. Our own Nuskha "N" monogram and wordmark, plus the line "Department of Health & Family Welfare, Telangana (pilot)". No State Emblem and no placeholder box. |
| Doctor free text sent to patients | AI translation. The doctor must tick the back-translation before signing. The patient sees a "Translated by AI" label (R14). |
| Languages | All 23 can be selected. In the 20 AI-draft languages, consent is operator-assisted: it is recorded as version `v1-draft` and the reviewed Hindi or English text is shown underneath (R12). |
| Print | A4 now. The 80 mm thermal layout comes later; the layout must stack so the thermal version is easy to add. |
| `/` | The public landing page. A "Demo launcher" link appears in the footer only when `DEMO_MODE=true`. |

**Out of scope (overengineered for this product):**
- voice auto-stop (VAD)
- a lint rule for logical CSS properties (a one-off grep fix instead)
- pseudo-locale QA
- dark mode
- endonym font subsetting
- a spoken language sheet
- gov "Present" mode

## 2. Principles

1. **Calm, clear, accountable.** It should look like a public utility (GOV.UK and NHS), not a startup. Staff consoles follow Linear and Stripe: neutral surfaces, hairline borders, dense tables and one accent. The printout should feel like ink on paper, signed.
2. **Colour only carries meaning:** emergency, priority, routine, signed, info and AI. Colour is never the only signal; there is always an icon and a word as well.
3. **No emoji anywhere.** Interface icons are line icons. Dose timing, food, tablet count, follow-up, 108 and sex use one monochrome pictogram set.
4. **Show provenance.** Show where data came from, how fresh it is, and what the AI produced.
5. **Multilingual by design.** No layout, test or component may assume Telugu, Hindi and English.
6. **Every screen has designed states:** loading, empty, error, key-not-set and translation-missing.
7. **The hard rules R1–R14 outrank aesthetics.** Where a choice conflicts with a rule, the rule wins. Section 8 lists the cases.

## 3. Foundations

### 3.1 Colour tokens (light only)

Raw scales live in `@theme`. Semantic aliases (shadcn names) use `@theme inline`, pointing at `:root` variables.

| Token | Value | Use |
|---|---|---|
| primary-50 / 100 | #ECF7F7 / #CFEDEC | selected rows, subtle fills |
| primary-600 | #127A80 | the accent: primary buttons, active nav (5.1:1 on white) |
| primary-700 | #0E5E63 | links, text on light fills (7.5:1) |
| primary-900 | #083B3E | headings in brand areas |
| ink / ink-2 | #0F1720 / #3B4754 | text / secondary text |
| muted | #64707D | the lowest-contrast text allowed, **only on surface or canvas** (4.7:1). On `subtle` use ink-2 |
| border | #DDE2E7 | decorative hairlines and card edges |
| border-input | #8A94A0 | **any boundary that is the only edge of a control**: inputs, keys, checkboxes, OTP boxes (3:1 or better) |
| subtle / canvas / surface | #EAEDF0 / #F6F7F9 / #FFFFFF | |
| emergency fg / bg / border | #B42318 / #FEF3F2 / #FDA29B | icon OctagonAlert |
| priority | #B54708 / #FFFAEB / #FEC84B | icon TriangleAlert |
| routine | #475467 / #F2F4F7 / border | icon Circle |
| success (signed, verified) | #067647 / #ECFDF3 | icon BadgeCheck |
| info | #175CD3 / #EFF8FF | KeyNotSet, notices |
| ai | #6941C6 / #F4F3FF | **marking only**: AI badge, 3px left rule, label text. AI content sits on the neutral surface |
| focus | 2px white inner + 2px #0E5E63 outer ring (double ring), offset 2px | every `focus-visible` |
| dataviz-seq | slate #CBD5E1 → #334155, every mark with a 1.5px #334155 stroke | radar counts |
| dataviz-cat | Okabe–Ito | radar clusters |

Red is reserved for emergencies and alerts. Amber is reserved for priority and warnings.

### 3.2 Typography

**Font families:**
- Noto Sans: Latin and all UI
- a Noto family for each script (section 4.3)
- Noto Sans Mono: registration numbers and IDs
- `font-variant-numeric: tabular-nums` on tables, timers and vitals

**Size scale:**

| Step | Staff and gov | Patient app | Kiosk |
|---|---|---|---|
| Display | 40 | 32 | 48 |
| H1 | 30 | 26 | 40 (prompt) |
| H2 | 24 | 22 | 32 |
| H3 | 20 | 20 | 28 |
| Body | 16 | 18 | 24 |
| Small | 14 | 16 | 18 |
| Caption | 12 (Latin only) | n/a | 16 (operator line) |

**Line height** is one table, chosen by script and size and applied with `:lang()` through script classes:

| Script | Body ≤20px | Body 24px | Headings ≥28px |
|---|---|---|---|
| Latin | 1.5 | 1.45 | 1.2 |
| Brahmic: Devanagari, Bengali (incl. as, mni), Gujarati, Gurmukhi, Kannada, Malayalam, Odia, Tamil, Telugu | 1.8 | 1.7 | 1.45 |
| Ol Chiki | 1.7 | 1.6 | 1.4 |
| Naskh (ks, sd) | 1.8 | 1.7 | 1.45 |
| Nastaliq (ur) | 2.0 and font-size ×1.1 | 1.9 | 1.6 |

Non-Latin text never goes below 14px (16px in the patient app and print body). It never gets `uppercase` or letter-spacing.

### 3.3 Spacing, size, radius, elevation, motion, layers

| Token | Values |
|---|---|
| Spacing | 4px base (Tailwind default) |
| Control heights | sm 32, md 40, lg 48, kiosk 72 |
| Minimum touch target | desktop 24, patient 48, kiosk patient 72, kiosk operator 48 |
| Radius | sm 6, md 8 (controls), lg 12 (cards), xl 16 (kiosk tiles), full (pills). Retire `rounded-2xl` |
| Elevation | 0 = hairline (the default); 1 = `0 1px 2px rgb(16 24 40/.06)`; 2 = popover `0 4px 12px /.10`; 3 = dialog or sheet `0 12px 32px /.16`. No shadows on kiosk buttons |
| Motion | 120 / 200 / 320 ms, `cubic-bezier(.2,0,0,1)` |
| Layers (z) | named `--z-nav`, `--z-overlay`, `--z-toast`, `--z-alert`, all above Leaflet. Replaces `z-[1000]` |

Every animation and pulse is wrapped in `motion-safe:`. Under reduced motion it becomes a static ring plus an icon.

**Density.** Each app shell sets `data-density="kiosk|comfortable|compact"`, which swaps the control-height and type tokens. That lets one component set serve every app.

### 3.4 Icons and pictograms

- **Interface icons:** `lucide-react`, stroke 1.75 at 20/24px, stroke 2 on the kiosk. Directional icons (back, next, chevrons, progress) mirror under `dir=rtl`.
- **Pictograms:** `components/shared/pictograms/*.tsx` holds monochrome inline SVG in the style of USP and FIP pharmacy pictograms:
  - morning, afternoon and night
  - before and after food
  - tablet count (1–4)
  - follow-up date
  - call 108
  - male, female and other
  - consent concepts: data, doctor, calls, map
  
  They are thermal-safe, every one has an `aria-label`, and they are reused by print, patient, booth and verify.

### 3.5 Brand

- **Wordmark:** "Nuskha" in Noto Sans SemiBold beside a rounded-square "N" monogram with a small notch. The monogram is an SVG in `components/shared/Wordmark.tsx`.
- **Service line:** "Free government teleconsultation".
- **Department line:** "Department of Health & Family Welfare, Telangana (pilot)".

## 4. Language system

### 4.1 Language registry (`packages/i18n`)

`LANG_META: Record<MessageLang, LangMeta>` holds, for each language:

| Field | Meaning |
|---|---|
| `code` | language code |
| `endonym` | the language's name in its own script |
| `englishName` | the English name |
| `script` | one of `latin`, `deva`, `beng`, `gujr`, `guru`, `knda`, `mlym`, `orya`, `taml`, `telu`, `olck`, `arab-naskh`, `arab-nastaliq` |
| `dir` | `ltr` or `rtl` (rtl for ur, ks, sd) |
| `status` | `reviewed` (te, hi, en) or `ai-draft` (the other 20) |
| `tts`, `stt` | whether any configured provider can speak or hear this language. Derived from provider capability tables, not hard-coded per UI |
| `patientUi` | true only where the `patient.*` keys exist. Today that is te, hi and en |
| `regions` | default regions, used for suggestions |

Also:
- `FULLY_SUPPORTED_LANGS` becomes `status === 'reviewed'`.
- `mni` stays in Bengali script, which is what `mni.json` contains (`script: 'beng'`).
- `ks` needs a check that Noto Naskh Arabic covers the Kashmiri-specific code points (U+0620, 0672, 06C4, 065B) before fonts are fixed. If it doesn't, use Noto Nastaliq Urdu for ks.

### 4.2 Language picker (one shared component)

`components/shared/language/LanguageChip` and `LanguageSheet`:

- **The chip** shows the current endonym, a speaker icon and a chevron. It does not use a globe icon, because the audience doesn't read it as "language".
- **Kiosk sheet** (full screen, 72px tiles):
  1. "Suggested" first, as large tiles: the region default for the centre and the most recent languages.
  2. All the other languages as endonym tiles, ordered by number of speakers.
  3. An "Other language: ask the operator" tile.
  
  Search is in the operator drawer only. Each tile carries its own `lang` and `dir` and renders in its own font.
- **Patient app sheet** (full-screen sheet): "Suggested" on top, then a search box that matches endonym, English name or code, then all 23. A language with `patientUi: false` shows the note "Shown in English for now" under its row. If chosen, the app uses English with a small patient-visible "Shown in English" line, and the call and booth language stay as chosen.
- **Desktop** (staff, gov, verify): the same list in a popover.
- **Persistence:** the choice is saved on the patient record, with a cookie as fallback.
- No per-language pills or tabs remain anywhere. `components/patient/LanguageSwitch.tsx` and the te/hi/en slabs in the booth `LanguagePicker` are deleted.

### 4.3 Fonts

Fonts are self-hosted variable woff2 files committed to `apps/web/app/fonts/` and loaded with `next/font/local`, so the build needs no network. Every family except Latin uses `preload: false` and a `unicode-range` declaration. Fonts are declared in each shell, not in the root layout, so only the scripts a page uses are downloaded.

| Family | Languages |
|---|---|
| Noto Sans (preload) | en and all UI |
| Noto Sans Telugu (preload in booth and patient) | te |
| Noto Sans Devanagari (preload in booth and patient) | hi, mr, ne, kok, mai, doi, brx, sa |
| Noto Sans Bengali | bn, as, mni |
| Noto Sans Gujarati / Gurmukhi / Kannada / Malayalam / Oriya / Tamil | gu / pa / kn / ml / or / ta |
| Noto Sans Ol Chiki | sat |
| Noto Naskh Arabic | ks, sd (Nastaliq fallback for ur) |
| Noto Nastaliq Urdu | ur |
| Noto Sans Mono | IDs, registration numbers |

Printing waits for `document.fonts.ready` before calling `print()`.

### 4.4 Right-to-left, digits and two-language text

**Right-to-left.**
- The kiosk sets `lang` and `dir` on the KioskShell container, because the language can change mid-session.
- The patient app and print set them on their shell or page root.
- The root `<html>` keeps `lang="en"` for staff.
- Physical classes (`ml/mr/pl/pr/left/right/text-left/right`) are replaced with logical ones in booth, patient, print and verify, as a one-off grep.

**Digits** (an R9 and safety rule).
- One helper, `apps/web/lib/fmt.ts`, provides `fmtDate`, `fmtTime`, `fmtDateTime`, `fmtDose` and `fmtRel`.
- Dates, times, doses, vitals, IDs and phone numbers always use `-u-nu-latn` and `Asia/Kolkata`. Month and weekday names may be localised; digits never are.
- These values render inside `<bdi dir="ltr">`.
- The helper replaces `lib/patient.ts` formatting and the ad-hoc `toLocale*` calls in `CaseView` and elsewhere.

**Two-language text.**
- `BilingualText` takes the patient-language line and the English line. Each line gets its own `lang` and `dir`.
- The patient-language line comes first.
- The two lines are stacked, never side by side, below 720px and in print.

### 4.5 Translation states

- **`TranslationPending`.** A missing key, or a missing translation of doctor text, shows clean English with a small note: "Translation pending" for staff, "Shown in English" for patients. It is logged. A raw tag such as `[te-IN]` must never render. The root cause, the mock translator's prefix in `packages/providers`, is fixed so mock mode returns the English text marked as untranslated.
- **`TranslationStatus` badge** (staff only). A neutral "Translation under review" chip beside the language for `ai-draft` languages. It appears in the booth operator line, the doctor case header and the gov views.
- **"Translated by AI".** A label on doctor free text in the patient app, on print and in the phone transcript (R14).

### 4.6 Consent and voice in draft languages

**Consent in `ai-draft` languages** (decision from section 1):
- The consent screen shows the draft text plus the reviewed Hindi or English text underneath, in BilingualText.
- The operator confirms the consent verbally with the patient, then taps "Consent explained by operator".
- It is stored with `textVersion: 'v1-draft'` and method `OPERATOR_ASSISTED`. This needs a schema enum change in `packages/db`, owned by Garvit.
- Emergency text follows the same pattern.

**Languages without speech** (`tts: false`). The kiosk shows "Operator: please read this aloud" in the operator line, and hides the VoiceOrb "speaking" state. In mock mode, the speaking state is shown only when audio actually plays.

**Phone calls** in a language without speech fall back to the patient's second language if one is saved. Otherwise they use Hindi, with the operator or doctor informed.

**Ask-patient** (doctor to patient) in a language that can't be translated or spoken shows the doctor "Text only: the operator will read it".

## 5. Component layer

**Locations:**
- `apps/web/components/ui/`: shadcn, copied in and owned by Garvit
- `apps/web/components/shared/`: hand-built pieces
- `components/booth/ui.tsx` and `components/doctor/ui.tsx` are deleted after migration

**shadcn (Radix + cva, pinned in the lockfile).** Button (primary, secondary, ghost, danger, and the kiosk size), Badge, Card, Tabs, Dialog, Sheet, DropdownMenu, Popover, Tooltip, Select, Checkbox, Switch, Toast (sonner), Table, Skeleton, Command (for language search).

**Shared modules:**

| Component | Purpose |
|---|---|
| Wordmark, GovLine | brand |
| AppShell variants | StaffShell (doctor, gov), KioskShell, PatientShell, DocumentShell (print, verify) |
| StatusPill | icon + word + tone. Covers urgency, signed, verified, online and alert status |
| Callout | critical / warning / info / AI. **AIBlock** builds on it: a violet badge, a 3px rule and the exact R3 label |
| KeyNotSet | info tone, staff only. Names the key, the feature and the fix. Patients get a neutral fallback |
| TranslationPending, TranslationStatus | section 4.5 |
| EmptyState, ErrorState | icon, one sentence, a next action, retry |
| Countdown | text, chip and bar forms (SLA and access). Screen readers hear it once a minute, not every second |
| Stepper / Timeline | kiosk progress dots, Rx stepper, alert history |
| ConfirmDialog | optional required reason. Used for gov alerts, revoke access, stop reminders, restart session, start video and sign |
| UndoSnackbar | |
| DataTable | sticky header, numeric alignment, grouped headers, empty/loading/error rows. Turns into cards below 640px |
| StatTile | value, delta, source and freshness |
| FreshnessChip | "Live · updated 14:32 IST" |
| EnvironmentBadge | "Demo data" |
| DemoDrawer | everything demo-only, rendered only when `DEMO_MODE` is on |
| DoseSchedule, MedicineCard | pictogram row plus labels. Shared by print, patient, verify and RxEditor |
| MapShell, MapLegend, PrivacyNote | gov maps |
| LanguageChip, LanguageSheet, BilingualText, Bdi | section 4 |
| OTPInput, ChoiceCard, ChipGroup | patient login and booking |
| Kiosk set (`components/booth/`) | BigButton, VoiceOrb, ReadBackCard, Keypad, LanguageTile, FullScreenAlert, OperatorDrawer |
| Doctor set (`components/doctor/`) | CitationMarker, SourcePanel (rail), VitalTile, SignChecklist |

## 6. Per-app design

### 6.1 Landing, login and ops

- **`/` (public).**
  - Top bar: wordmark, department line, and Patient login (primary) plus Staff login (secondary).
  - Hero: a one-line promise and the service line.
  - "How it works" in 3 steps with pictograms: visit the booth, a government doctor reviews, then medicines and calls arrive in your language.
  - "Find a health centre", which lists booths.
  - Footer: privacy, the AI disclosure (R14), and the language chip.
- **`/ops`** (staff, or `DEMO_MODE`): SystemStatus (key status) and the role launcher move here.
- **`/login`** (staff): email and password in a centred card. Demo accounts sit in the DemoDrawer.
- **`/patient/login`** (localised): language sheet with a suggestion → phone number → Send OTP → masked number + 6-box OTP + 30-second resend → "Who is this for?" choice cards. The PWA `start_url` points here. Errors are localised.

### 6.2 Booth kiosk (`data-density="kiosk"`, 1280×800)

The vertical budget for fixed chrome is 140px or less.

**KioskShell:**
- **Top bar, 72px.** Centre name, then the step progress as pictogram dots with "step 3 of 6", which is spoken. Session timer and the language chip sit on the right.
- **Bottom bar, 68px.** Back on the left, a large "Listen again" in the centre, and Operator on the right.
- **Operator strip, 28px**, inside the bottom bar. One English line: the current state, flags and the TranslationStatus badge.

**Screen template:**
- a prompt in the patient's language (40px; 32px when the text is long)
- one answer zone
- at most 2 actions
- every prompt is spoken through TTS when `tts` is available; otherwise the operator line says "please read aloud"

**Screens:**

| Screen | Design |
|---|---|
| Attract / home | Wordmark, centre, operator name, today's count, "Start" (72px). No emoji, no marketing link |
| Language | The kiosk language sheet (section 4.2). A spoken greeting rotates through the suggested languages |
| Consent | The versioned short text (`v1-short`, recorded as is, not a visual cut-off), spoken, with concept pictograms. **Yes and No have equal weight**: same size, both neutral-filled, check and X icons (R12, not nudging). "Read full text" expands. Draft languages follow section 4.6. Declining shows a localised end screen |
| Identify | Name by voice, read back, with an operator-typed fallback in the drawer. Sex is its own screen with pictograms (**no default**). Age and phone use a numeric Keypad. Ends on a summary card where each field can be edited |
| Talk | VoiceOrb with idle ("Tap to speak"), listening (level meter, timer, 45-second cap, spoken "tap when done"), thinking, and speaking (waveform + "AI voice" tag, R14) states. Tap to start, tap to stop. The first question is shown and spoken. Patient and AI bubbles are labelled |
| Vitals | Patient side: calm pictogram and spoken transition. Operator side (wider): Keypad entry, unit inside each field, normal range as helper text, out-of-range highlight, device badge, "Unavailable" for each field. **No placeholder numbers.** Can be skipped with a reason |
| Reports | Large camera and upload zone, thumbnails open in place (no new tab), secondary "Skip" |
| Confirmation (R6) | ReadBackCard: "We heard", the value large, a replay button, then "Yes, correct" and "Change" (change re-records with a tap-to-talk VoiceOrb). Dot progress, with Back to earlier lines |
| Waiting | Calm full card: the doctor's name and initials avatar once assigned, a "Doctor reviewing" step, and an ETA. A doctor's question takes over with the VoiceOrb, and "Sent ✓" confirms the answer. Prescription ready → a localised printing screen |
| Emergency (R2) | Full red band, pictogram, localised title, 20px English reason ("RED FLAG: chest pain + sweating: call 108 now"). **Operator alert does not depend on the headset**: the operator strip flashes, the tab title flashes, a Notification API alert fires, and audio plays only when no headset is in use. A logged "108 called ✓" acknowledgement silences it. Tele-MANAS is a calm-blue variant |
| Operator drawer | Always English. Transcript, state, flags, Back / Skip / Replay / Pause / Take over (typing) / change language / search languages. Destructive actions use ConfirmDialog. The PIN comes from an environment variable |
| Idle timeout | Depends on state. Paused in WAITING and EMERGENCY. Elsewhere: a warning at 90 seconds with "I'm still here", then the operator confirms the wipe (WCAG 2.2.1 lets the user extend) |

### 6.3 Doctor console (`compact`, 1440×900)

**StaffShell top bar:** wordmark, Queue, Profile, availability Switch, name and avatar menu.

**Queue:**
- Stat strip: waiting, overdue, average wait.
- DataTable grouped Emergency → Priority → Routine, with counts. Rows are 44px.
- Columns: urgency pill, patient (name, age and sex from the patient record), booth, complaint, language plus TranslationStatus, waiting, and SLA as a Countdown chip and bar ("12m left", grey → amber at 50% → red when overdue). Access shows only as a chip when under 2h. Status.
- Unopened rows are bold. A demographic mismatch shows a warning icon.

**Case workspace:**
- **Sticky header:** identity, urgency, SLA, access, a New / Draft / Signed pill, and **allergies plus the latest vitals pinned**, so they stay visible while the Rx drawer is open.
- **Left pane:**
  - the AI summary inside AIBlock (badge + R3 label), with numbered citations [1]
  - patient words: the original-language text plus the AI translation marked as AI
  - red-flag highlights
  - facts, with empty facts folded into one line
  - allergies: "Not recorded" in amber, which is not the same as "no known drug allergies"
- **Centre pane:** VitalTiles with units, source and time; reports.
- **Right rail:** tabs Ask AI / Ask patient (pushes content, does not overlay). R8 answers show "Not available · Not found in this case's records · Ask the patient?". The AI considerations AIBlock sits below, collapsed, with a header that never collapses.
- **Action bar:** primary Prescribe on the right; ghost buttons for Ask, Dictate and Start video (with ConfirmDialog and the new consult mode shown). Refer is hidden.
- **Signed:** a success banner "Signed 01:32 IST by Dr. A. Rao", View prescription, and Next case.

**Rx drawer** (60% width, case still visible behind it):
- Stepper: Dictate → Review → Preview → Sign.
- Rows in a compact table: medicine combobox, strength, dose, M/A/N segmented control (with pictograms), food, days, and an R10 status cell (✓, or ⛔ with the reason and "Switch to video").
- Rows the dictation marked unclear get an amber left rule.
- Preview shows the patient-language text and the back-translation side by side, with a required "I checked the back-translation" tick.
- SignChecklist ("3 of 5 ready") keeps Sign disabled until everything is done. Signing opens a confirm sheet with the R9 fields.
- Closing with unsaved changes asks for confirmation. Removing a row offers undo.
- Skeleton while loading.

**Profile:** qualification, registration number, council and verification status. The signature is a real image with a re-draw option. The voice-clone consent copy no longer names environment variables.

**States:** key-not-set on Dictate and Ask AI; Ask patient always works. A warning banner when access has 15 minutes left.

### 6.4 Print (A4, DocumentShell)

- **Header band:** wordmark, department line, facility name and code, Rx number, and one date format (via `fmt`).
- **Patient block:** name, age and sex, and "Teleconsultation" (R9).
- **Medicine table:**
  - the patient-language label first, English second (BilingualText)
  - medicine name always in English, inside `<bdi>`
  - DoseSchedule: 18 mm M/A/N cells with tablet pictogram and count, a food pictogram, and duration
- The danger-signs box keeps its black-bordered ⚠ treatment. The follow-up text is never "no need to visit" (R7).
- **Footer:** signature image, name, qualification, registration number and council, QR code (25 mm or larger), and a pharmacist box (dispensed by, date, substitution).
- Pure black ink. Body text 10pt or larger, patient-language text 12pt or larger. `break-inside: avoid` on rows.
- Labels come from the i18n registry; the HI/TE/TA-only table goes. Missing translations use TranslationPending (English plus a note).
- Right-to-left pages mirror, but medicine and dose cells stay left-to-right.

### 6.5 Phone simulator

- Lives in a device frame on the page.
- **Incoming call screen:** "Nuskha Health (AI assistant) · Govt helpline", Accept and Decline.
- **In call:** a persistent "AI" chip, a timer, End / Mute / Speaker, and live captions in the patient's language (respecting `dir`). State labels match reality (speaking vs listening).
- The call language is the patient's saved language, with a fallback per section 4.6.
- Demo fast-forward and the language selector sit **outside** the frame, in a DemoDrawer panel.

### 6.6 Government console (`comfortable`, projector-friendly)

- **StaffShell:**
  - 56px top bar: wordmark, department line, "Demo data" EnvironmentBadge, FreshnessChip, user menu
  - grouped left nav: Operations (Overview, Doctors, Booths), Surveillance (Radar, Alerts with a count badge), Reports (Metrics)
  - nav becomes a drawer on mobile
  - body text 16px
  - the alert listener lives in the layout, so the banner and Alerts list refresh on every page
- **Overview (new landing page for admins):** 4 StatTiles (booths online, doctors available, open alerts, SLA breaches today) with source and freshness, plus a "Needs attention" list.
- **Radar:**
  - map takes 2/3 of the width (at least 560px tall)
  - side panel: active alert cards, cluster legend with counts, and a PrivacyNote ("Groups under 5 are hidden (k=5) · N areas / M cases suppressed"; `radarCells` must return the suppressed counts)
  - slate sequential circles with strokes and permanent labels; a red ring on alerted areas
  - when an alert arrives: a banner reading "Signal for review: Fever with rash, Kothapalli: 6 vs usual 3 (2.0×) · Review", the ring pulses 3 times (motion-safe) and then stays, an optional chime with a mute control, and `aria-live`
  - filters are reflected in the URL and have a Reset
- **Alerts:**
  - list (Open / Closed tabs) on the left, detail on the right
  - detail shows Observed | Usual | ratio as large numbers, a 5-window sparkline, a map snippet, a New → Under review → Confirmed/Dismissed stepper, and a timeline
  - Confirm and Dismiss go through ConfirmDialog with a **required reason** and the line "No patient-level data is available or shared"
- **Doctors:**
  - a pending-verification queue as cards, with the registry result and Approve / Reject
  - DataTable columns: doctor (name, qualification, registration number), specialty, language names, status dot, queue bar, today, and a grouped "Last 7 days" header (median response, SLA breaches)
  - clicking a row opens a drawer with details and the audit trail
  - Add doctor opens in a Sheet, with field-level errors
- **Booths:** MapShell with a legend, labelled pins and auto-fit. Table columns: status, last heartbeat, sessions, consults, emergencies, average wait.
- **Metrics:** tiles grouped Access / Quality / Follow-up, each with source and as-of time. Charts get a launch annotation and a 7-day default. Uses tokenised `ConsultsChart`.

### 6.7 Patient app (`comfortable`, phone first)

**PatientShell:**
- 56px app bar: wordmark, then "Govt. of Telangana · AAM", then the language chip
- bottom nav with 4 tabs and lucide icons: Today, Prescriptions, Book, Profile
- labels 14px or larger and allowed to wrap to 2 lines; a pill marks the active tab
- desktop: a centred 480px column with a left rail

**Today:**
- a full-width primary Listen button (56px), which reads the whole screen **including danger signs**
- a "Next dose" hero: time, medicine, DoseSchedule, food, and a large "I took it"
- Morning / Afternoon / Night groups, with "Taken 08:05" receipts, Missed and Calling states
- a persistent strip: "Danger signs: call 108"
- empty state: "Your prescription from Dr. Rao (30 Nov) has 1 medicine → View · Turn on reminder calls"
- a signed prescription offers to turn reminders on in the app

**Prescriptions:**
- the list shows only signed visits
- an unsigned visit shows only "Visit at AAM Kothapalli · waiting for doctor" (**R4**, with no AI summary)
- the detail page shows:
  - a signed header: doctor, qualification, registration number, date, and a "Verified" seal
  - MedicineCards
  - the danger-signs card second, with a call button
  - advice, with "Translated by AI" where it applies
  - follow-up
  - "Show to pharmacist", which opens a full-screen QR and the Rx ID

**Book:**
1. a translated specialty grid plus "Not sure"
2. booth
3. day chips, then time chips
4. review
5. confirmation, with Add to reminders and Cancel

**Profile:**
- Access: grants grouped by doctor and visit, with a relative countdown ("can see for 23 h"), an activity log (R11), and Remove → ConfirmDialog → Undo
- Reminders: edit times, and Stop → confirm
- language and log out

**States:** Read-aloud falls back to the browser's speechSynthesis or hides; patients never see KeyNotSet.

### 6.8 Verify (public, phone)

- **Status band:** Valid / Not found / Expired / Already dispensed.
- **Details:** patient initials, age and sex (no phone digits), Rx ID, facility, doctor with registration number and council, signed time, valid until, and plain-language frequency ("Morning and night"), the same encoding as DoseSchedule.
- **Not found:** a helpline number.

## 7. States catalogue (every app)

| State | Pattern |
|---|---|
| Loading | Skeleton shaped like the content. Never bare "Loading…" |
| Empty | EmptyState with a next action |
| Error | ErrorState with a plain sentence and Retry. Patients never see raw API text |
| Key not set | Staff: a KeyNotSet info callout (key, feature, fix). Patients and the kiosk: a neutral fallback (typed, operator-read, browser speech) |
| Translation missing | TranslationPending (section 4.5) |
| Draft language | TranslationStatus badge (staff) |
| Offline / realtime lost | A FreshnessChip turns amber with "Reconnecting…" |

## 8. Where the hard rules shape the design

| Rule | How the design follows it |
|---|---|
| R1 / R4 | The patient app never shows the AI summary. Unsigned visits show only the waiting state |
| R2 | Emergency takes over the whole screen and the operator alert does not depend on the headset |
| R3 | AIBlock carries the exact label, and its header never collapses |
| R6 | ReadBackCard |
| R7 | Follow-up copy is never "no need to visit" |
| R8 | "Not available" wording and numbered citations |
| R9 | Print fields and `fmt` digits |
| R11 | Access countdown and audit log |
| R12 | Consent buttons with equal weight, versioned short text, draft-consent flow |
| R13 | PrivacyNote with suppressed counts |
| R14 | "AI voice" tag, "AI assistant" call chip, "Translated by AI" |

## 9. Bugs fixed alongside the redesign

**Garvit (in this branch):**
- R4 complaint leak on patient visits (`app/patient/history/page.tsx`)
- `[te-IN]` mock prefix fixed at the root in `packages/providers`, plus TranslationPending
- danger signs missing from read-aloud, which also read the wrong visit
- gov alert confirm/dismiss with no reason, and the alert listener running only on the radar page
- radar sex defaulting to OTHER (`packages/domain/src/radar.ts:71`)
- one-tap revoke, stop and book, plus duplicate grants
- landing page shows key names
- `LanguageSwitch` hard-codes 3 languages
- `LANG_META` and the "fully supported" status
- the `OPERATOR_ASSISTED` consent method (schema)
- `fmt` digits and timezone
- signed Rx doesn't create Today items

**Dev (functional only, merged early):**
- Tele-MANAS reset (`KioskFlow.tsx:95`)
- operator PIN taken from an env var (Garvit adds it to `.env.example` and compose)
- `sex ?? 'OTHER'` in IdentifyScreen
- red-flag agent over-flagging "chest burning after food"
- pregnancy question asked to men and the elderly
- `MAX_QUESTIONS`
- lint errors

**Abhinav (functional only):**
- summary says vitals are missing while vitals exist (`CaseView.tsx:356`)
- Sign enabled while blockers exist (server rule already exists; the client needs to match)
- queue demographics mismatch (investigate)

## 10. Phases (all on `garvit/ui-redesign`, each phase reviewable on its own)

| Phase | Content |
|---|---|
| 0. Safety bugs | Garvit's list in section 9. Message Dev and Abhinav with theirs |
| 1. Foundations | tokens in `globals.css`, fonts, lucide, shadcn set, shared modules, pictograms, `LANG_META`, `fmt`, LanguageChip and LanguageSheet, BilingualText, translation states |
| 2. Booth | KioskShell and all screens |
| 3. Doctor + print + phone | |
| 4. Gov | |
| 5. Patient + verify + landing + login + ops | |
| 6. Polish | right-to-left grep fix, accessibility pass, thermal print layout |

Each phase gets its own implementation plan (writing-plans), and the guide's rules on when to commit apply. Garvit commits.

## 11. Verification

- `pnpm -r typecheck`, `pnpm lint` and the existing tests pass after every phase.
- `next build` succeeds with zero env vars and no network access (fonts are local).
- `docker compose up` still works on a fresh clone with no `.env`, and the mock demo runs end to end.
- A screenshot pass in Playwright for each app in **te, ur (right-to-left) and ml (long strings)**, at 1280×800 (kiosk), 1440×900 (doctor/gov) and 390×844 (patient/verify), plus an A4 print preview.
- An axe-core check on every app: no serious or critical violations. Manually check contrast for the tokens in section 3.1.
- A keyboard-only pass on doctor and gov, and a reduced-motion pass.
- A safety walkthrough for R1–R14 using the table in section 8.

## 12. Still to check during implementation

- Does Noto Naskh Arabic cover the Kashmiri code points? If not, ks uses Nastaliq.
- Should Manipuri later move to Meetei Mayek, which is Manipur's official script? Today mni stays in Bengali, matching its JSON.
- Font weight budget: check the total committed woff2 size; it should stay under about 6 MB.
