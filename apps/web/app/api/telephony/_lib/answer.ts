// Turns a caller's answer (keypad digit or words) into an Outcome for the call engine. Shared by the phone
// simulator and real telephony (Twilio) so both behave the same.
import { classifyDigit, classifySpeech, dangerSigns, type Outcome, type Step } from '@nuskha/domain';
import { checkTeachback, classifyFollowup } from '@nuskha/agents';
import { KeyNotSetError } from '@nuskha/providers';
import { isLang, orNotice, translateText } from '../../doctor/_lib/speech';

export type Classified = { outcome: Outcome; transcript?: string; transcriptEn?: string; digit?: string };

export function fromDigit(gather: Step, digit: string): Classified {
  const expect = gather.gather!.expect;
  const outcome = classifyDigit(expect, digit);
  // FREE (doctor question): keypad yes/no is the answer itself.
  if (expect === 'FREE' && (outcome === 'YES' || outcome === 'NO')) {
    const text = outcome === 'YES' ? 'Yes' : 'No';
    return { outcome: 'DEFAULT', digit, transcript: text, transcriptEn: text };
  }
  return { outcome, digit };
}

/** `transcript` is in the call language (from our STT or the telephony provider's speech recognition). */
export async function fromWords(gather: Step, transcriptRaw: string, callLanguage: string): Promise<Classified> {
  const expect = gather.gather!.expect;
  const transcript = transcriptRaw.trim();
  if (!transcript) return { outcome: 'UNCLEAR' };
  const lang = isLang(callLanguage) ? callLanguage : 'en-IN';
  const en = lang === 'en-IN' ? { value: transcript } : await orNotice(() => translateText(transcript, lang, 'en-IN'));
  const transcriptEn = en.value ?? '';

  let outcome: Outcome = classifySpeech(expect, [transcript, transcriptEn]);
  if (outcome !== 'STOP' && expect === 'TEACHBACK') {
    try {
      outcome = await checkTeachback({ itemDescription: gather.teachback?.description ?? '', patientWordsEn: transcriptEn || transcript });
    } catch (e) {
      if (!(e instanceof KeyNotSetError)) throw e;
      outcome = 'UNCLEAR'; // no AI key: conservative (re-explain, then a human callback)
    }
  }
  if (outcome !== 'STOP' && expect === 'FEELING') {
    // R7: deterministic danger screen first (any hit → DANGER), then the follow-up agent.
    if (dangerSigns([transcript, transcriptEn]).length) outcome = 'DANGER';
    else {
      try {
        outcome = await classifyFollowup(transcriptEn || transcript);
      } catch (e) {
        if (!(e instanceof KeyNotSetError)) throw e;
        outcome = 'UNCLEAR';
      }
    }
  }
  return { outcome, transcript, transcriptEn };
}
