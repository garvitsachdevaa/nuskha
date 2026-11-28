/**
 * Blind TTS A/B test across vendors.
 *
 *   pnpm tsx scripts/voice-ab.ts
 *
 * Generates the same 10 sentences (5 Hindi + 5 Telugu) with each vendor whose key is
 * set (Sarvam, ElevenLabs, OpenAI). Files are written to storage/ab/ with randomised
 * labels so the team can listen blind and vote; the vendor mapping lives in
 * storage/ab/key.json.
 */
import { mkdir, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import type { LangCode } from '@nuskha/contracts';
import type { TextToSpeech } from '../packages/providers/src/speech/types';
import { isKeySet } from '../packages/providers/src/keys';
import { sarvamTts } from '../packages/providers/src/speech/sarvam';
import { elevenTts } from '../packages/providers/src/speech/elevenlabs';
import { openaiTts } from '../packages/providers/src/speech/openai-speech';

type Sample = { id: string; language: LangCode; text: string };

const SAMPLES: Sample[] = [
  { id: 'hi-1', language: 'hi-IN', text: 'नमस्ते, आप किस भाषा में बात करना चाहेंगे?' },
  { id: 'hi-2', language: 'hi-IN', text: 'कृपया बैठिए, डॉक्टर कुछ ही मिनट में आपसे बात करेंगे।' },
  { id: 'hi-3', language: 'hi-IN', text: 'यह दवा सुबह और रात को खाने के बाद लेनी है।' },
  { id: 'hi-4', language: 'hi-IN', text: 'अगर सीने में दर्द बढ़े या पसीना आए, तुरन्त 108 पर कॉल करें।' },
  { id: 'hi-5', language: 'hi-IN', text: 'क्या आपको पहले कभी ब्लड प्रेशर की दिक्कत हुई है?' },
  { id: 'te-1', language: 'te-IN', text: 'నమస్తే, మీరు ఏ భాషలో మాట్లాడాలనుకుంటున్నారు?' },
  { id: 'te-2', language: 'te-IN', text: 'దయచేసి కూర్చోండి, డాక్టర్ కొన్ని నిమిషాల్లో మీతో మాట్లాడతారు.' },
  { id: 'te-3', language: 'te-IN', text: 'ఈ మందును ఉదయం మరియు రాత్రి భోజనం తర్వాత తీసుకోవాలి.' },
  { id: 'te-4', language: 'te-IN', text: 'ఛాతీలో నొప్పి ఎక్కువైతే లేదా చెమటలు పడితే, వెంటనే 108కి కాల్ చేయండి.' },
  { id: 'te-5', language: 'te-IN', text: 'మీకు గతంలో బ్లడ్ ప్రెషర్ సమస్య ఉందా?' },
];

type Vendor = { name: string; key: string; tts: TextToSpeech };
const VENDORS: Vendor[] = [
  { name: 'sarvam', key: 'SARVAM_API_KEY', tts: sarvamTts },
  { name: 'elevenlabs', key: 'ELEVENLABS_API_KEY', tts: elevenTts },
  { name: 'openai', key: 'OPENAI_API_KEY', tts: openaiTts },
];

const extFor = (mimeType: string): string =>
  mimeType.includes('mpeg') ? 'mp3' : mimeType.includes('ogg') ? 'ogg' : 'wav';

async function main() {
  const dir = join(process.env.STORAGE_DIR || './storage', 'ab');
  await rm(dir, { recursive: true, force: true });
  await mkdir(dir, { recursive: true });

  const available = VENDORS.filter((v) => {
    if (isKeySet(v.key)) return true;
    console.log(`skip ${v.name}: ${v.key} not set`);
    return false;
  });
  if (available.length === 0) {
    console.error('No vendor keys set. Add at least one of SARVAM_API_KEY, ELEVENLABS_API_KEY, OPENAI_API_KEY and retry.');
    process.exitCode = 1;
    return;
  }

  // Per sentence, randomise which label is which vendor.
  const labels = ['A', 'B', 'C'];
  const key: Record<string, Record<string, string>> = {};

  for (const sample of SAMPLES) {
    const shuffled = [...available].sort(() => randomBytes(1)[0]! - 128);
    const mapping: Record<string, string> = {};
    for (let i = 0; i < shuffled.length; i++) {
      const label = labels[i]!;
      const vendor = shuffled[i]!;
      try {
        const { audio, mimeType } = await vendor.tts.tts(sample.text, { language: sample.language });
        const file = join(dir, `${sample.id}-${label}.${extFor(mimeType)}`);
        await writeFile(file, audio);
        mapping[label] = vendor.name;
        console.log(`wrote ${file}`);
      } catch (e) {
        console.error(`FAIL ${sample.id} ${vendor.name}:`, (e as Error).message);
      }
    }
    key[sample.id] = mapping;
  }

  await writeFile(
    join(dir, 'key.json'),
    JSON.stringify({ samples: SAMPLES, mapping: key }, null, 2),
  );

  console.log('\nDone. Play the files blind in storage/ab/, vote per sentence,');
  console.log('then open storage/ab/key.json to reveal which label was which vendor.');
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
