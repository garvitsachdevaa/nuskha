import { afterEach, describe, expect, it } from 'vitest';
import { registerTranslate } from '@nuskha/providers';
import { STRUCTURED_INTAKE_OPENING_EN } from '@nuskha/agents';
import { openingText } from './index';

const prev = process.env.TRANSLATE_PROVIDER;
afterEach(() => {
  if (prev === undefined) delete process.env.TRANSLATE_PROVIDER;
  else process.env.TRANSLATE_PROVIDER = prev;
});

describe('booth opening question (fixed script)', () => {
  it('uses the hand-written text for English, Hindi and Telugu: no translation call', async () => {
    let calls = 0;
    registerTranslate('test-count', () => ({ translate: async (t) => { calls++; return t; } }));
    process.env.TRANSLATE_PROVIDER = 'test-count';
    expect(await openingText('en-IN')).toBe(STRUCTURED_INTAKE_OPENING_EN);
    expect(await openingText('hi-IN')).toMatch(/^कृपया अपनी तकलीफ़/);
    expect(await openingText('te-IN')).toMatch(/^దయచేసి మీ ఆరోగ్య సమస్యను/);
    expect(calls).toBe(0);
  });
  it('translates other languages once and reuses it', async () => {
    let calls = 0;
    registerTranslate('test-count2', () => ({ translate: async (t, o) => { calls++; return `«${o.to}» ${t}`; } }));
    process.env.TRANSLATE_PROVIDER = 'test-count2';
    const a = await openingText('gu-IN');
    const b = await openingText('gu-IN');
    expect(a).toBe(`«gu-IN» ${STRUCTURED_INTAKE_OPENING_EN}`);
    expect(b).toBe(a);
    expect(calls).toBe(1);
  });
});
