# UI redesign Phase 3: doctor console, printout, phone simulator. Implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebuild the doctor console (spec §6.3), the A4 printout (§6.4) and the phone simulator (§6.5) on the Phase 1 foundations. Clinical logic, APIs and R-rule enforcement stay as they are; only the layout and UX change, plus the small UX-safety additions listed below.

**Architecture:**
- **`components/doctor/DoctorShell.tsx`:** top bar with the wordmark, Queue and Profile links, availability switch and user menu. It owns `me`.
- **Queue:** a DataTable grouped by urgency.
- **Case:** a three-pane workspace with a sticky header that pins allergies and the latest vitals.
- **Rx editor:** opens inside a Sheet drawer (60% wide) over the case.
- **Ask panel:** becomes a rail tab inside the case page, so it no longer covers content.
- **Source panel:** opens in a Sheet.

## UX-safety additions

1. **Start video asks first.** It goes through a ConfirmDialog, because changing consult mode changes which medicines R10 allows.
2. **Sign checklist.** It lists every blocker, including a client-side tick for "I checked the back-translation". The Sign button opens a confirm sheet showing the R9 fields.
3. **No silent discard.** Closing the editor with unsaved changes asks for confirmation. Clicking outside the drawer or pressing Esc does not close it.
4. **Access warning.** When 15 minutes or less of access is left, a banner says so.
5. **Signed banner.** After signing, a banner shows "Signed hh:mm IST by Dr …" with a Next case button.
6. **Queue patient line.** Name, age and sex come from the patient record (the API now returns sex and language). A leading "45M," style prefix is stripped from the AI complaint.
7. **AI marking (critic A3).** The AI case summary and translated patient words carry the AI badge. The R3 considerations block uses AIBlock with the exact label, collapsed by default, and its header never collapses.
8. **Demo controls in DemoDrawer.** The queue's demo-case buttons and the phone simulator's fast-forward controls only render in demo mode.

## Tasks

- [ ] **T1. DoctorShell + sonner toasts.** QueueView and CaseView use it. Delete `components/doctor/ui.tsx` once its users have moved over to the shared Countdown, UrgencyPill and useNow; `playAlert` moves to `components/doctor/alert.ts`.
- [ ] **T2. Queue.**
  - Stat strip (waiting, overdue, average wait), then a DataTable grouped Emergency, Priority, Routine.
  - Columns: urgency, patient, booth, complaint, language plus TranslationStatus, waiting time, SLA (Countdown bar), access chip shown only when under 2h, status.
  - Unopened rows are bold.
  - EmptyState when there are no cases.
  - SLA nudge as a Callout.
- [ ] **T3. Case workspace.**
  - Sticky header: patient identity, urgency, SLA, access, a New / Draft / Signed pill, pinned allergies, latest vitals.
  - Left pane: summary marked as AI, patient's words, highlights, facts, history.
  - Centre pane: vitals tiles and the reports viewer.
  - Right pane: an Ask rail with AI / Patient tabs, and the considerations AIBlock.
  - Action bar: Prescribe, Ask, Start video (confirm), Back to queue.
  - Lucide icons for citation chips.
  - SourcePanel in a Sheet.
  - Denied, loading and error states use the shared state components.
- [ ] **T4. Rx editor drawer.**
  - Stepper: Dictate, Review, Preview, Sign.
  - Rows restyled; M/A/N set with a segmented control using pictograms; R10 status cell with StatusPill; unclear rows get an amber rule.
  - Danger-sign chips.
  - Preview panel with two columns and the back-translation tick.
  - Sign checklist, plus a ConfirmDialog showing the R9 summary before signing.
  - Unsaved-close guard.
  - DictateButton restyled with no emoji.
- [ ] **T5. Profile, VideoPanel, SignaturePad, Notice.** Restyle, remove emoji, and replace the env-var copy.
- [ ] **T6. Print A4.**
  - DocumentShell header band: wordmark, department, facility, Rx number, a single date format through `fmt`.
  - Patient block with "Teleconsultation".
  - Medicine table: BilingualText rows, medicine name in `<bdi>`, DoseSchedule at print size.
  - Danger box, follow-up.
  - Footer: signature image, name, qualification, registration number and council, QR at 25 mm or larger, pharmacist box.
  - `[te-IN]` stripped with TranslatedText.
  - Labels come from the registry, with an English fallback.
- [ ] **T7. Phone simulator.**
  - Device frame with an incoming call screen: "Nuskha Health (AI assistant) · Govt helpline".
  - During the call: AI chip, timer, End / Mute / Speaker, live captions with `dir`.
  - Correct speaking / listening labels.
  - Demo controls outside the frame.
- [ ] **T8. Verify.** Typecheck, lint and tests pass. Screenshots at 1440×900 of queue, case, Rx drawer and profile; an A4 print preview; the phone at 390. The user commits.
