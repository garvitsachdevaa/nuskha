# UI redesign, Phase 0: safety and functional fixes. Implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix the safety and functional bugs found in the UI review (spec §9) before any restyling begins. Covers Garvit's, Dev's and Abhinav's lists; Claude does all of it on `garvit/ui-redesign`.

**Architecture:** These are small, targeted fixes in existing files. Wherever logic can be pulled into a pure helper, it gets a vitest test (TDD). UI-only changes are checked by typecheck, lint and one manual run. Three things are left to later phases, because those screens are rebuilt there anyway:
- confirm dialogs for Revoke, Stop and Book
- de-duplicating access grants
- the queue's demographics line

**Tech stack:** Next.js 16 App Router, React 19, TypeScript, zod, vitest (root `pnpm test`), pnpm workspace.

**Git:** Claude runs no git commands that change state. The user commits once, at the end (Task 14).

---

## File map

| File | Change |
|---|---|
| `apps/web/lib/patient-speech.ts` (new) + `.test.ts` | Read-aloud text for the history page: latest **signed** visit, includes danger signs |
| `apps/web/app/patient/history/page.tsx` | Stop showing the AI complaint (R4/R1); use the helper |
| `packages/providers/src/speech/mock.ts`, `providers.test.ts` | Mock translator stops adding the `[lang]` prefix |
| `apps/web/components/booth/TalkScreen.tsx`, `app/booth/session/[id]/KioskFlow.tsx` | Tele-MANAS flag reaches the emergency screen |
| `apps/web/components/booth/IdentifyScreen.tsx` | Sex is required, with no `OTHER` default |
| `packages/clinical/src/questions.ts` + test, `data/questions/{GENERAL,FEVER_WARNING}.json` | Question audience (sex/age) filter |
| `packages/agents/src/question-planner.ts`, `packages/domain/src/booth-turn.ts` | Pass the patient's sex/age to the planner; set `MAX_QUESTIONS` default to 8 |
| `packages/agents/src/redflag.ts` | Tighter red-flag prompt (no over-flagging) |
| `apps/web/lib/gov-alert.ts` (new) + `.test.ts`, `app/api/gov/alerts/[id]/route.ts`, `components/gov/AlertActions.tsx` | Confirm/Dismiss need a reason and a second tap |
| `apps/web/app/page.tsx` | Key status and the phone simulator appear only in demo mode |
| `apps/web/components/doctor/CaseView.tsx` | No "Vitals: none recorded" when vitals exist; empty sections fold into one line |
| `apps/web/components/doctor/RxEditor.tsx` | Sign is disabled until it is ready, with the reasons shown |
| `apps/web/components/booth/{LanguagePicker,i18n-context,ConfirmationScreen,WaitingScreen}.tsx` | The 4 lint errors |
| `.env.example`, `docker-compose.yml` | `MAX_QUESTIONS=8`; document `NEXT_PUBLIC_OPERATOR_PIN` |

---

### Task 1: Patient history (no AI summary; read-aloud includes danger signs)

**Files:**
- Create: `apps/web/lib/patient-speech.ts`
- Test: `apps/web/lib/patient-speech.test.ts`
- Modify: `apps/web/app/patient/history/page.tsx:31-45, 62`

- [ ] **Step 1: Write the failing test**

```ts
// apps/web/lib/patient-speech.test.ts
import { describe, expect, it } from 'vitest';
import { historySpeech, type SpeechVisit } from './patient-speech';

const t = (key: string, vars: Record<string, string | number> = {}) =>
  `${key}${Object.keys(vars).length ? JSON.stringify(vars) : ''}`;
const fmt = (d: Date) => d.toISOString().slice(0, 10);

const unsigned: SpeechVisit = { date: new Date('2026-11-30T10:00:00Z'), prescription: null };
const signed: SpeechVisit = {
  date: new Date('2026-11-29T10:00:00Z'),
  prescription: {
    items: [{ medicineGeneric: 'Pantoprazole', instructions: 'Before breakfast' }],
    advice: 'Avoid spicy food',
    dangerSigns: ['Vomiting blood'],
    followUpDays: 7,
  },
};

describe('historySpeech', () => {
  it('reads the latest SIGNED visit, not the newest unsigned one', () => {
    const s = historySpeech([unsigned, signed], t, fmt);
    expect(s).toContain('2026-11-29');
    expect(s).toContain('Pantoprazole');
  });
  it('always includes danger signs, read before the advice', () => {
    const s = historySpeech([signed], t, fmt);
    expect(s).toContain('patient.history.dangerSigns');
    expect(s).toContain('Vomiting blood');
    expect(s.indexOf('Vomiting blood')).toBeLessThan(s.indexOf('Avoid spicy food'));
  });
  it('says "waiting" when nothing is signed', () => {
    expect(historySpeech([unsigned], t, fmt)).toContain('patient.history.waiting');
  });
});
```

- [ ] **Step 2: Run the test and check it fails**

Run: `pnpm vitest run apps/web/lib/patient-speech.test.ts`
Expected: FAIL, "Cannot find module './patient-speech'".

- [ ] **Step 3: Implement**

```ts
// apps/web/lib/patient-speech.ts
// OWNER: Garvit. Text for the patient "Read aloud" button on the history page.
// Safety (R4/R7): only signed prescriptions are read, and danger signs are always read.
type T = (key: string, vars?: Record<string, string | number>) => string;

export type SpeechVisit = {
  date: Date;
  prescription: {
    items: { medicineGeneric: string; instructions?: string | null }[];
    advice?: string | null;
    dangerSigns: string[];
    followUpDays?: number | null;
  } | null;
};

export function historySpeech(visits: SpeechVisit[], t: T, fmtDate: (d: Date) => string): string {
  const latestSigned = visits.find((v) => v.prescription);
  const parts: string[] = [t('patient.history.summary', { n: visits.length })];
  if (!latestSigned?.prescription) {
    parts.push(t('patient.history.waiting'));
  } else {
    const rx = latestSigned.prescription;
    parts.push(t('patient.history.visit', { date: fmtDate(latestSigned.date) }));
    parts.push(...rx.items.map((i) => `${i.medicineGeneric}. ${i.instructions ?? ''}`));
    if (rx.dangerSigns.length) parts.push(`${t('patient.history.dangerSigns')}: ${rx.dangerSigns.join('. ')}.`);
    if (rx.advice) parts.push(rx.advice);
    if (rx.followUpDays) parts.push(t('patient.history.followUp', { n: rx.followUpDays }));
  }
  return parts.filter((p) => p.trim()).join(' ');
}
```

- [ ] **Step 4: Run the test and check it passes**

Run: `pnpm vitest run apps/web/lib/patient-speech.test.ts`
Expected: 3 passed.

- [ ] **Step 5: Use it in the page and remove the AI complaint line**

In `apps/web/app/patient/history/page.tsx`:
- add `import { historySpeech } from '@/lib/patient-speech';`
- replace the whole `const spoken = [ … ].filter(Boolean).join(' ');` block (lines 31-45) with:

```ts
  const spoken = historySpeech(visits, t, (d) => fmtDate(d, lang));
```

- delete line 62, which shows the AI clinician summary to the patient (R4/R1):

```tsx
            {v.complaint && <p className="mt-1 text-base italic text-neutral-700">“{v.complaint}”</p>}
```

- [ ] **Step 6: Typecheck**

Run: `pnpm --filter @nuskha/web typecheck`
Expected: no errors. If `t`'s key type is narrower than `string`, change `T` in the helper to `Parameters<typeof t>`-compatible by typing it as `(key: never, …)`. The simpler fix is to keep the helper's `T` and pass `t as unknown as T` in the page.

### Task 2: Mock translator stops adding `[te-IN]`

**Files:** Modify `packages/providers/src/speech/mock.ts:42-47` and `packages/providers/src/providers.test.ts:140`.

- [ ] **Step 1: Change the test first**

```ts
    expect(await providers.translate().translate('hello', { from: 'en-IN', to: 'te-IN' })).toBe('hello');
```

- [ ] **Step 2: Run the test and check it fails**

Run: `pnpm vitest run packages/providers/src/providers.test.ts`
Expected: FAIL, expected "hello", received "[te-IN] hello".

- [ ] **Step 3: Implement**

```ts
// Mock mode returns the English text unchanged. A visible "[te-IN]" tag used to leak onto the
// printout and the patient app; the UI's TranslationPending state (Phase 1) shows untranslated text properly.
export const mockTranslate: Translator = {
  async translate(text) {
    return text;
  },
};
```

- [ ] **Step 4: Run the test and check it passes**

Run: `pnpm vitest run packages/providers/src/providers.test.ts`
Expected: all pass. Then run `pnpm test` and search the output for any other test that expected `[te-IN]`. Fix such a test the same way: expect the untouched text.

### Task 3: Tele-MANAS screen actually shows

**Files:** Modify `apps/web/components/booth/TalkScreen.tsx:22,67` and `apps/web/app/booth/session/[id]/KioskFlow.tsx:92-96`.

`booth-turn.ts:404` marks self-harm flags with `readBack.field === 'tele_manas'`. KioskFlow then reset the flag to `false` on every turn.

- [ ] **Step 1: Pass the flag from TalkScreen**

```ts
  onStateChange: (next: string, emergency: boolean, teleManas: boolean) => void;
```

```ts
    onStateChange(data.state, Boolean(data.emergency), data.readBack?.field === 'tele_manas');
```

- [ ] **Step 2: Use it in KioskFlow**

```tsx
        onStateChange={(next, emergencyFlag, teleManasFlag) => {
          setState(next);
          if (emergencyFlag) setEmergency(true);
          setTeleManas(teleManasFlag);
        }}
```

- [ ] **Step 3: Typecheck**

Run: `pnpm --filter @nuskha/web typecheck`. Expected: no errors. If `data.readBack` is typed without `field`, check `components/booth/api.ts`; it is `{ text, field }`.

### Task 4: Sex is required at Identify (no `OTHER` default)

**Files:** Modify `apps/web/components/booth/IdentifyScreen.tsx:176-204`.

- [ ] **Step 1: Choose sex first; enable "For whom" only once it is chosen**

Replace the `forWhom` step body (lines 178-195) with:

```tsx
      <main className="mx-auto flex min-h-[80vh] w-full max-w-3xl flex-col items-center gap-8 p-8">
        <BilingualPrompt primary={forWhomPrompt} english="Sex, then: for whom?" />
        <div className="grid w-full grid-cols-3 gap-3" role="radiogroup" aria-label="Sex">
          {(['MALE', 'FEMALE', 'OTHER'] as const).map((s) => (
            <BigButton key={s} onClick={() => setSex(s)} variant={sex === s ? 'primary' : 'ghost'} aria-pressed={sex === s}>
              {s[0] + s.slice(1).toLowerCase()}
            </BigButton>
          ))}
        </div>
        <div className="grid w-full grid-cols-2 gap-6">
          <BigButton onClick={() => { setForWhom('SELF'); setStep('confirm'); }} variant="primary" disabled={!sex}>
            {forSelf}
          </BigButton>
          <BigButton onClick={() => { setForWhom('FAMILY'); setStep('confirm'); }} variant="primary" disabled={!sex}>
            {forFamily}
          </BigButton>
        </div>
      </main>
```

If `BigButton` does not accept `aria-pressed`, drop that prop. Phase 2 replaces this screen with pictograms anyway.

- [ ] **Step 2: Stop defaulting in the read-back line**

```tsx
        english={`${name} · ${age} · ${sex ?? '—'} · ${forWhom} · ${phone}`}
```

- [ ] **Step 3: Typecheck.** Run `pnpm --filter @nuskha/web typecheck`; expected clean.

### Task 5: Pregnancy questions only for eligible patients

**Files:**
- Modify: `packages/clinical/src/questions.ts:19-26, 117-174`
- Modify: `packages/clinical/data/questions/GENERAL.json:7`, `FEVER_WARNING.json:12`
- Modify: `packages/agents/src/question-planner.ts:40-71, 122-134`
- Modify: `packages/domain/src/booth-turn.ts:298-313`
- Test: `packages/clinical/src/questions.test.ts`

- [ ] **Step 1: Write the failing test** (append to `questions.test.ts`)

```ts
describe('audience filter', () => {
  const base = { categories: ['GENERAL'], history: [], maxQuestions: 50, historySkipMonths: 12 };
  const askAll = (patient?: { sex?: 'MALE' | 'FEMALE' | 'OTHER'; age?: number }) => {
    const asked: string[] = [];
    for (let i = 0; i < 50; i++) {
      const q = nextQuestion({ ...base, asked, ...(patient ? { patient } : {}) });
      if (!q) break;
      asked.push(q.id);
    }
    return asked;
  };
  it('never asks a man about pregnancy', () => {
    expect(askAll({ sex: 'MALE', age: 45 })).not.toContain('pregnant_check');
  });
  it('never asks a 70-year-old woman about pregnancy', () => {
    expect(askAll({ sex: 'FEMALE', age: 70 })).not.toContain('pregnant_check');
  });
  it('asks a 28-year-old woman', () => {
    expect(askAll({ sex: 'FEMALE', age: 28 })).toContain('pregnant_check');
  });
  it('fitsPatient allows unknown age and sex', () => {
    expect(fitsPatient({ audience: { sex: 'FEMALE', minAge: 12, maxAge: 50 } }, {})).toBe(true);
  });
});
```

Add `fitsPatient` to the test's import from `./questions`.

- [ ] **Step 2: Run the test and check it fails**

Run: `pnpm vitest run packages/clinical/src/questions.test.ts`
Expected: FAIL, `fitsPatient` is not exported, and a pregnancy question is asked of a man.

- [ ] **Step 3: Implement in `questions.ts`**

Add to `QuestionItem`:

```ts
  /** Who may be asked. Unknown patient sex/age always passes (never hide a question on missing data). */
  audience?: { sex?: 'FEMALE' | 'MALE'; minAge?: number; maxAge?: number };
```

Add below `MS_PER_MONTH`:

```ts
export type PatientLite = { sex?: 'MALE' | 'FEMALE' | 'OTHER'; age?: number };

/** A question with sex FEMALE is skipped only for MALE (OTHER may be pregnant); age bounds apply when age is known. */
export function fitsPatient(q: Pick<QuestionItem, 'audience'>, p: PatientLite): boolean {
  const a = q.audience;
  if (!a) return true;
  if (a.sex === 'FEMALE' && p.sex === 'MALE') return false;
  if (a.sex === 'MALE' && p.sex === 'FEMALE') return false;
  if (p.age !== undefined && a.minAge !== undefined && p.age < a.minAge) return false;
  if (p.age !== undefined && a.maxAge !== undefined && p.age > a.maxAge) return false;
  return true;
}
```

In `nextQuestion`, add `patient?: PatientLite;` to the args type, and as the first line inside `for (const q of dedup) {` add:

```ts
    if (!fitsPatient(q, args.patient ?? {})) continue;
```

- [ ] **Step 4: Tag the two questions**

`GENERAL.json`:

```json
    { "id": "pregnant_check", "textEn": "Could you be pregnant right now?", "answerType": "YES_NO", "priority": 5, "audience": { "sex": "FEMALE", "minAge": 12, "maxAge": 50 } },
```

`FEVER_WARNING.json`:

```json
    { "id": "pregnant_now", "textEn": "Are you pregnant right now?", "answerType": "YES_NO", "historyKey": "CONDITION:pregnancy", "priority": 1, "audience": { "sex": "FEMALE", "minAge": 12, "maxAge": 50 } }
```

Keep each line's trailing comma or lack of one exactly as it was.

- [ ] **Step 5: Run the test and check it passes**

Run: `pnpm vitest run packages/clinical/src/questions.test.ts`
Expected: all pass. Make sure `fitsPatient` and `PatientLite` are re-exported from `packages/clinical/src/index.ts`. If the index uses `export * from './questions'`, nothing more is needed.

- [ ] **Step 6: The LLM planner respects the audience**

In `question-planner.ts`:
- add `patient?: PatientLite;` to `PlanInput`
- import `fitsPatient, type PatientLite` from `@nuskha/clinical`
- in `candidateBankQuestions`, add `if (!fitsPatient(q, input.patient ?? {})) return false;` as the filter's first line
- in `fallback`, pass `...(input.patient ? { patient: input.patient } : {})`
- add `patient: input.patient ?? {}` to the JSON sent to the LLM
- add a rule to `SYSTEM`: `'8. Never ask about pregnancy unless patient.sex is FEMALE or OTHER (or unknown) and age is 12–50 (or unknown).',`
- after the existing `source === 'generated'` handling, add a guard before returning a generated question:

```ts
  if (/pregnan/i.test(out.textEn) && !fitsPatient({ audience: { sex: 'FEMALE', minAge: 12, maxAge: 50 } }, input.patient ?? {})) {
    return fallback();
  }
```

- [ ] **Step 7: Pass the patient from the booth**

In `booth-turn.ts` `askNextQuestion`, add to the `planNextQuestion({...})` argument:

```ts
    patient: { sex: args.ctx.identify?.sex, age: args.ctx.identify?.age },
```

- [ ] **Step 8: Run the tests and typecheck**

Run: `pnpm vitest run packages/clinical packages/agents` and `pnpm -r typecheck`.
Expected: all pass. If `exactOptionalPropertyTypes` rejects `sex: undefined`, build the object with conditional spreads.

### Task 6: `MAX_QUESTIONS` default 12 → 8

**Files:** `packages/domain/src/booth-turn.ts:24`, `.env.example` (MAX_QUESTIONS line), `docker-compose.yml:55`.

- [ ] **Step 1:** `const MAX_QUESTIONS = Number(process.env.MAX_QUESTIONS ?? '8');`
- [ ] **Step 2:** `.env.example`: `MAX_QUESTIONS=8`. `docker-compose.yml`: `MAX_QUESTIONS: ${MAX_QUESTIONS:-8}`.
- [ ] **Step 3:** Tell the user their local `.env` still says 12, and that they can change it to 8.
- [ ] **Step 4:** Run `pnpm vitest run packages/domain`. Expected: pass. If a test assumed 12, set `process.env.MAX_QUESTIONS` in that test, not the default.

### Task 7: Red-flag agent stops over-flagging

**File:** `packages/agents/src/redflag.ts:4-13`.

- [ ] **Step 1: Replace `SYSTEM`**

```ts
const SYSTEM = [
  '#agent:redflag',
  'You may ADD red-flag matches missed by the deterministic rules.',
  'You can NEVER remove a deterministic flag (R2, safety).',
  '',
  'A red flag means the patient needs EMERGENCY care NOW (call 108), not a routine doctor review.',
  'Flag only when the text clearly describes an emergency, for example:',
  '- chest pain or pressure that is severe, crushing, or spreads to the arm, jaw or back, or comes with sweating or breathlessness',
  '- difficulty breathing at rest, blue lips, choking',
  '- fainting, fits, confusion, sudden weakness of one side, slurred speech',
  '- heavy bleeding, vomiting blood, black stools',
  '- thoughts of self-harm or suicide',
  'Do NOT flag common, non-urgent complaints such as: burning or acidity after food (heartburn), mild cough or cold,',
  'mild fever without danger signs, body ache, mild headache, constipation, itching.',
  '',
  'Output JSON: { extraFlags: [{ label, evidence }] }',
  '- label is a short English phrase (e.g. "Severe bleeding").',
  '- evidence is a short quote from the text that triggered it.',
  '- When unsure, output an empty list. The deterministic rules and the doctor are the safety net.',
].join('\n');
```

- [ ] **Step 2: Live check with the real key** (local `.env` has the gateway)

```bash
cd packages/agents && npx tsx -e "import {runRedflagAgent} from './src/redflag'; console.log(await runRedflagAgent('I have burning in my chest after food for three days')); console.log(await runRedflagAgent('chest pain spreading to my left arm and sweating'));"
```

Expected: first `[]`, second non-empty. The second case is already caught by the deterministic rules, so an empty list there is also acceptable.

### Task 8: Gov alert decisions need a reason

**Files:**
- Create: `apps/web/lib/gov-alert.ts`
- Test: `apps/web/lib/gov-alert.test.ts`
- Modify: `apps/web/app/api/gov/alerts/[id]/route.ts:10-13`, `apps/web/components/gov/AlertActions.tsx`

- [ ] **Step 1: Write the failing test**

```ts
// apps/web/lib/gov-alert.test.ts
import { describe, expect, it } from 'vitest';
import { AlertPatch } from './gov-alert';

describe('AlertPatch', () => {
  it('allows starting review without notes', () => {
    expect(AlertPatch.safeParse({ status: 'UNDER_REVIEW' }).success).toBe(true);
  });
  it.each(['CONFIRMED', 'DISMISSED'])('requires a reason for %s', (status) => {
    expect(AlertPatch.safeParse({ status }).success).toBe(false);
    expect(AlertPatch.safeParse({ status, notes: '  ' }).success).toBe(false);
    expect(AlertPatch.safeParse({ status, notes: 'Lab confirmed measles' }).success).toBe(true);
  });
});
```

- [ ] **Step 2: Run the test and check it fails**

Run: `pnpm vitest run apps/web/lib/gov-alert.test.ts`. Expected: FAIL, module not found.

- [ ] **Step 3: Implement**

```ts
// apps/web/lib/gov-alert.ts
// OWNER: Garvit. Body of PATCH /api/gov/alerts/[id]. Confirming or dismissing a signal is a
// public-health decision, so it must carry a written reason (audited with the alert).
import { z } from 'zod';

export const AlertPatch = z
  .object({
    status: z.enum(['UNDER_REVIEW', 'CONFIRMED', 'DISMISSED']),
    notes: z.string().max(2000).optional(),
  })
  .refine((b) => b.status === 'UNDER_REVIEW' || (b.notes?.trim().length ?? 0) > 0, {
    message: 'A reason is required to confirm or dismiss',
    path: ['notes'],
  });
```

- [ ] **Step 4: Run the test and check it passes.** Expected: 3 passed.

- [ ] **Step 5: Use it in the route**

In `route.ts`, delete the local `z.object({ status…, notes… })` schema, add `import { AlertPatch } from '@/lib/gov-alert';`, and parse with `AlertPatch.safeParse(...)` in the same place. Remove the `zod` import if it is now unused.

- [ ] **Step 6: Require a reason and a second tap in `AlertActions.tsx`**

Replace the file body from `export function AlertActions` down with:

```tsx
export function AlertActions({ alertId, next }: { alertId: string; next: string[] }) {
  const router = useRouter();
  const [notes, setNotes] = useState('');
  const [pending, setPending] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (next.length === 0) return null;
  const needsReason = (s: string) => s === 'CONFIRMED' || s === 'DISMISSED';

  async function change(status: string) {
    if (needsReason(status) && !notes.trim()) {
      setError('Write a reason first. It is saved with the decision.');
      return;
    }
    if (needsReason(status) && pending !== status) {
      setPending(status);
      return;
    }
    setBusy(true);
    setError(null);
    const r = await fetchJson(`/api/gov/alerts/${alertId}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ status, ...(notes.trim() ? { notes } : {}) }),
    });
    setBusy(false);
    setPending(null);
    if (r.ok) {
      setNotes('');
      router.refresh();
    } else setError('Could not update the alert. Refresh and try again.');
  }

  return (
    <div className="flex flex-col gap-2">
      <label className="text-sm font-medium" htmlFor={`notes-${alertId}`}>
        Reason (required to confirm or dismiss)
      </label>
      <textarea
        id={`notes-${alertId}`}
        value={notes}
        onChange={(e) => { setNotes(e.target.value); setPending(null); }}
        placeholder="Field visit, lab results, decision…"
        rows={2}
        className="w-full rounded-md border border-neutral-400 px-3 py-2 text-sm"
      />
      <div className="flex flex-wrap gap-2">
        {next.map((s) => (
          <button key={s} type="button" disabled={busy} onClick={() => change(s)}
            className={`rounded-md px-3 py-1.5 text-sm disabled:opacity-50 ${STYLE[s] ?? ''}`}>
            {pending === s ? `Tap again to ${LABEL[s]?.toLowerCase()}` : LABEL[s] ?? s}
          </button>
        ))}
      </div>
      <p className="text-xs text-neutral-600">No patient-level data is available or shared (R13).</p>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    </div>
  );
}
```

Also change `LABEL.CONFIRMED` from `'Confirm outbreak'` to `'Confirm signal'`. Phase 4 replaces this inline confirm with ConfirmDialog.

- [ ] **Step 7:** Run `pnpm --filter @nuskha/web typecheck`; expected clean.

### Task 9: Landing shows key status only in demo mode

**File:** `apps/web/app/page.tsx`.

- [ ] **Step 1:** Inside `Home()`, add `const demo = process.env.DEMO_MODE !== 'false';`. Render `<SystemStatus />` only when `demo`. Filter the phone-simulator role out of `ROLES` when `!demo`:

```tsx
  const roles = demo ? ROLES : ROLES.filter((r) => !r.href.startsWith('/dev/'));
```

Map over `roles` instead of `ROLES`. Phase 5 replaces this page with the public landing and `/ops`.

- [ ] **Step 2:** Typecheck; expected clean.

### Task 10: Doctor case summary stops contradicting itself

**File:** `apps/web/components/doctor/CaseView.tsx:185-189, 351-369`.

- [ ] **Step 1: Show captured vitals in the summary's vitals section when the AI summary has none, and fold empty sections**

Replace the `<Card>` that maps `SECTIONS` (lines 185-189) with:

```tsx
              <Card>
                {(() => {
                  const sections = SECTIONS.map(([key, title]) => {
                    let facts = c.package!.sections[key];
                    if (key === 'vitals' && facts.length === 0 && latestVitals) {
                      facts = [{ text: formatVitals(latestVitals), citations: [{ kind: 'vitals', ref: latestVitals.id, label: 'Captured vitals' }] }];
                    }
                    return { key, title, facts };
                  });
                  const filled = sections.filter((s) => s.facts.length > 0);
                  const empty = sections.filter((s) => s.facts.length === 0);
                  return (
                    <>
                      {filled.map((s) => <FactSection key={s.key} title={s.title} facts={s.facts} onOpen={open} />)}
                      {empty.length > 0 && (
                        <p className="py-2 text-sm text-gray-500">
                          Not mentioned: {empty.map((s) => s.title.toLowerCase()).join(', ')}.
                          {empty.some((s) => s.key === 'allergies') && ' Allergies not recorded. Ask before prescribing.'}
                        </p>
                      )}
                    </>
                  );
                })()}
              </Card>
```

If `Fact`'s citation type is narrower, cast the literal `kind` with `as const`. If the `latestVitals` declaration (line 132) comes after this JSX block in scope, it is already defined above the return, so nothing changes.

- [ ] **Step 2:** Typecheck; expected clean.

### Task 11: Sign button reflects readiness

**File:** `apps/web/components/doctor/RxEditor.tsx:471-482`.

- [ ] **Step 1: Compute pending items before the `return`** (after `const signed = …`; find where `signed` is defined)

```ts
  const pending: string[] = !rx || !form ? [] : [
    ...(form.rows.length === 0 ? [BLOCKER_TEXT.NO_ITEMS!] : []),
    ...(form.rows.some((r) => !r.confirmedByDoctor) ? [BLOCKER_TEXT.ROW_NOT_CONFIRMED!] : []),
    ...(!rx.doctor.hasSignature ? [BLOCKER_TEXT.NO_SIGNATURE!] : []),
    ...(!rx.preview ? [BLOCKER_TEXT.NO_PREVIEW!] : rx.previewStale || dirty ? [BLOCKER_TEXT.PREVIEW_STALE!] : []),
  ];
```

- [ ] **Step 2: Footer.** Show the list and disable Sign while anything is pending:

```tsx
          {pending.length > 0 && (
            <p className="me-auto text-sm text-gray-600">To sign: {pending.join(' · ')}</p>
          )}
```

Put that as the footer's first child, and change the Sign button's `disabled` to `disabled={!!busy || pending.length > 0}`. The server still enforces every blocker (R10 per-row checks included).

- [ ] **Step 3:** Typecheck; expected clean.

### Task 12: The 4 booth lint errors

**Files:** `components/booth/LanguagePicker.tsx:27`, `i18n-context.tsx:51-74`, `ConfirmationScreen.tsx:23,34-51`, `WaitingScreen.tsx:119`.

- [ ] **Step 1: LanguagePicker.** Delete `useMemo` from the import. Replace line 27 with nothing, and add at module level under `partitionLangs`:

```ts
const { primary, secondary } = partitionLangs();
```

- [ ] **Step 2: i18n-context.** Derive loading state instead of setting it synchronously in the effect. Replace the three `useState` lines and the effect with:

```tsx
  const [loaded, setLoaded] = useState<{ for: LangCode | null; tree: ResolvedTree; source: Ctx['source'] }>({
    for: null,
    tree: en as ResolvedTree,
    source: 'loading',
  });

  useEffect(() => {
    let cancelled = false;
    void fetchJson<ResolvedTree>(`/api/booth/i18n/${lang}`).then((r) => {
      if (cancelled) return;
      setLoaded(
        r.ok
          ? { for: lang, tree: r.data, source: r.data._source ?? 'static' }
          : { for: lang, tree: en as ResolvedTree, source: 'fallback-en' }, // zero-key: English
      );
    });
    return () => {
      cancelled = true;
    };
  }, [lang]);

  const loading = loaded.for !== lang;
  const tree = loaded.tree;
  const source: Ctx['source'] = loading ? 'loading' : loaded.source;
```

Keep the existing `useMemo<Ctx>` below, which reads `tree`, `loading` and `source`.

- [ ] **Step 3: ConfirmationScreen.** Start busy and drop the synchronous `setBusy(true)` from the effect path. Change line 23 to `useState(true)`. In `loadLines`, delete the first line `setBusy(true);`.

- [ ] **Step 4: WaitingScreen.** Change `We'll` to `We&apos;ll` on line 119.

- [ ] **Step 5:** Run `pnpm --filter @nuskha/web lint`. Expected: 0 errors (warnings allowed).

### Task 13: Document the operator PIN

**Files:** `.env.example`, `docker-compose.yml`.

- [ ] **Step 1:** Under the Clinical/app config section of `.env.example`, add:

```
NEXT_PUBLIC_OPERATOR_PIN=   # booth operator panel PIN; empty = demo PIN 1234 (set a real one outside demos; baked in at build time)
```

- [ ] **Step 2:** No compose change. `NEXT_PUBLIC_*` values are inlined at `next build`, so they have no runtime effect in compose. Note this next to the `.env.example` line (as above).

### Task 14: Verify everything, then hand over the commit

- [ ] **Step 1:** Run `pnpm test`. Expected: all pass. DB-backed tests need the local Postgres that is already running.
- [ ] **Step 2:** Run `pnpm -r typecheck` and `pnpm --filter @nuskha/web lint`. Expected: 0 errors.
- [ ] **Step 3: Manual check on http://localhost:3000** (the dev server is already running)
  - Patient (9000000001 / 123456) → Visits: no AI complaint line; Read aloud speaks danger signs.
  - Gov (dso@nuskha.dev) → Alerts: Confirm without a reason shows an error; with a reason, it asks for a second tap and then saves.
  - Doctor (dr.rao@nuskha.dev) → a case with vitals: no "None recorded" for vitals; empty sections fold into one line; Sign is disabled with the reasons listed.
  - Booth: Identify can't continue until sex is chosen.
- [ ] **Step 4:** The user creates the branch, if not yet done (`git checkout -b garvit/ui-redesign`, which keeps all uncommitted files), and commits. Message:

```
fix: phase 0 safety fixes before the UI redesign

- patient visits no longer show the AI clinician summary (R4/R1)
- read-aloud reads the latest signed visit and its danger signs
- mock translator no longer prints "[te-IN]" tags
- Tele-MANAS screen reachable again; sex required at booth identify
- pregnancy questions only for eligible patients; MAX_QUESTIONS 8
- red-flag agent no longer flags heartburn as chest pain
- gov alert confirm/dismiss require a reason and a second tap
- doctor summary no longer contradicts captured vitals; Sign gated
- landing hides key status outside demo mode; booth lint errors fixed
- also: OPENAI_BASE_URL gateway + root .env loading, design spec and plans

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

**Deferred, on purpose** (screens rebuilt in later phases):
- confirm + undo on Revoke, Stop reminders and Book; de-duplicating grants (Phase 5)
- queue demographics line (Phase 3: the queue reads age and sex from the patient record)
- emergency copy, spoken consent and the idle timeout (Phase 2)
- alert listener in the gov layout (Phase 4)
