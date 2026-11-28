// Twilio webhook helpers (A8): request signature check and TwiML for one call turn.
// VERIFY against the current Twilio docs (signature scheme, <Gather> speech options, supported languages).
import { createHmac, timingSafeEqual } from 'node:crypto';
import { isKeySet } from '@nuskha/providers';
import type { TurnView } from '@nuskha/domain';

export const twilioEnabled = () => isKeySet('TWILIO_AUTH_TOKEN');
const base = () => (process.env.APP_BASE_URL || 'http://localhost:3000').replace(/\/$/, '');

/** Twilio's scheme: base64(HMAC-SHA1(authToken, fullUrl + sorted(params) as key+value)). */
export function twilioSignature(authToken: string, url: string, params: Record<string, string>): string {
  const data = Object.keys(params)
    .sort()
    .reduce((acc, k) => acc + k + params[k], url);
  return createHmac('sha1', authToken).update(Buffer.from(data, 'utf-8')).digest('base64');
}

export function signatureValid(authToken: string, url: string, params: Record<string, string>, header: string | null): boolean {
  if (!header) return false;
  const expected = Buffer.from(twilioSignature(authToken, url, params));
  const got = Buffer.from(header);
  return expected.length === got.length && timingSafeEqual(expected, got);
}

/** Parse a Twilio webhook and verify it was signed with our auth token (URL as Twilio called it). */
export async function readTwilioRequest(req: Request): Promise<{ ok: true; params: Record<string, string>; query: URLSearchParams } | { ok: false }> {
  if (!twilioEnabled()) return { ok: false };
  const u = new URL(req.url);
  const form = await req.formData().catch(() => null);
  const params: Record<string, string> = {};
  form?.forEach((v, k) => {
    if (typeof v === 'string') params[k] = v;
  });
  const url = `${base()}${u.pathname}${u.search}`;
  const ok = signatureValid(process.env.TWILIO_AUTH_TOKEN!.trim(), url, params, req.headers.get('x-twilio-signature'));
  return ok ? { ok: true, params, query: u.searchParams } : { ok: false };
}

export function escapeXml(s: string): string {
  return s.replace(/[<>&'"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' })[c]!);
}

const xml = (body: string) =>
  new Response(`<?xml version="1.0" encoding="UTF-8"?><Response>${body}</Response>`, { headers: { 'content-type': 'text/xml; charset=utf-8' } });

export const twimlHangup = (sayText?: string, language = 'en-IN') =>
  xml(`${sayText ? `<Say language="${escapeXml(language)}">${escapeXml(sayText)}</Say>` : ''}<Hangup/>`);

/** One turn: play each segment (cached TTS audio, or <Say> when there is no audio), then gather or hang up. */
export function twimlTurn(turn: TurnView): Response {
  const lang = escapeXml(turn.language);
  const speak = turn.say
    .map((s) => (s.audioUrl ? `<Play>${escapeXml(`${base()}${s.audioUrl}`)}</Play>` : `<Say language="${lang}">${escapeXml(s.text)}</Say>`))
    .join('');
  if (turn.end || !turn.gather) return xml(`${speak}<Hangup/>`);
  const q = `callId=${encodeURIComponent(turn.callId)}&amp;stepId=${encodeURIComponent(turn.gather.stepId)}`;
  const input = turn.gather.kind === 'dtmf' ? 'dtmf' : turn.gather.kind === 'speech' ? 'speech' : 'dtmf speech';
  const action = `${escapeXml(base())}/api/telephony/twilio/gather?${q}`;
  // No input before the timeout → the <Redirect> posts back with timeout=1 (treated as UNCLEAR).
  return xml(
    `<Gather input="${input}" numDigits="1" timeout="8" speechTimeout="auto" language="${lang}" action="${action}" method="POST">${speak}</Gather>` +
      `<Redirect method="POST">${action}&amp;timeout=1</Redirect>`,
  );
}
