# Claude Code Guide: Dev

**Scope:** real speech providers (Sarvam / ElevenLabs / OpenAI fallback), voice A/B test, clinical engine (red flags, question banks, specialty map), booth session state machine, voice turn pipeline, booth kiosk UI, vitals, report upload + OCR summary, confirmation read-aloud, case packaging + submit, booth waiting screen (live doctor questions, print).

> **How to use:** after Garvit's step G4 is on `main`, pull, create branch `dev/booth`, then tell Claude Code:
> *"Read `CLAUDE.md` and `docs/guides/dev.md`. Do step D<n> only. Stop when done."*

---

## Rules for the agent (read before every step)

1. **Never run `git add`, `git commit`, `git push`, `git merge`, `git rebase`, `git reset`, `git checkout -b`, `git stash` or anything that changes git state.** Read-only git is fine. The human commits.
2. **Do exactly one step, then STOP** with the STOP block below. Wait for `continue`.
3. **Owned paths:**
   - `apps/web/app/booth/**`, `apps/web/app/api/booth/**`, `apps/web/components/booth/**`
   - `packages/providers/src/speech/{sarvam,elevenlabs,openai-speech,audio,cache,real}.ts`, `packages/providers/src/ocr/{openai,real}.ts`
   - `packages/clinical/**` (except `data/medicines.json`, which is Abhinav's)
   - `packages/domain/src/session-machine.ts`, `booth-context.ts`, `booth-turn.ts`, `case-packaging.ts`
   - `packages/agents/src/{intake,considerations,answer-parser,redflag,report-summary,case-summary,correction,question-planner}.ts` and matching fixtures
   - booth keys (`booth.*`) in `packages/i18n/src/*.json`
   - `scripts/voice-ab.ts`
4. **Not yours:** Prisma schema, contracts, factory, next.config. If you need a change there, **stop and ask** (Garvit owns them). Exception: you may add **one import line** `import './speech/real';` (and `import './ocr/real';`) to `packages/providers/src/index.ts`.
5. Every provider keeps a working mock (used when `*_PROVIDER=mock`). The default mode is `auto`: real vendor if its key is set, otherwise the feature shows **"key not set"**.
7. **Keys:** never write a real key into any file. Read keys only through `requireKey('NAME', 'feature')` from `@nuskha/providers`, which throws `KeyNotSetError`. Wrap every booth API route in `withKeyHandling`. The booth must load and show `<KeyNotSet />` (never crash) when speech, translation or AI keys are missing. The app must still start with `docker compose up` and no `.env`.
6. Follow hard rules R1–R14 in `CLAUDE.md`. For the booth, the most important are **R2** (emergency), **R3** (no considerations in booth payloads) and **R6** (read-back).

**STOP template:**
```
🛑 STOP: Step D<n> complete.
Changed files: <list>
How to verify: <commands + expected result>
Needs your decision: <anything, e.g. a schema/contract change request for Garvit, or "nothing">
Suggested commit message: <conventional commit>
I have NOT run any git commands that change the repo. Please review, commit and push, then reply "continue".
```

---

## Before the repo is ready (no Claude Code needed)

While Garvit builds G1–G4:
1. Create **Sarvam** and **ElevenLabs** accounts (optional: the app runs without them and shows "key not set"). Put the keys in the team password vault and in your local `.env` only. **Never commit them.**
2. Draft the **red-flag list** and **question banks** for chest pain, fever and joint pain in a shared doc. Ask a doctor to review them.
3. Record **20 voice samples** (10 Hindi, 10 Telugu; half quiet, half noisy) of patients describing symptoms. Write the exact text spoken next to each one (ground truth for the accuracy test).
4. **Check the providers' current docs** for model IDs, Telugu support and request formats:
   - Sarvam: docs.sarvam.ai (speech-to-text, text-to-speech, translate)
   - ElevenLabs: elevenlabs.io/docs (text-to-speech, speech-to-text "Scribe", supported languages)

---

## Step D1: Real speech providers + voice A/B test

**Files:**
- `packages/providers/src/speech/audio.ts`: format conversion
- `packages/providers/src/speech/sarvam.ts`: STT, TTS, translate
- `packages/providers/src/speech/elevenlabs.ts`: TTS (+ optional STT)
- `packages/providers/src/speech/openai-speech.ts`: STT + TTS fallback using `OPENAI_API_KEY`
- `packages/providers/src/speech/real.ts`: registers real providers
- `packages/providers/src/speech/cache.ts`: TTS cache
- `scripts/voice-ab.ts`

> ⚠️ **Request and response shapes below are from mid-2026 knowledge. Verify each against the current provider docs before finishing this step**, and adjust field names if they differ. Keep model IDs in env vars.

**Install** in `packages/providers`: `ffmpeg-static` (already allowed in root `pnpm.onlyBuiltDependencies`). `openai` is already installed by Garvit.

`audio.ts`: convert browser audio (webm/opus) to 16 kHz mono WAV:
```ts
import ffmpegPath from 'ffmpeg-static';
import { spawn } from 'node:child_process';

export function toWav16k(input: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const p = spawn(ffmpegPath as unknown as string, [
      '-i', 'pipe:0', '-ac', '1', '-ar', '16000', '-f', 'wav', 'pipe:1',
    ]);
    const out: Buffer[] = [];
    p.stdout.on('data', (c: Buffer) => out.push(c));
    p.on('error', reject);
    p.on('close', (code) => (code === 0 ? resolve(Buffer.concat(out)) : reject(new Error(`ffmpeg exit ${code}`))));
    p.stdin.end(input);
  });
}
```
> `ffmpeg-static` must be excluded from Next.js bundling (`serverExternalPackages: ['ffmpeg-static']` in `next.config.ts`). That file is Garvit's, so **list it under "Needs your decision"** in the STOP block.

`sarvam.ts`
```ts
import type { SpeechToText, TextToSpeech, Translator } from './types';
import type { LangCode } from '@nuskha/contracts';
import { toWav16k } from './audio';

const BASE = 'https://api.sarvam.ai';
import { requireKey } from '../keys';
const key = () => requireKey('SARVAM_API_KEY', 'Sarvam speech and translation'); // throws KeyNotSetError if missing

export const sarvamStt: SpeechToText = {
  async stt(audio, { language, mimeType }) {
    const wav = mimeType.includes('wav') ? audio : await toWav16k(audio);
    const form = new FormData();
    form.append('file', new Blob([new Uint8Array(wav)], { type: 'audio/wav' }), 'audio.wav');
    form.append('model', process.env.SARVAM_STT_MODEL ?? 'saarika:v2.5');
    form.append('language_code', language ?? 'unknown');
    const r = await fetch(`${BASE}/speech-to-text`, {
      method: 'POST', headers: { 'api-subscription-key': key() }, body: form,
    });
    if (!r.ok) throw new Error(`Sarvam STT ${r.status}: ${await r.text()}`);
    const j = (await r.json()) as { transcript: string; language_code?: string };
    // Sarvam may not return a confidence score; use a neutral value and rely on read-back (R6).
    return { text: j.transcript, language: (j.language_code ?? language ?? 'hi-IN') as LangCode, confidence: 0.8 };
  },
};

export const sarvamTts: TextToSpeech = {
  async tts(text, { language, voice }) {
    const r = await fetch(`${BASE}/text-to-speech`, {
      method: 'POST',
      headers: { 'api-subscription-key': key(), 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text,
        target_language_code: language,
        speaker: voice ?? (process.env.SARVAM_TTS_SPEAKER || undefined),
        model: process.env.SARVAM_TTS_MODEL,
      }),
    });
    if (!r.ok) throw new Error(`Sarvam TTS ${r.status}: ${await r.text()}`);
    const j = (await r.json()) as { audios: string[] };
    return { audio: Buffer.from(j.audios[0]!, 'base64'), mimeType: 'audio/wav' };
  },
};

export const sarvamTranslate: Translator = {
  async translate(text, { from, to }) {
    if (from === to) return text;
    const r = await fetch(`${BASE}/translate`, {
      method: 'POST',
      headers: { 'api-subscription-key': key(), 'Content-Type': 'application/json' },
      body: JSON.stringify({
        input: text, source_language_code: from, target_language_code: to,
        model: process.env.SARVAM_TRANSLATE_MODEL,
      }),
    });
    if (!r.ok) throw new Error(`Sarvam translate ${r.status}: ${await r.text()}`);
    return ((await r.json()) as { translated_text: string }).translated_text;
  },
};
```

`elevenlabs.ts`
```ts
import type { TextToSpeech } from './types';
import { requireKey } from '../keys';
const voiceFor = (lang: string) =>
  lang === 'te-IN' ? process.env.ELEVENLABS_VOICE_ID_TE! : process.env.ELEVENLABS_VOICE_ID_HI!;

export const elevenTts: TextToSpeech = {
  async tts(text, { language, voice }) {
    const id = voice ?? voiceFor(language);
    const r = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${id}?output_format=mp3_44100_128`, {
      method: 'POST',
      headers: { 'xi-api-key': requireKey('ELEVENLABS_API_KEY', 'ElevenLabs voices'), 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, model_id: process.env.ELEVENLABS_TTS_MODEL }),
    });
    if (!r.ok) throw new Error(`ElevenLabs TTS ${r.status}: ${await r.text()}`);
    return { audio: Buffer.from(await r.arrayBuffer()), mimeType: 'audio/mpeg' };
  },
};
```
Optional: `elevenStt` using the Scribe speech-to-text endpoint (`/v1/speech-to-text`, multipart `file` + `model_id`). Verify the fields in the docs.

`openai-speech.ts`: a one-key fallback, so the booth can speak and listen with only `OPENAI_API_KEY`. Sarvam stays the primary for Indian-language quality. Verify model names at platform.openai.com/docs.
```ts
import OpenAI, { toFile } from 'openai';
import type { SpeechToText, TextToSpeech } from './types';
import type { LangCode } from '@nuskha/contracts';
import { requireKey } from '../keys';
import { toWav16k } from './audio';

const client = () => new OpenAI({ apiKey: requireKey('OPENAI_API_KEY', 'OpenAI speech') });
const iso = (l?: LangCode) => (l ? l.split('-')[0] : undefined); // 'te-IN' -> 'te'

export const openaiStt: SpeechToText = {
  async stt(audio, { language, mimeType }) {
    const wav = mimeType.includes('wav') ? audio : await toWav16k(audio);
    const r = await client().audio.transcriptions.create({
      file: await toFile(wav, 'audio.wav'),
      model: process.env.OPENAI_STT_MODEL || 'gpt-4o-transcribe',
      language: iso(language),
    });
    return { text: r.text, language: language ?? 'hi-IN', confidence: 0.8 };
  },
};

export const openaiTts: TextToSpeech = {
  async tts(text) {
    const r = await client().audio.speech.create({
      model: process.env.OPENAI_TTS_MODEL || 'gpt-4o-mini-tts',
      voice: (process.env.OPENAI_TTS_VOICE || 'alloy') as 'alloy',
      input: text,
      response_format: 'mp3',
    });
    return { audio: Buffer.from(await r.arrayBuffer()), mimeType: 'audio/mpeg' };
  },
};
```
> Check Telugu quality of OpenAI voices in the A/B test; they may sound less native than Sarvam.

`cache.ts`: wrap any `TextToSpeech` so identical `(text, language, voice, provider)` returns a stored file. Key = sha256; store under `storage/tts/`. This cuts latency for repeated prompts (greetings, consent, yes/no).

`real.ts`
```ts
import { registerStt, registerTts, registerTranslate } from '../factory';
import { sarvamStt, sarvamTts, sarvamTranslate } from './sarvam';
import { elevenTts } from './elevenlabs';
import { openaiStt, openaiTts } from './openai-speech';
registerStt('sarvam', () => sarvamStt);
registerStt('openai', () => openaiStt);
registerTts('sarvam', () => sarvamTts);
registerTts('elevenlabs', () => elevenTts);
registerTts('openai', () => openaiTts);
registerTranslate('sarvam', () => sarvamTranslate);
```
Add `import './speech/real';` to `packages/providers/src/index.ts` (the one allowed line).

`scripts/voice-ab.ts` (`pnpm tsx scripts/voice-ab.ts`):
- 5 Hindi + 5 Telugu sentences typical of the booth ("Namaste, aap kis bhasha mein baat karna chahenge?", dosage instructions, a danger-sign warning).
- Generate each with Sarvam, ElevenLabs and OpenAI (whichever keys are set; skip the others with a "key not set" message) into `storage/ab/<lang>-<n>-<label>.<ext>`, with random labels written to `storage/ab/key.json`.
- Print instructions: "Play the files blind, vote per sentence, then open key.json."

Also add `scripts/stt-accuracy.ts`: reads `storage/samples/*.wav` + `*.txt` ground truth, runs STT, and prints the word error rate per file and on average. This number goes into the pitch.

**Verify:**
- With a key set and providers on `auto`, a quick script transcribes one sample and speaks one Telugu sentence.
- `voice-ab.ts` produces files for each vendor whose key is set.
- With providers set to `mock`, everything still works.
- **With no keys and providers on `auto`:** STT/TTS calls reject with `KeyNotSetError` naming the right key; nothing crashes at import time.

🛑 **STOP.** Suggested commit message: `feat(voice): sarvam and elevenlabs providers, tts cache, A/B and accuracy scripts`.

---

## Step D2: Clinical engine (red flags, question banks, specialty map, planner)

**Files:**
- `packages/clinical/data/redflags.json`
- `packages/clinical/data/questions/{ABDOMINAL,ACID_REFLUX,CARDIAC,DIABETES,ENT,EYE,FEVER_INFECTION,FEVER_WARNING,GENERAL,JOINT,MUSCULOSKELETAL,NEUROLOGICAL,RESPIRATORY,SKIN,URINARY}.json` (15 categories)
- `packages/clinical/data/specialty_map.json`
- `packages/clinical/data/symptom_categories.json`: symptom → candidate categories
- `packages/clinical/src/redflags.ts`, `questions.ts`, `specialty.ts`, `index.ts`
- `packages/clinical/src/{redflags,questions}.test.ts`
- `packages/agents/src/question-planner.ts` + `packages/agents/prompts/question-planner.md` + matching mock fixture + test — **LLM-first planner** (see "Design note: question planner" below)

> ⚠️ Mark every data file with `"version": "0.1-demo-NOT-clinically-validated"` (bumped to `0.2-...` as the banks were expanded). A licensed doctor must review it before any real use.

### Design note: question planner (added after guide publication)

The guide originally specified a deterministic `nextQuestion(...)` in `@nuskha/clinical`. That function still exists and remains the **fallback** when there is no `OPENAI_API_KEY`, when `LLM_PROVIDER=mock`, or when the LLM output fails validation.

Primary path is now an LLM planner agent (`@nuskha/agents` → `planNextQuestion(...)`, system tag `#agent:question-planner`):

1. Caller passes `{ symptomsEn, categories, asked, history, flags, maxQuestions, historySkipMonths }`.
2. Planner pre-filters bank candidates: drops `asked`, drops questions whose `historyKey` matches an item recorded within `historySkipMonths`.
3. LLM receives the pre-filtered candidate list plus context and returns `{ source: "bank" | "generated", id, textEn, answerType, choices?, category, rationale }`.
   - **bank** → caller uses the canonical bank `textEn` (TTS cache from D1 still hits). Old-history matches get the confirmOnly rewrite `"Earlier you said <value>. Is that still true?"`.
   - **generated** → id is forced to start with `gen_`; question goes out verbatim (TTS cache miss; one extra translate + TTS call accepted).
   - **`__none__`** → planner returns `null`.
4. On any failure (KeyNotSetError, parse failure, unknown bank id, already-asked id) → fall back to `nextQuestion(...)`.

Why hybrid: bank questions stay doctor-reviewable, cheap to TTS and cached; generation handles novel patient utterances the banks don't cover (e.g. "the burning gets worse after cold milk"). R2 (emergency detection) stays fully deterministic and runs **before** the planner — the planner never sees or affects red-flag behaviour.

**`redflags.json` format:**
```json
{
  "version": "0.1-demo-NOT-clinically-validated",
  "rules": [
    { "id": "GEN_UNCONSCIOUS", "label": "Unconscious / not responding", "keywords": ["unconscious", "fainted", "not responding"] },
    { "id": "GEN_SEIZURE", "label": "Seizure / fits", "keywords": ["seizure", "fits", "convulsion"] },
    { "id": "CP_RADIATE", "label": "Chest pain spreading to arm/jaw/back", "trigger": ["chest pain", "chest burning", "chest pressure", "chest heaviness"], "any": ["arm", "jaw", "back", "shoulder"] },
    { "id": "CP_SWEAT", "label": "Chest pain with sweating", "trigger": ["chest pain", "chest burning", "chest pressure"], "any": ["sweat", "sweating"] },
    { "id": "CP_BREATH", "label": "Chest pain with breathlessness", "trigger": ["chest"], "any": ["breathless", "short of breath", "can't breathe", "difficulty breathing"] },
    { "id": "STROKE", "label": "Possible stroke signs", "keywords": ["face drooping", "slurred speech", "one side weak", "arm weakness", "can't speak"] },
    { "id": "FEVER_BLEED", "label": "Fever with bleeding", "trigger": ["fever"], "any": ["bleeding", "blood from gums", "nose bleed", "red spots", "black stool"] },
    { "id": "FEVER_NECK", "label": "Fever with stiff neck or confusion", "trigger": ["fever"], "any": ["stiff neck", "confused", "drowsy"] },
    { "id": "PREG_BLEED", "label": "Pregnancy with bleeding or severe pain", "trigger": ["pregnant", "pregnancy"], "any": ["bleeding", "severe pain", "fits"] },
    { "id": "SELF_HARM", "label": "Thoughts of self-harm", "keywords": ["kill myself", "end my life", "suicide", "self harm"], "action": "TELE_MANAS" },
    { "id": "VITAL_SPO2", "label": "Low oxygen", "vitals": [{ "field": "spo2", "op": "<", "value": 92 }] },
    { "id": "VITAL_BP", "label": "Very high BP", "vitals": [{ "field": "bpSys", "op": ">=", "value": 180 }, { "field": "bpDia", "op": ">=", "value": 120 }], "vitalsMode": "any" },
    { "id": "VITAL_PULSE", "label": "Abnormal pulse", "vitals": [{ "field": "pulse", "op": "<", "value": 40 }, { "field": "pulse", "op": ">", "value": 130 }], "vitalsMode": "any" },
    { "id": "VITAL_TEMP", "label": "Very high temperature", "vitals": [{ "field": "tempC", "op": ">=", "value": 40 }] }
  ]
}
```

**`redflags.ts`** (deterministic, pure, runs offline; English text after translation):
```ts
import data from '../data/redflags.json';

export type VitalsInput = Partial<Record<'bpSys' | 'bpDia' | 'pulse' | 'spo2' | 'tempC' | 'weightKg', number>>;
export type Flag = { ruleId: string; label: string; evidence: string; action?: string };

const NEG = /\b(no|not|without|denies|never|nahi)\b(\W+\w+){0,3}\W*$/i;

function hasPhrase(text: string, phrase: string): boolean {
  const t = text.toLowerCase();
  let idx = t.indexOf(phrase.toLowerCase());
  while (idx !== -1) {
    const before = t.slice(Math.max(0, idx - 40), idx);
    if (!NEG.test(before)) return true;        // simple negation guard
    idx = t.indexOf(phrase.toLowerCase(), idx + 1);
  }
  return false;
}

const cmp = (a: number, op: string, b: number) =>
  op === '<' ? a < b : op === '<=' ? a <= b : op === '>' ? a > b : a >= b;

export function evaluateRedFlags(textEn: string, vitals?: VitalsInput): Flag[] {
  const flags: Flag[] = [];
  for (const r of data.rules as any[]) {
    if (r.keywords?.some((k: string) => hasPhrase(textEn, k))) {
      flags.push({ ruleId: r.id, label: r.label, evidence: 'keyword', action: r.action });
      continue;
    }
    if (r.trigger && r.any) {
      const trig = r.trigger.some((k: string) => hasPhrase(textEn, k));
      const anyHit = r.any.find((k: string) => hasPhrase(textEn, k));
      if (trig && anyHit) flags.push({ ruleId: r.id, label: r.label, evidence: anyHit, action: r.action });
    }
    if (r.vitals && vitals) {
      const checks = r.vitals.map((v: any) => vitals[v.field as keyof VitalsInput] !== undefined && cmp(vitals[v.field as keyof VitalsInput]!, v.op, v.value));
      const hit = r.vitalsMode === 'any' ? checks.some(Boolean) : checks.every(Boolean);
      if (hit) flags.push({ ruleId: r.id, label: r.label, evidence: 'vitals' });
    }
  }
  return flags;
}
```

**Question bank file format** (example `CARDIAC.json`):
```json
{
  "version": "0.1-demo-NOT-clinically-validated",
  "category": "CARDIAC",
  "questions": [
    { "id": "cardiac_history", "textEn": "Have you ever had a heart problem or a heart attack?", "answerType": "YES_NO", "historyKey": "CONDITION:heart disease", "priority": 1 },
    { "id": "bp_history", "textEn": "Do you have high blood pressure?", "answerType": "YES_NO", "historyKey": "CONDITION:hypertension", "priority": 2 },
    { "id": "diabetes", "textEn": "Do you have sugar (diabetes)?", "answerType": "YES_NO", "historyKey": "CONDITION:diabetes", "priority": 3 },
    { "id": "pain_on_exertion", "textEn": "Does the pain come when you walk fast or climb stairs?", "answerType": "YES_NO", "priority": 2 },
    { "id": "tobacco", "textEn": "Do you smoke or chew tobacco?", "answerType": "YES_NO", "historyKey": "HABIT:tobacco", "priority": 4 }
  ]
}
```
Write similar banks:
- **ACID_REFLUX:** acidity history, regular antacid use (historyKey `MEDICATION:antacid`), relation to meals, spicy food, burning in throat.
- **MUSCULOSKELETAL:** recent heavy work or injury, pain on pressing the chest, pain on movement.
- **RESPIRATORY:** cough, fever, pain on breathing.
- **FEVER_INFECTION:** days of fever, highest temperature (NUMBER), chills, body pain, cough, urine burning.
- **FEVER_WARNING:** rash, bleeding gums, vomiting, abdominal pain. These can also trigger red flags.
- **JOINT:** which joint (CHOICE), swelling, injury, morning stiffness, duration.
- **GENERAL** (always appended, low priority): allergies to medicines, current regular medicines.

`symptom_categories.json`: `{"chest pain": ["ACID_REFLUX","CARDIAC","MUSCULOSKELETAL","RESPIRATORY"], "chest burning": [...], "fever": ["FEVER_INFECTION","FEVER_WARNING"], "joint pain": ["JOINT"], "knee pain": ["JOINT"], ...}`

`specialty_map.json`: `{"CARDIAC":"Cardiology","ACID_REFLUX":"Gastroenterology","MUSCULOSKELETAL":"General Medicine","RESPIRATORY":"Pulmonology","FEVER_INFECTION":"General Medicine","FEVER_WARNING":"General Medicine","JOINT":"Orthopaedics","GENERAL":"General Medicine","default":"General Medicine"}`

**`questions.ts`:** a deterministic planner (no LLM needed to choose questions):
```ts
export type HistoryLite = { key: string; recordedAt: Date; status: 'ACTIVE' | 'PAST' | 'UNKNOWN' };
export function nextQuestion(args: {
  categories: string[];
  asked: string[];
  history: HistoryLite[];
  maxQuestions: number;
  historySkipMonths: number;
}): { id: string; textEn: string; answerType: string; confirmOnly?: boolean; historyKey?: string } | null {
  // 1. Load banks for categories + GENERAL; flatten; dedupe by id.
  // 2. Drop already-asked ids. Stop if asked.length >= maxQuestions → null.
  // 3. If question.historyKey matches a history item:
  //    recorded within historySkipMonths → skip entirely
  //    older → return as confirmOnly with text "Earlier you said <x>. Is that still true?"
  // 4. Sort by priority, interleaving categories (round-robin), so all categories get covered early.
  // 5. Return the first remaining question, or null.
}
```

**Tests (`redflags.test.ts`, `questions.test.ts`, `question-planner.test.ts`):**
- "chest pain spreading to my left arm and sweating" → CP_RADIATE and CP_SWEAT
- "chest burning after food, no sweating" → **no** CP_SWEAT (negation)
- spo2 = 89 → VITAL_SPO2
- "I want to end my life" → SELF_HARM with action TELE_MANAS
- A history item for `MEDICATION:antacid` recorded 2 months ago → `antacid_use` is skipped
- maxQuestions is respected
- Planner: without `OPENAI_API_KEY`, `planNextQuestion` falls back to the deterministic `nextQuestion`
- Planner: a `source: "generated"` LLM output is returned verbatim with `gen_` id prefix
- Planner: an unknown bank id or already-asked id from the LLM triggers the deterministic fallback
- Planner: an old-history bank pick is rewritten as a `confirmOnly` prompt

🛑 **STOP.** Suggested commit message: `feat(clinical): expand question banks and add rank-then-generate LLM planner`.

---

## Step D3: Booth session state machine + start APIs

**Files:**
- `packages/domain/src/session-machine.ts`, `booth-context.ts`
- `apps/web/app/api/booth/sessions/route.ts` (POST create)
- `apps/web/app/api/booth/sessions/[id]/{language,consent,identify,emergency,patient-left}/route.ts`

`booth-context.ts`: the JSON stored in `BoothSession.context`:
```ts
import type { SymptomJson } from '@nuskha/contracts';
export type BoothContext = {
  symptomJson?: SymptomJson;
  categories?: string[];                 // from considerations (internal)
  askedQuestionIds: string[];
  pendingQuestion?: { id: string; textEn: string; answerType: string; confirmOnly?: boolean; historyKey?: string };
  readBack?: { field: 'name' | 'age' | 'duration' | 'answer' | 'correction'; valueEn: string; textEn: string };
  flags: { ruleId: string; label: string }[];
  identify?: { phone?: string; name?: string; age?: number; sex?: 'MALE' | 'FEMALE' | 'OTHER'; forWhom?: 'SELF' | 'FAMILY' };
};
export const emptyContext = (): BoothContext => ({ askedQuestionIds: [], flags: [] });
```

`session-machine.ts`
```ts
export type State =
  | 'IDLE' | 'LANGUAGE_SELECT' | 'CONSENT' | 'IDENTIFY' | 'CHIEF_COMPLAINT' | 'REDFLAG_CHECK'
  | 'ADAPTIVE_QUESTIONS' | 'VITALS' | 'REPORT_UPLOAD' | 'CONFIRMATION' | 'CASE_SUBMITTED'
  | 'WAITING_FOR_DOCTOR' | 'LIVE_CONSULT' | 'RX_READY' | 'FOLLOWUP_OPT_IN' | 'END' | 'EMERGENCY';

const NEXT: Partial<Record<State, State[]>> = {
  IDLE: ['LANGUAGE_SELECT'],
  LANGUAGE_SELECT: ['CONSENT'],
  CONSENT: ['IDENTIFY', 'END'],
  IDENTIFY: ['CHIEF_COMPLAINT'],
  CHIEF_COMPLAINT: ['REDFLAG_CHECK'],
  REDFLAG_CHECK: ['ADAPTIVE_QUESTIONS'],
  ADAPTIVE_QUESTIONS: ['VITALS'],
  VITALS: ['REPORT_UPLOAD'],
  REPORT_UPLOAD: ['CONFIRMATION'],
  CONFIRMATION: ['CASE_SUBMITTED'],
  CASE_SUBMITTED: ['WAITING_FOR_DOCTOR'],
  WAITING_FOR_DOCTOR: ['LIVE_CONSULT', 'RX_READY'],
  LIVE_CONSULT: ['RX_READY', 'WAITING_FOR_DOCTOR'],
  RX_READY: ['FOLLOWUP_OPT_IN', 'END'],
  FOLLOWUP_OPT_IN: ['END'],
};

export function canTransition(from: State, to: State) {
  if (to === 'EMERGENCY') return from !== 'END';   // R2: emergency from anywhere
  return NEXT[from]?.includes(to) ?? false;
}
export function assertTransition(from: State, to: State) {
  if (!canTransition(from, to)) throw new Error(`Illegal transition ${from} → ${to}`);
}
```

**APIs** (all require an OPERATOR session; use Garvit's `requireRole`):
- `POST /api/booth/sessions` `{}` creates a session for the operator's booth, state `LANGUAGE_SELECT`, and returns `{ id }`.
- `POST /language` `{ language }` saves the language and moves to `CONSENT`.
- `POST /consent` `{ type: 'DATA'|'SHARE_DOCTOR'|'CALLS'|'RADAR', granted, capturedVia }`. Use Garvit's `recordConsent` with `textVersion: 'v1'`. If DATA is refused, go to `END`. Once DATA + SHARE_DOCTOR are granted, go to `IDENTIFY`. CALLS and RADAR are optional.
- `POST /identify` `{ phone, name?, age?, sex?, forWhom }`:
  - finds patients by phone; if several, returns `{ choices: [{id,name,age}] }`;
  - otherwise links or creates the patient. The name and age must have been read back and confirmed (the client sends `confirmed: true`).
  - Moves to `CHIEF_COMPLAINT`.
- `POST /emergency` (operator manual trigger) → `EMERGENCY` (see D4's emergency handler).
- `POST /patient-left` sets the case status `PATIENT_LEFT` (Abhinav's call flow then uses the phone).

**Verify:** a vitest test for `canTransition`, including emergency from any state. Curl through create → language → consent → identify.

🛑 **STOP.** Suggested commit message: `feat(booth): session state machine and start-of-visit APIs`.

---

## Step D4: Voice turn pipeline + agents

**Files:**
- `packages/domain/src/booth-turn.ts`: orchestration
- `packages/agents/src/{intake,considerations,answer-parser,redflag}.ts` + prompts + fixtures
- `apps/web/app/api/booth/sessions/[id]/utterance/route.ts`

**Agents** (all via `providers.llm().json(...)`; each `system` prompt starts with its `#agent:<name>` tag for the mock):

| Agent | Tier | Output schema | Key prompt rules |
|---|---|---|---|
| `intake` | fast | `SymptomJson` | Extract only what was said. No diagnosis. Durations as said ("3 days"). |
| `considerations` | smart | `{ items: [{category, rationale}] }` where category ∈ question-bank categories | Doctor-only (R3). 2–5 categories. Never shown to the patient. |
| `answer-parser` | fast | `{ kind: 'YES'|'NO'|'NUMBER'|'CHOICE'|'TEXT'|'UNCLEAR', value?: string|number }` | Parse the patient's answer to the given question. |
| `redflag` | fast | `{ extraFlags: [{label, evidence}] }` | Can **add** flags missed by keywords; can never remove deterministic flags (R2). |

Example prompt (`packages/agents/prompts/intake.md`):
```
#agent:intake
You extract symptoms from a patient's own words (already translated to English).
Rules:
- Output JSON matching: { symptoms:[{name,site,duration,severity,onset,pattern}], associated:[], negatives:[] }
- Only include what the patient actually said. Do not guess diagnoses or add symptoms.
- Use simple symptom names ("chest burning", "fever", "knee pain").
- Put explicitly denied symptoms in "negatives".
```

**`booth-turn.ts`: one patient utterance → one AI reply:**
```ts
export async function handleTurn(sessionId: string, audio: Buffer, mimeType: string): Promise<UtteranceResponse> {
  // 1. Load session (+ patient + history). lang = session.language.
  // 2. STT → textOriginal; translate → textEn. Save Utterance(PATIENT, audio saved via saveFile).
  // 3. If ctx.readBack pending → answer-parser on textEn: YES → apply value; NO → re-ask that field.
  // 4. RED FLAGS (R2): allText = all PATIENT utterances' textEn joined.
  //    flags = evaluateRedFlags(allText, latestVitals) ∪ redflag-agent extras.
  //    If any → enterEmergency(session, flags) and return an emergency reply.
  // 5. Switch on state:
  //    CHIEF_COMPLAINT: symptomJson = intake(textEn); categories from symptom_categories.json,
  //      plus the considerations agent if no match; store considerations for the doctor (internal ctx).
  //      If symptomJson has a duration → set readBack { field:'duration', textEn:"You said <duration>. Is that right?" }.
  //      Move to ADAPTIVE_QUESTIONS (via REDFLAG_CHECK, which already passed).
  //    ADAPTIVE_QUESTIONS: parse answer to ctx.pendingQuestion; update symptomJson / create MedicalHistoryItem
  //      (source PATIENT_STATEMENT, confirmedByPatient after read-back for key items).
  //      q = nextQuestion(...). If q → ask it; else → state VITALS with reply "Thank you. The helper will now check your BP and temperature."
  // 6. replyEn → translate to lang → TTS (cached) → saveFile → save Utterance(AI).
  // 7. Return { transcript: textOriginal, replyText, replyAudioUrl, state, readBack?, emergency? }.
}
```

**Emergency handler (`enterEmergency`):**
1. Set the session state to `EMERGENCY`, `emergency=true`, and save the flags in context.
2. Create a `Case` immediately with `urgency: 'EMERGENCY'`, a minimal package (one-line summary + flags as CRITICAL highlights, citing the utterance ids) and the specialty by rule (chest → Cardiology, else General Medicine).
3. Call `assignCase(caseId)`. Abhinav's implementation routes EMERGENCY to the on-call doctor and emits `case:new` with urgency EMERGENCY.
4. Reply (translated) with protocol-safe words only: *"Please stay seated. Help is being called now. The helper will call 108."* No diagnosis (R1).
5. If a flag has `action: 'TELE_MANAS'`, also tell the operator UI to show the Tele-MANAS number 14416 and a warm, calm message.

**Read-back rules (R6):**
- Always read back the name, age, phone (shown on the keypad), symptom duration, numeric answers (temperature, days), and any correction.
- Also read back when STT confidence < `STT_CONFIDENCE_THRESHOLD` (default 0.7; already in `.env.example`).

**Utterance route:**
```ts
// apps/web/app/api/booth/sessions/[id]/utterance/route.ts
import { NextResponse } from 'next/server';
import { handleTurn } from '@nuskha/domain';
import { withKeyHandling } from '@/lib/api';
export const dynamic = 'force-dynamic';
export const POST = withKeyHandling(async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const { id } = await params;
  const form = await req.formData();
  const file = form.get('audio');
  if (!(file instanceof File)) return NextResponse.json({ error: 'audio required' }, { status: 400 });
  const buf = Buffer.from(await file.arrayBuffer());
  const res = await handleTurn(id, buf, file.type || 'audio/webm');
  return NextResponse.json(res);
});
```
Wrap **every** booth route the same way. A missing speech, translation or OpenAI key returns `503 { error: 'KEY_NOT_SET', key, feature }` instead of a crash.
Also add `POST /api/booth/sessions/[id]/tap` `{ answer: 'YES'|'NO'|number }` for tap-based answers. It uses the same logic without STT, as the fallback when voice keeps failing.

**Latency:** run the STT translation and the red-flag keyword check before any LLM call. Cache TTS. Target ≤ 3 s per turn.

**Verify (mock mode):** a vitest test simulating a chest-pain session:
- an intake fixture leads to adaptive questions;
- the antacid question is skipped thanks to the history;
- a red-flag phrase in a mock answer leads to EMERGENCY, and a Case with urgency EMERGENCY exists.

🛑 **STOP.** Suggested commit message: `feat(booth): voice turn pipeline, intake and question flow, emergency path`.

---

## Step D5: Booth kiosk UI

**Routes:**
- `app/booth/page.tsx`: operator home with "Start new patient", booth name and status.
- `app/booth/session/[id]/page.tsx`: kiosk flow that renders by state.
- `components/booth/*`

**Design rules:** huge text (≥ 28 px), high contrast, one action per screen, every screen speaks its prompt aloud, no reading required. Show patient-language text with a small English line underneath for the operator.

**Components:**
- `LanguagePicker`: big cards ("తెలుగు", "हिन्दी", "English"). Tapping a card plays a greeting in that language.
- `ConsentScreen`: plays the consent text (from i18n `consent.*.v1`) in the patient's language. Big ✅ / ❌ buttons plus voice "haan / avunu". Separate optional toggles for calls and anonymous disease monitoring.
- `IdentifyScreen`: big numeric keypad for the phone number (the operator can help), which speaks the digits back. Name and age by voice with read-back. "Is this for you or a family member?"
- `TalkScreen`: a giant push-to-talk mic button, a listening animation, and chat bubbles (patient text + AI text). When `readBack` is present, show big ✅ Yes / ✏️ No buttons.
- `EmergencyScreen`: full red screen, large "Call 108" (`tel:108`) button for the operator, alarm sound on the operator panel, and the calming message played in the patient's language.
- `OperatorPanel` (side drawer, PIN-protected): Pause, Take over (operator can type answers), Manual emergency, Patient left, Restart.

**Push-to-talk hook** (`components/booth/usePushToTalk.ts`):
```tsx
'use client';
import { useRef, useState } from 'react';
export function usePushToTalk(onAudio: (blob: Blob) => void) {
  const rec = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const [recording, setRecording] = useState(false);
  async function start() {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { noiseSuppression: true, echoCancellation: true } });
    const mr = new MediaRecorder(stream, { mimeType: 'audio/webm' });
    chunks.current = [];
    mr.ondataavailable = (e) => e.data.size && chunks.current.push(e.data);
    mr.onstop = () => { stream.getTracks().forEach((t) => t.stop()); onAudio(new Blob(chunks.current, { type: 'audio/webm' })); };
    mr.start();
    rec.current = mr;
    setRecording(true);
  }
  function stop() { rec.current?.stop(); setRecording(false); }
  return { recording, start, stop };
}
```
Send with `FormData` (`audio` field) to `/utterance`. Play the reply with `new Audio(replyAudioUrl).play()` (the first tap on the language screen unlocks autoplay). While waiting for a reply, play a short cached filler ("ఒక్క క్షణం" / "एक सेकंड").

**i18n:** add `booth.*` strings to `packages/i18n/src/{en,hi,te}.json` (greeting, consent prompts, "press and speak", "thank you", "please wait", the emergency message).

**Key not set handling:**
- On load, the kiosk calls `/api/status`. If no speech key is set (neither Sarvam nor OpenAI), show `<KeyNotSet keyName="SARVAM_API_KEY or OPENAI_API_KEY" feature="Voice conversation" />` at the top of the operator panel, and enable **operator typing mode**: the operator types the patient's words; the same `/tap`-style route processes text without STT.
- If a turn returns `KEY_NOT_SET` (for example, no `OPENAI_API_KEY` for the AI questions), show the banner for that feature and keep the session open. Language, consent, identify and vitals screens still work without any keys.

**Verify:**
- Run the full flow in Chrome in mock mode and, if keys exist, with Sarvam in Telugu.
- **With no `.env`** (`docker compose up`), `/booth` loads, shows "key not set" banners, and nothing crashes.

🛑 **STOP.** Suggested commit message: `feat(booth): kiosk UI with push-to-talk, read-back and emergency screen`.

---

## Step D6: Vitals and report upload

**Files:**
- `app/api/booth/sessions/[id]/vitals/route.ts`, `reports/route.ts`
- `components/booth/VitalsScreen.tsx`, `ReportScreen.tsx`
- `packages/agents/src/report-summary.ts`
- `packages/providers/src/ocr/openai.ts` (+ `ocr/real.ts` registration with `registerOcr('openai', ...)`, one import line in providers index)

**Vitals:**
- Operator screen with big fields (BP sys/dia, pulse, SpO₂, temperature, weight) and a "Read from device" button (`providers.device().readVitals()`, mock).
- Validate ranges (e.g. BP sys 60–260). Out-of-range values ask for a re-measure.
- On save, run `evaluateRedFlags('', vitals)` (and against the accumulated text). Any flag → emergency path.
- The patient hears: "Your readings are saved."

**Reports:**
- `<input type="file" accept="image/*,application/pdf" capture="environment">` plus scanner upload. Save with `saveFile(buf, ext, 'reports')`.
- OCR via `providers.ocr()`. Real option `ocr/openai.ts` (vision input; check platform.openai.com/docs for current image and PDF input formats), registered as OCR provider `openai` in `ocr/real.ts`:
```ts
import OpenAI from 'openai';
import type { OcrProvider } from './types';
import { requireKey } from '../keys';

export const openaiOcr: OcrProvider = {
  async ocr(file, mimeType) {
    const client = new OpenAI({ apiKey: requireKey('OPENAI_API_KEY', 'Report reading') });
    const b64 = file.toString('base64');
    const part =
      mimeType === 'application/pdf'
        ? ({ type: 'file', file: { filename: 'report.pdf', file_data: `data:application/pdf;base64,${b64}` } } as const)
        : ({ type: 'image_url', image_url: { url: `data:${mimeType};base64,${b64}` } } as const);
    const res = await client.chat.completions.create({
      model: process.env.LLM_MODEL_SMART || 'gpt-5',
      messages: [{
        role: 'user',
        content: [
          part,
          { type: 'text', text: 'Transcribe all text in this medical document exactly. Mark unreadable parts as [unreadable]. Output plain text only.' },
        ],
      }],
    });
    return { text: res.choices[0]?.message?.content ?? '' };
  },
};
```
- If `OPENAI_API_KEY` isn't set, the upload still saves the file (the doctor sees the original). The screen shows `<KeyNotSet keyName="OPENAI_API_KEY" feature="Automatic report summary" />` and skips the summary.
- The `report-summary` agent (smart) returns `{ docType, date, findings[], abnormal[], medicines[], unreadable: boolean }`. **Never invent values**; mark uncertain ones.
- Chronic conditions and medicines found in reports become **proposed** history items (`source: REPORT`, not confirmed). The doctor confirms them.
- "Skip" button → `CONFIRMATION`.

🛑 **STOP.** Suggested commit message: `feat(booth): vitals capture and report upload with OCR summary`.

---

## Step D7: Confirmation with read-aloud and corrections

**Files:** `app/api/booth/sessions/[id]/confirmation/route.ts` (GET, POST), `components/booth/ConfirmationScreen.tsx`, `packages/agents/src/correction.ts`.

- **GET** builds 5–10 short lines in English from the context: the complaint + duration, key answers, vitals, number of reports. Then it translates each line to the patient language and returns `[{ id, textPatient, textEn, audioUrl }]` (TTS per line, cached).
- **UI:**
  - **Read-aloud mode** (default if the patient chose "I can't read" or by operator toggle): play line 1, then ask "సరైనదేనా? / सही है?". The patient says yes, or taps ✅, to move to the next line. If they say no or tap ✏️, the mic opens.
  - The correction is transcribed and translated, then the `correction` agent applies it to the context (returns a patch to `symptomJson`/answers). The corrected line is re-read (R6).
  - A visual mode shows all lines at once, each with ✅/✏️.
- **POST** `{ confirmed: true }` → state `CASE_SUBMITTED` (then D8 submits).

🛑 **STOP.** Suggested commit message: `feat(booth): confirmation screen with line-by-line read-aloud corrections`.

---

## Step D8: Case packaging, submit, waiting screen

**Files:**
- `packages/domain/src/case-packaging.ts`, `packages/agents/src/case-summary.ts`
- `app/api/booth/sessions/[id]/submit/route.ts`, `app/api/booth/sessions/[id]/answer/route.ts`
- `components/booth/WaitingScreen.tsx`

**Submit:**
1. Check consent DATA + SHARE_DOCTOR (R12).
2. The `case-summary` agent (smart) builds a `CasePackage` (Garvit's contract). **Every fact needs ≥ 1 citation** pointing to real ids (utterance, vitals, report, history). Validate with zod. Then run a post-check: every citation `ref` must exist in the DB, otherwise drop that fact.
3. Considerations go into `Case.considerations` as `DoctorOnlyConsiderations` (with the exact label from R3).
4. Specialty comes from `specialty_map.json` applied to the top category (agent confidence < 0.6 → "General Medicine").
5. Create the `Case` (urgency ROUTINE, or PRIORITY if there are IMPORTANT highlights about cardiac history), with `isFirstConsult` true if the patient has no earlier case.
6. Radar: map symptoms to a cluster (rule first: fever+rash → `FEVER_RASH`, fever+bleeding → `FEVER_BLEEDING`, fever → `FEVER`, loose motions → `DIARRHOEA`, cough → `COUGH`, yellow eyes → `JAUNDICE`, else `OTHER`). Call Garvit's `recordRadarEvent({ boothId, cluster, age, sex })` **only if RADAR consent was granted**.
7. Call `assignCase(caseId)` (Abhinav's), which emits `case:new`. Set state `WAITING_FOR_DOCTOR` and emit `booth:wait_estimate` with `etaMinutes`.

**Waiting screen** (`useRealtime(ROOMS.booth(sessionId), ...)`):
- `booth:wait_estimate` → "Doctor will respond in about N minutes" (spoken).
- `doctor:question` → play `audioUrl`, show the text, open the mic. The answer is sent as `POST /answer` `{ qaId, audio }`. The server transcribes, translates, updates `CaseQA` (`answeredBy: 'PATIENT'`), and emits `patient:answer` to `ROOMS.doctor(doctorId)`.
- `rx:ready` → open `printUrl` (Abhinav's print page) in a new tab, which auto-prints. Then show "Your prescription is printed. You will get a phone call now." and move to `RX_READY`.
- Operator "Patient left" button → `POST /patient-left`.

**R3 guard:** add a helper `toBoothSafe(caseOrPayload)` that strips `considerations` and anything labelled doctor-only. Use it on every booth API response that touches a Case.

🛑 **STOP.** Suggested commit message: `feat(booth): case packaging with citations, submit, live doctor questions and print`.

---

## Step D9: Tests and Telugu polish

1. **Tests:**
   - R2: emergency phrases (fixture translations from Hindi/Telugu) → EMERGENCY within one turn, with no ROUTINE case created.
   - R3: deep-scan every booth API response for `considerations` → must be absent.
   - R6: name, age and duration always trigger a read-back.
   - Mock-mode end-to-end: create → language → consent → identify → 4 turns → vitals → confirm → submit → Case assigned.
   - **Zero-key:** with no keys and providers on `auto`, the utterance route returns 503 `KEY_NOT_SET` (not 500), and the booth page renders the banner.
2. **Telugu polish:** check every booth string in `te.json` with a native speaker. Use plain spoken words (avoid formal or Sanskritised medical terms).
3. **Latency pass:** pre-generate TTS for fixed prompts at startup (warm the cache), and confirm turns ≤ 3 s with real providers.
4. Run `scripts/stt-accuracy.ts` on the 20 samples and write the results to `docs/evidence/stt-accuracy.md` for the pitch.

🛑 **STOP.** Suggested commit message: `test(booth): hard-rule tests, Telugu polish and STT accuracy report`.
