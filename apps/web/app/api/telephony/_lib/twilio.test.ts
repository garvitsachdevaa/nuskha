import { afterEach, describe, expect, it } from 'vitest';
import type { TurnView } from '@nuskha/domain';
import { escapeXml, signatureValid, twilioSignature, twimlTurn } from './twilio';
import { toE164India } from '../../../../../../packages/providers/src/telephony/twilio';

describe('Twilio request signature', () => {
  // Reference value computed with Twilio's official library (twilio@5 getExpectedTwilioSignature).
  const token = '12345';
  const url = 'https://mycompany.com/myapp.php?foo=1&bar=2';
  const params = { CallSid: 'CA1234567890ABCDE', Caller: '+12349013030', Digits: '1234', From: '+12349013030', To: '+18005551212' };
  it('matches the documented example', () => {
    expect(twilioSignature(token, url, params)).toBe('0/KCTR6DLpKmkAf8muzZqo1nDgQ=');
  });
  it('rejects a wrong or missing signature, or tampered params', () => {
    expect(signatureValid(token, url, params, '0/KCTR6DLpKmkAf8muzZqo1nDgQ=')).toBe(true);
    expect(signatureValid(token, url, params, null)).toBe(false);
    expect(signatureValid(token, url, { ...params, Digits: '9' }, '0/KCTR6DLpKmkAf8muzZqo1nDgQ=')).toBe(false);
    expect(signatureValid('other-token', url, params, '0/KCTR6DLpKmkAf8muzZqo1nDgQ=')).toBe(false);
  });
});

describe('TwiML for a call turn', () => {
  const prev = process.env.APP_BASE_URL;
  afterEach(() => {
    if (prev === undefined) delete process.env.APP_BASE_URL;
    else process.env.APP_BASE_URL = prev;
  });
  const turn: TurnView = {
    callId: 'c1',
    type: 'RX_EXPLAIN',
    status: 'ANSWERED',
    language: 'te-IN',
    say: [
      { text: 'నమస్తే <Shubham> & co', audioUrl: '/api/files/tts/a.wav' },
      { text: 'Press 1 to repeat', audioUrl: '' },
    ],
    gather: { stepId: 'repeat', kind: 'both', expect: 'REPEAT_OR_NEXT' },
    end: false,
  };
  it('plays cached audio from the public base URL, <Say>s text without audio, then gathers', async () => {
    process.env.APP_BASE_URL = 'https://demo.example.org/';
    const xml = await twimlTurn(turn).text();
    expect(xml).toContain('<Play>https://demo.example.org/api/files/tts/a.wav</Play>');
    expect(xml).toContain('<Say language="te-IN">Press 1 to repeat</Say>');
    expect(xml).toContain('<Gather input="dtmf speech" numDigits="1"');
    expect(xml).toContain('action="https://demo.example.org/api/telephony/twilio/gather?callId=c1&amp;stepId=repeat"');
    expect(xml).toContain('<Redirect method="POST">https://demo.example.org/api/telephony/twilio/gather?callId=c1&amp;stepId=repeat&amp;timeout=1</Redirect>');
  });
  it('hangs up at the end of the script', async () => {
    const xml = await twimlTurn({ ...turn, gather: null, end: true }).text();
    expect(xml).toMatch(/<Hangup\/><\/Response>$/);
    expect(xml).not.toContain('<Gather');
  });
  it('escapes XML', () => {
    expect(escapeXml(`<a href="x">&'`)).toBe('&lt;a href=&quot;x&quot;&gt;&amp;&apos;');
  });
});

describe('Indian numbers to E.164', () => {
  it('formats 10-digit mobiles and keeps E.164', () => {
    expect(toE164India('9000000001')).toBe('+919000000001');
    expect(toE164India('09000000001')).toBe('+919000000001');
    expect(toE164India('919000000001')).toBe('+919000000001');
    expect(toE164India('+14155550100')).toBe('+14155550100');
  });
});
