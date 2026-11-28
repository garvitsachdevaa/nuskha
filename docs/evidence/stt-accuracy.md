# STT Accuracy Evidence

Template for the pitch. Fill in the numbers after running `scripts/stt-accuracy.ts`
against the 20 recorded voice samples (10 Hindi, 10 Telugu, half quiet, half noisy).

## How to generate

1. Drop WAV / WEBM files + matching `<name>.txt` ground truth into `storage/samples/`.
2. Label language in the filename: `<name>.hi-IN.wav` or `<name>.te-IN.wav`; otherwise
   `SAMPLES_LANG` env var picks the default (defaults to `te-IN`).
3. Run with the STT provider you want to measure:

   ```
   STT_PROVIDER=sarvam SARVAM_API_KEY=... pnpm tsx scripts/stt-accuracy.ts > results-sarvam.txt
   STT_PROVIDER=openai OPENAI_API_KEY=... pnpm tsx scripts/stt-accuracy.ts > results-openai.txt
   ```

The script prints per-file WER (word error rate) and the average.

## Sample set

| # | File | Language | Setting | Ground truth (snippet) |
|---|---|---|---|---|
| 1 | `h1.hi-IN.wav` | Hindi | quiet | "Mujhe seene mein jalan ho rahi hai..." |
| 2 | `h2.hi-IN.wav` | Hindi | quiet | ... |
| ... | | | | |
| 11 | `t1.te-IN.wav` | Telugu | quiet | "Naaku gunde naratho balegha undi..." |
| 12 | `t2.te-IN.wav` | Telugu | quiet | ... |
| ... | | | | |

## Results

| Provider | Hindi WER (avg) | Telugu WER (avg) | Combined |
|---|---|---|---|
| Sarvam (`saarika:v2.5`) | — | — | — |
| OpenAI (`gpt-4o-transcribe`) | — | — | — |
| ElevenLabs Scribe (`scribe_v1`) | — | — | — |

## Headline for the pitch

(Fill once measured. Example wording — numbers to be replaced:)

> Sarvam Saarika achieved **X% WER** on 20 rural voice samples (Hindi + Telugu, mixed quiet
> and noisy). That is low enough that the booth's read-back flow (R6) catches most
> remaining errors; adversarial noise scenarios fall back to tap mode.

## Caveats to disclose honestly

- 20 samples is a tiny benchmark; good for direction, not deployment.
- All samples were collected by the team; a real deployment should measure on paying
  customers' audio (with their consent).
- WER on Indian languages depends heavily on code-mixing with English — our ground
  truth should include whatever the speaker actually said, not a "clean" transcription.
