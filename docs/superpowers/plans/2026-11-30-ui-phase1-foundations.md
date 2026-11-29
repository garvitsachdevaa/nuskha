# UI redesign Phase 1: foundations implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the shared base every app redesign uses. Phases 2–5 then only compose these pieces; they invent no new styles. The base covers:
- tokens, self-hosted Noto fonts for all scripts, icons
- shadcn-style primitives and shared clinical components
- pictograms, the language registry, the digits/time formatter
- the language picker and the translation states

**Architecture:**
- **Tokens:** Tailwind v4 `@theme` in `apps/web/app/globals.css`. Raw scales, semantic aliases and clinical aliases, plus per-script `:lang()` line-heights and a `data-density` attribute.
- **Fonts:** self-hosted woff2 under `apps/web/public/fonts/`, declared with `@font-face` + `unicode-range` in `app/fonts.css`. This deliberately replaces the spec's `next/font/local` (spec §4.3). One `next/font/local` call per subset cannot express Google's unicode-range split. Plain `@font-face` gives the same results: offline build, and lazy download per script, because the browser only fetches a face when its range appears on the page.
- **Primitives:** shadcn-style components in `apps/web/components/ui/`, built on Radix + cva + `cn()`.
- **Shared pieces:** clinical components in `apps/web/components/shared/`.
- **Language metadata:** lives in `packages/i18n` (`LANG_META`).
- **Gallery:** a demo-only page at `/dev/ui` shows every component in en, te, ur (RTL) and ml (long text). It is the visual check, and it is the page the owner looks at.

**Tech stack:** Next.js 16, React 19, Tailwind 4.3, Radix UI, class-variance-authority, clsx, tailwind-merge, lucide-react, sonner, cmdk, vitest.

**Out of this phase:**
- app shells and screen rewrites (Phases 2–5)
- `OPERATOR_ASSISTED` consent enum (Phase 2, with the booth consent screen)

**Git:** no git writes by Claude. The user commits at the end (Task 12).

---

## File map

| Path | Responsibility |
|---|---|
| `scripts/fetch-fonts.mjs` | One-off, re-runnable script. Downloads the Noto woff2 files from Google Fonts at dev time and writes `public/fonts/*` and `app/fonts.css` |
| `apps/web/public/fonts/*.woff2` | Committed font files (offline builds) |
| `apps/web/app/fonts.css` | Generated `@font-face` rules |
| `apps/web/app/globals.css` | Tokens, base styles, script line-heights, density, focus ring, reduced motion |
| `apps/web/app/layout.tsx` | Imports fonts, preloads Latin |
| `apps/web/lib/cn.ts` | `cn()` = clsx + tailwind-merge |
| `apps/web/lib/fmt.ts` (+ test) | Latin digits and IST for clinical numbers: `fmtDate`, `fmtTime`, `fmtDateTime`, `fmtHHMM`, `fmtRel` |
| `apps/web/lib/patient.ts` | Re-exports `fmt` (same signatures), so callers keep working |
| `packages/i18n/src/lang-meta.ts` (+ test) | `LANG_META`, `langMeta()`, `scriptOf()`, `isRtl()`, `REVIEWED_LANGS` |
| `packages/i18n/src/index.ts` | Exports the above; `FULLY_SUPPORTED_LANGS` = reviewed only |
| `apps/web/components/ui/*` | button, badge, card, dialog, sheet, dropdown-menu, popover, tooltip, tabs, checkbox, switch, select, skeleton, table, sonner, command, input, textarea, label |
| `apps/web/components/shared/*` | Wordmark, StatusPill, Callout/AIBlock, KeyNotSetCallout, TranslationPending, TranslationStatus, EmptyState, ErrorState, Countdown, Stepper, ConfirmDialog, DataTable, StatTile, FreshnessChip, EnvironmentBadge, DemoDrawer, Bdi, BilingualText, language/LanguageChip + LanguageSheet, pictograms/*, DoseSchedule, MedicineCard |
| `apps/web/app/dev/ui/page.tsx` | Component gallery (404 unless `DEMO_MODE`) |

---

### Task 1: Dependencies

- [ ] **Step 1:** Stop the running `pnpm dev`, because Prisma's engine file is locked while it runs and `pnpm add` fails otherwise. Then run:

```bash
pnpm --filter @nuskha/web add lucide-react class-variance-authority clsx tailwind-merge sonner cmdk @radix-ui/react-slot @radix-ui/react-dialog @radix-ui/react-dropdown-menu @radix-ui/react-popover @radix-ui/react-tooltip @radix-ui/react-tabs @radix-ui/react-checkbox @radix-ui/react-switch @radix-ui/react-select @radix-ui/react-label
```

- [ ] **Step 2:** Restart `pnpm dev`. Expected: http://localhost:3000 still loads.

### Task 2: Fonts (offline, every script)

- [ ] **Step 1:** Write `scripts/fetch-fonts.mjs`:
  - For each family, request `https://fonts.googleapis.com/css2?family=<Family>:wght@400..700&display=swap` with a Chrome User-Agent, so the response contains variable woff2.
  - Parse each `@font-face` block: the subset comment, `unicode-range` and `src` url.
  - Keep only the `latin`, `latin-ext` and script subsets. Drop `cyrillic*`, `greek*` and `vietnamese`.
  - Download each file to `apps/web/public/fonts/<slug>-<subset>.woff2`.
  - Write `apps/web/app/fonts.css` with local urls.

  Families:
  - Noto Sans
  - Noto Sans Mono
  - Noto Sans Devanagari, Bengali, Gujarati, Gurmukhi, Kannada, Malayalam, Oriya, Tamil, Telugu, Ol Chiki
  - Noto Naskh Arabic
  - Noto Nastaliq Urdu

  Meetei Mayek is not included: `mni.json` is written in Bengali script.
- [ ] **Step 2:** Run `node scripts/fetch-fonts.mjs`. Expected: it prints each file and the total size. The total should stay under 6 MB; report it if larger.
- [ ] **Step 3:** Check that Naskh covers Kashmiri: confirm the downloaded Naskh `unicode-range` includes U+0620, U+0672, U+06C4 and U+065B. If it doesn't, ks uses the Nastaliq stack (Task 4 records this as `script: 'arab-nastaliq'` for ks).

### Task 3: Tokens and base CSS

- [ ] **Step 1:** Rewrite `apps/web/app/globals.css`:
  - `@import "tailwindcss"; @import "./fonts.css";`
  - `@theme`:
    - colour scales: teal, ink, emergency, priority, routine, success, info, ai, slate dataviz (spec §3.1)
    - `--font-sans` (Noto stack covering every script, then system-ui), `--font-mono`
    - radius sm 6, md 8, lg 12, xl 16
    - shadows e1, e2, e3
    - easing and durations
  - `:root`: the semantic variables `--background`, `--foreground`, `--card`, `--muted`, `--muted-foreground`, `--border`, `--border-input`, `--primary`, `--primary-foreground`, `--ring`, `--destructive`, and the clinical variables `--emergency{,-bg,-border}`, `--priority…`, `--routine…`, `--success…`, `--info…`, `--ai…`.
  - `@theme inline`: map them all to `--color-*`, so `bg-primary`, `text-muted-foreground`, `border-input`, `bg-emergency-bg` and so on work.
  - `@layer base`:
    - body uses background, foreground, font-sans and 16px
    - `*:focus-visible` gets the double ring (2px white + 2px primary-700)
    - `:where(:lang(...))` line-height per script, from one table, both body and headings (spec §3.2)
    - `[lang|=ur]` font stack puts Nastaliq first and font-size is ×1.1
    - Indic and Arabic text never takes `text-transform` or `letter-spacing` (reset under those `:lang`s)
    - `[data-density=kiosk|comfortable|compact]` sets `--control-h` and `--text-body`
    - `@media (prefers-reduced-motion: reduce)` turns off animation and transition durations
- [ ] **Step 2:** In `layout.tsx`, add `<link rel="preload">` for the Latin `noto-sans-latin.woff2` (as font, crossOrigin). Keep `<html lang="en">`.
- [ ] **Step 3:** Run `pnpm --filter @nuskha/web build` with no env vars. Expected: the build succeeds (no network fonts).

### Task 4: Language registry (`packages/i18n`)

- [ ] **Step 1: Write the failing test** `packages/i18n/src/lang-meta.test.ts`

```ts
import { describe, expect, it } from 'vitest';
import { LANG_META, isRtl, langMeta, REVIEWED_LANGS, scriptOf } from './lang-meta';
import { UI_LANGS } from './index';

describe('LANG_META', () => {
  it('covers every UI language exactly', () => {
    expect(Object.keys(LANG_META).sort()).toEqual([...UI_LANGS].sort());
  });
  it('marks only te/hi/en as reviewed', () => {
    expect([...REVIEWED_LANGS].sort()).toEqual(['en-IN', 'hi-IN', 'te-IN']);
  });
  it('knows RTL languages', () => {
    expect(['ur-IN', 'ks-IN', 'sd-IN'].every(isRtl)).toBe(true);
    expect(isRtl('te-IN')).toBe(false);
  });
  it('maps Manipuri to Bengali script (what mni.json contains)', () => {
    expect(scriptOf('mni-IN')).toBe('beng');
  });
  it('patient UI only where patient strings exist', () => {
    expect(Object.values(LANG_META).filter((m) => m.patientUi).map((m) => m.code).sort()).toEqual(['en-IN', 'hi-IN', 'te-IN']);
  });
  it('unknown code falls back to English meta', () => {
    expect(langMeta('xx').code).toBe('en-IN');
  });
});
```

- [ ] **Step 2:** Run `pnpm vitest run packages/i18n/src/lang-meta.test.ts`. Expected: FAIL (module missing).
- [ ] **Step 3: Implement** `lang-meta.ts`. Type:

```ts
{ code, endonym, englishName, script, dir, status: 'reviewed' | 'ai-draft', tts, stt, patientUi, regions: string[], speakersM: number }
```

  - Endonyms come from `@nuskha/contracts` `LANG_NAMES`.
  - `tts`/`stt` are true for the Sarvam-covered languages: bn, en, gu, hi, kn, ml, mr, or, pa, ta, te.
  - `patientUi` is computed as `'patient' in messages[code]`.
  - `speakersM` uses approximate Census 2011 figures, for picker ordering.
  - `regions` default `['TS']` for te/ur/hi/en, otherwise empty.
- [ ] **Step 4:** In `index.ts`, export the lang-meta API. Set `FULLY_SUPPORTED_LANGS = REVIEWED_LANGS` and update the comment. Check what uses it (`domain/src/i18n-resolve.ts`): that resolver must keep resolving all 23 (on-the-fly translation for drafts). If it uses `FULLY_SUPPORTED_LANGS` to mean "has a static JSON", switch it to `UI_LANGS`, so its behaviour stays exactly the same.
- [ ] **Step 5:** Run `pnpm vitest run packages/i18n packages/domain`. Expected: pass.

### Task 5: `fmt` (Latin digits, IST)

- [ ] **Step 1: Write the failing test** `apps/web/lib/fmt.test.ts`

```ts
import { describe, expect, it } from 'vitest';
import { fmtDate, fmtDateTime, fmtHHMM, fmtTime } from './fmt';

const d = new Date('2026-11-30T03:05:00Z'); // 08:35 IST
const LATIN = /^[\x00-\x7F -ɏऀ-෿؀-ۿ᱐-᱿\s.,:\-–/]*$/;
const NATIVE_DIGIT = /[०-९০-৯۰-۹٠-٩᱐-᱙௦-௯]/;

describe('fmt', () => {
  it.each(['te-IN', 'ur-IN', 'sat-IN', 'mr-IN', 'bn-IN', 'sd-IN'])('uses Latin digits for %s', (lang) => {
    for (const s of [fmtDate(d, lang), fmtTime(d, lang), fmtDateTime(d, lang), fmtHHMM('08:30', lang)]) {
      expect(s).not.toMatch(NATIVE_DIGIT);
      expect(s).toMatch(/\d/);
    }
  });
  it('uses IST', () => {
    expect(fmtTime(d, 'en-IN')).toMatch(/8:35/);
  });
  it('falls back to en-IN for unknown locales', () => {
    expect(() => fmtDate(d, 'xx-YY')).not.toThrow();
  });
  void LATIN;
});
```

- [ ] **Step 2:** Run it. Expected: FAIL.
- [ ] **Step 3: Implement** `fmt.ts`. Each function builds `Intl.DateTimeFormat(`${lang}-u-nu-latn`, { timeZone: 'Asia/Kolkata', … })` with a try/catch fallback to `en-IN-u-nu-latn`. `fmtRel(date, now)` returns "in 23 h" / "12 min ago" via `Intl.RelativeTimeFormat` with `-u-nu-latn`.
- [ ] **Step 4:** In `lib/patient.ts`, replace the three local formatters with `export { fmtDate, fmtDateTime, fmtHHMM } from './fmt';`.
- [ ] **Step 5:** Run the test and typecheck. Expected: pass.

### Task 6: `cn` and UI primitives (`components/ui/`)

- [ ] **Step 1:** `lib/cn.ts`: `export const cn = (...a: ClassValue[]) => twMerge(clsx(a));`
- [ ] **Step 2:** Write the primitives using the shadcn/ui source pattern (new-york style), on tokens only, with no raw Tailwind palette colours.

  `button.tsx` (cva):
  - variants: `primary`, `secondary` (outline on `border-input`), `ghost`, `danger`, `link`
  - sizes: `sm` (h-8), `md` (h-10), `lg` (h-12), `kiosk` (h-[72px] text-2xl), `icon`
  - `asChild` via Slot
  - a `loading` prop shows a spinner (`motion-safe:animate-spin`) and sets `aria-busy`

  The rest:
  - `badge.tsx`: neutral, primary, emergency, priority, routine, success, info, ai, outline
  - `card.tsx`: Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter, on a hairline border with no shadow
  - `dialog.tsx`, `sheet.tsx` (sides start/end/bottom using logical `inset-inline-*`), `dropdown-menu.tsx`, `popover.tsx`, `tooltip.tsx`, `tabs.tsx`, `checkbox.tsx`, `switch.tsx`, `select.tsx`, `label.tsx`
  - `input.tsx` and `textarea.tsx` on `border-input` (3:1)
  - `skeleton.tsx`
  - `table.tsx`: sticky header, `tabular-nums`
  - `sonner.tsx`: Toaster on tokens
  - `command.tsx`: cmdk, used by language search

  All overlays use the z tokens. All animations are `motion-safe:`. Directional spacing is logical only (`ps/pe/ms/me/start/end`).
- [ ] **Step 3:** Run `pnpm --filter @nuskha/web typecheck lint`. Expected: clean.

### Task 7: Pictograms and the dose schedule

- [ ] **Step 1:** In `components/shared/pictograms/index.tsx`, write monochrome inline SVGs: `Morning`, `Afternoon`, `Night`, `BeforeFood`, `AfterFood`, `Tablet`, `FollowUp`, `Call108`, `Male`, `Female`, `OtherSex`, `ConsentData`, `ConsentDoctor`, `ConsentCalls`, `ConsentMap`.
  - Each uses a 48×48 viewBox, `currentColor`, stroke 2.5, no fills that print grey.
  - Each takes `{ size?, title }` and renders `role="img"` + `<title>`.
- [ ] **Step 2:** `components/shared/DoseSchedule.tsx`. Props `{ frequency: '1-0-1', timing, labels: { morning, afternoon, night, beforeFood, afterFood, anyTime }, size?: 'sm'|'md'|'print' }`.
  - Renders three cells. An active cell shows the pictogram, the count as "×1" with Latin digits, and the label. An inactive cell is dashed and empty, with "—" for screen readers.
  - A food chip follows the cells.
  - `print` size uses 18 mm cells in black.
- [ ] **Step 3:** Write a test, `DoseSchedule.test.ts`, for its pure helper `parseFrequency('1-0-2') → [1,0,2]`, which handles bad input by returning `[0,0,0]`. Run it.
- [ ] **Step 4:** `MedicineCard.tsx`. Props `{ name, strength?, form?, dose, frequency, timing, durationDays, instructions?, alternatives?, translatedByAi?, labels }`.
  - The medicine name is wrapped in `<Bdi>`.
  - It uses DoseSchedule.
  - It shows the "Translated by AI" badge when the flag is set.

### Task 8: Shared building blocks (`components/shared/`)

Each is a focused file using only `ui/*` primitives and tokens.

| Component | Behaviour |
|---|---|
| `Wordmark` | SVG monogram (a rounded square, "N" with a notch) + "Nuskha"; optional `GovLine` with the department text; sizes |
| `StatusPill` | Props `{ tone: emergency\|priority\|routine\|success\|info\|ai\|neutral, icon?: LucideIcon, children }`. Always shows icon + word. Exports `UrgencyPill({ urgency })` with the fixed icon map (OctagonAlert / TriangleAlert / Circle) |
| `Callout` | Props `{ tone: critical\|warning\|info\|ai, title, children, action? }`. `AIBlock` = Callout tone ai with the fixed label "AI-generated considerations, not a diagnosis" (R3), a 3px start border in violet, and the body on the neutral surface |
| `KeyNotSetCallout` | Info tone: "{feature} needs {key}. Add it to .env and restart." Staff only. Also update `components/KeyNotSet.tsx` to render this, so the old call sites restyle for free |
| `TranslationPending` | Props `{ text, audience: 'staff'\|'patient' }`. Shows the English text with lang="en" plus a small note ("Translation pending" / "Shown in English"). Exports `isUntranslated(text)`, which detects the legacy `[xx-IN] ` prefix, and `stripLegacyTag(text)`, which removes it. Legacy DB rows render clean |
| `TranslationStatus` | Staff badge "Translation under review" for `status === 'ai-draft'` |
| `EmptyState` | Props `{ icon, title, body?, action? }` |
| `ErrorState` | Same, plus `onRetry` |
| `Countdown` | Props `{ until: Date, total?: number, variant: text\|chip\|bar }`. Ticks every 30s. Tone goes neutral → priority below 50% → emergency once overdue. Text is "12m left" / "4m overdue" (Latin digits). `aria-live="off"`, with an sr-only text that only updates per minute |
| `Stepper` | Props `{ steps: {label, icon?}[], current, variant: dots\|bar\|list }`. sr-only "Step 3 of 6" |
| `ConfirmDialog` | Props `{ title, body, confirmLabel, tone?, requireReason?: {label, placeholder}, onConfirm(reason?) }`. Confirm is disabled until the reason is non-blank. Built on Dialog |
| `DataTable<T>` | Props `{ columns: {key, header, cell, align?, className?}[], rows: T[], getKey, empty, loading?, onRowClick? }`. Below the `sm` breakpoint it renders cards (each column becomes a label/value pair) |
| `StatTile` | Props `{ label, value, delta?, source?, asOf?: Date, tone? }` |
| `FreshnessChip` | Props `{ at: Date, staleAfterMs }`. Shows "Live · updated 14:32 IST", turning amber with "Reconnecting…" when stale |
| `EnvironmentBadge` | "Demo data" (priority tone), rendered only when demo |
| `DemoDrawer` | A Sheet from the end side, opened by a small "Demo" button fixed at the bottom-end. Renders children only when `demo` is true (passed from the server via `/api/config` or a prop) |
| `Bdi` | `<bdi dir="ltr">` wrapper for numbers, IDs and medicine names |
| `BilingualText` | Props `{ primary: {text, lang}, english?: string, size? }`. Each line gets its own `lang` and `dir` from `langMeta`. Lines are stacked. English is secondary in muted-foreground. When `primary.lang` is en, it renders once |

### Task 9: Language picker

- [ ] **Step 1:** `components/shared/language/order.ts` exports `orderLanguages({ suggested: string[], variant })`. It returns `{ suggested: LangMeta[], rest: LangMeta[] }`:
  - suggested languages keep their given order and are de-duplicated
  - `rest` is sorted by `speakersM` descending for the kiosk, and by English name for the patient and desktop variants
- [ ] **Step 2:** Write `order.test.ts`: kiosk ordering, de-duplication, and that both lists together cover all 23 exactly once. Run it until it passes.
- [ ] **Step 3:** `LanguageChip`. Props `{ lang, onClick }`. Shows the endonym in its own `lang`/`dir`, a `Volume2` icon and a chevron, at 48px or more.
- [ ] **Step 4:** `LanguageSheet`. Props `{ open, onOpenChange, value, suggested, variant: kiosk|patient|desktop, onSelect(code), showSearch? }`.
  - **kiosk:** full screen. "Suggested" as 72px tiles, then the rest as tiles, then an "Other language: ask the operator" tile (`onSelect('other')`). Search only appears when `showSearch` is set (operator).
  - **patient:** bottom Sheet. Suggested, then a cmdk search (endonym, English name, code), then all languages. Any row with `patientUi: false` shows the hint "Shown in English for now".
  - **desktop:** Popover with a cmdk list.
  - Every row has `lang` and `dir`, shows the endonym and the English name, and marks the current language with a check.
- [ ] **Step 5:** Typecheck and lint.

### Task 10: Gallery `/dev/ui`

- [ ] **Step 1:** `app/dev/ui/page.tsx` (server). If `DEMO_MODE === 'false'`, it calls `notFound()`. Otherwise it renders a client `Gallery` with sections for:
  - tokens (swatches with names)
  - type scale in en, te, hi, ur, ml and sat
  - buttons (all variants and sizes, disabled, loading)
  - badges and StatusPill/UrgencyPill
  - Callout tones and AIBlock
  - KeyNotSetCallout, TranslationPending (staff and patient), TranslationStatus
  - EmptyState and ErrorState
  - Countdown (3 states), Stepper
  - ConfirmDialog with a required reason
  - DataTable (wide and narrow)
  - StatTile, FreshnessChip, EnvironmentBadge
  - pictograms, DoseSchedule (sm, md, print), MedicineCard
  - BilingualText (te and ur)
  - LanguageChip, plus LanguageSheet in all 3 variants
  - DemoDrawer and toast

  A top toolbar switches `lang`/`dir` on a wrapper (en / te / ur / ml) and `data-density` (kiosk / comfortable / compact).
- [ ] **Step 2:** Open http://localhost:3000/dev/ui in Playwright. Take screenshots at 1440 (en), 1440 (ur) and 390 (te). Check for:
  - text overflow
  - Telugu/Urdu glyphs actually rendering in Noto (not tofu or system fonts)
  - mirrored chevrons in RTL
  - a visible focus ring when tabbing

  Fix anything broken.

### Task 11: Make the whole app pick up the base

- [ ] **Step 1:** Remove raw `font-family` from the old `globals.css` body rule (done by the rewrite), so every existing page now renders in Noto.
- [ ] **Step 2:** Run the existing Playwright screenshot pass on 6 key pages (booth language, doctor case, gov radar, patient today, print, verify). Confirm nothing broke: no invisible text, no layout collapse. Restyling those pages is out of scope here.

### Task 12: Verify and commit

- [ ] **Step 1:** `pnpm test`: all pass.
- [ ] **Step 2:** `pnpm -r typecheck` and `pnpm --filter @nuskha/web lint`: 0 errors.
- [ ] **Step 3:** `pnpm --filter @nuskha/web build` with an empty env (`env -i PATH=$PATH pnpm --filter @nuskha/web build` in bash): succeeds.
- [ ] **Step 4:** The user commits:

```
feat(ui): design foundations (tokens, Noto fonts, primitives, shared components, language system)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```
