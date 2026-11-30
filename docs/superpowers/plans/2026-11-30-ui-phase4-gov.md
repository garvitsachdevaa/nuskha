# UI redesign Phase 4: government console. Implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebuild the government console to spec §6.6 on the Phase 1 foundations. It is designed for both desktop and a projector, follows R13 throughout (aggregates only, k-min suppression, no patient data), and shows the source and freshness of every number.

**Architecture:**
- **GovShell (in `app/gov/layout.tsx`):**
  - 56px top bar with the wordmark and department line, a Demo data badge, a live freshness chip, and a user menu showing the role and log out.
  - Grouped left nav: Operations (Overview, Doctors, Booths), Surveillance (Radar, Alerts with an open-count badge), Reports (Metrics).
  - On mobile, the nav moves into a Sheet drawer.
  - A global alert listener shows a "Signal for review" banner on every gov page and calls `router.refresh()`.
- **Pages:** server pages stay. Client islands are used only for maps, filters and actions.

## Tasks

- [x] **T1. Suppressed totals.** `radarCells` returns `suppressed: { groups, cases }` (test in `radar.test.ts`).
- [ ] **T2. `lib/gov.ts`.**
  - Grouped `GOV_NAV`.
  - A new `/gov/overview` page for GOV_ADMIN, which becomes that role's landing page. Surveillance officers keep the radar as their landing page.
- [ ] **T3. GovShell.** Top bar, grouped nav, mobile drawer, `GovLive` (realtime alert banner, freshness chip, refresh).
- [ ] **T4. Overview.**
  - Four StatTiles, each with source and as-of time: booths online, doctors available, open signals, SLA breaches today.
  - A "Needs attention" list: pending verifications, open signals, offline booths, SLA breaches.
- [ ] **T5. Radar.**
  - Map takes 2/3 of the width; a right rail shows active signals, the legend and a privacy card with k and the suppressed totals.
  - Map styling: one slate count scale with strokes, permanent area labels, a red ring on alerted areas.
  - Filters are kept in the URL and have a Reset.
  - The table becomes a DataTable that includes alert status.
- [ ] **T6. Alerts.**
  - Open / Closed tabs.
  - Alert cards show large Observed / Usual / ratio numbers, a status stepper, the notes timeline and a "View on map" link.
  - Confirm and Dismiss go through ConfirmDialog with a required reason and the R13 line.
  - Wording: "Signal", never "Outbreak".
- [ ] **T7. Doctors.**
  - A pending-verification queue at the top. Verify asks for confirmation and then shows the registry result.
  - DataTable with language names, a status dot, a queue bar, today's count and a grouped "Last 7 days" header.
  - Add doctor opens in a Sheet, with errors shown on each field.
- [ ] **T8. Booths.**
  - Map with a legend, labelled pins, and bounds that fit all booths.
  - DataTable with a title-case StatusPill.
- [ ] **T9. Metrics.**
  - Tiles grouped into Access, Quality and Follow-up, each group with its source and as-of time.
  - Chart in the brand teal, with a 7- / 14-day toggle.
- [ ] **T10. Verify.** Typecheck, lint and tests pass. Screenshots at 1440 for each page, plus the overview at 390. The user commits.

**Out of scope:**
- per-window alert sparkline: the API has no history yet
- booth heartbeat: no field in the schema
- Present mode
