# Telugu booth strings — reviewer checklist

**For:** a native Telugu speaker from Telangana or Andhra Pradesh, ideally with some rural exposure.
**File to review:** `packages/i18n/src/te.json`
**Why this matters:** every string in this file is read aloud to a patient. R12 (consent) wording is legally binding. The demo primary language is Telugu (Shubham's story).

## Review rules

1. Prefer **plain spoken** words a village patient will understand over formal/Sanskritised equivalents.
2. Address the patient with the respectful plural (`మీరు`, not `నువ్వు`).
3. Keep brand names and short numerics in the original form: `నుస్ఖా`, `108`, `14416`.
4. **Consent wording (R12) must be semantically faithful to the English `v1` source.** If the meaning changes materially, bump the version to `v2` and leave `v1` as-is — never silently rewrite `v1`.

## Specific strings I'm less confident about

The following are likely-correct but could use a tune-up. Please tick ✓ if good as-is, ✎ with a suggested rewrite otherwise.

### Booth UI

| Key | Current | Note |
|---|---|---|
| `booth.greeting` | `నుస్ఖాకు స్వాగతం. మీ భాషను ఎంచుకోండి.` | "Welcome to Nuskha. Please select your language." |
| `booth.pressAndSpeak` | `బటన్ నొక్కి మాట్లాడండి` | Is "బటన్" (loanword) OK or should this be `మీట` / `గుండి`? |
| `booth.listening` | `వింటున్నాను…` | OK? |
| `booth.pleaseWait` | `ఒక్క క్షణం…` | OK? |
| `booth.vitalsTransition` | `ఇప్పుడు సహాయకుడు మీ బ్లడ్ ప్రెషర్ మరియు ఉష్ణోగ్రత తనిఖీ చేస్తాడు.` | `బ్లడ్ ప్రెషర్` is a loanword — leave as-is or translate to `రక్తపోటు`? |
| `booth.emergency.body` | `ఇప్పుడే సహాయాన్ని పిలుస్తున్నారు. సహాయకుడు 108కి కాల్ చేస్తారు.` | Must stay protocol-safe (no diagnosis, R1). |

### Identify

| Key | Current | Note |
|---|---|---|
| `booth.identify.forWhomPrompt` | `ఇది మీ కోసమా లేదా కుటుంబ సభ్యుని కోసమా?` | OK? |
| `booth.identify.forSelf` | `నాకోసం` | Two-syllable, scannable. OK? |
| `booth.identify.readback` | `{value}. ఇది సరైనదేనా?` | `{value}` stays verbatim — do not translate it. |

### Consent (R12 critical)

Please confirm these are **exact equivalents** of the English `v1`. If anything is semantically different, flag it.

| Key | Current | English `v1` |
|---|---|---|
| `consent.DATA.v1` | (long Telugu block) | "Nuskha will record what you say and your health readings so a government doctor can help you. Your information is kept safe and used only for your care. Do you agree?" |
| `consent.SHARE_DOCTOR.v1` | (long Telugu block) | "Can we share your health details with a government doctor for this visit? The doctor can see them only for a limited time. Do you agree?" |
| `consent.CALLS.v1` | | |
| `consent.RADAR.v1` | | |
| `consent.VIDEO.v1` | | |

### Operator panel (English-reading is fine)

These are shown to the booth operator (who can read), so translation quality matters less. Still flag if anything is misleading.

## What to do with suggestions

- Edit `packages/i18n/src/te.json` directly for small polish (idiomatic word swaps, article choice).
- For consent wording changes that alter meaning, **add a `v2` entry** instead of modifying `v1`. The code stays on `v1` until we promote with `textVersion: 'v2'`.
- Bump `_note` at the top of the file once reviewed:
  ```json
  "_note": "Native-speaker reviewed <YYYY-MM-DD> by <name>."
  ```
- Run `pnpm tsx scripts/warm-tts.ts te-IN` after edits so the demo's TTS cache reflects the polished wording.

## Other languages

The other 20 state languages also have `_note: "DRAFT TRANSLATION — AI-generated"` headers. They don't block the demo (Shubham's story is Telugu), but each needs the same review before any real patient uses them.
