import { describe, expect, it } from 'vitest';
import { consentTextVersion } from './consent-version';

describe('consentTextVersion (R12)', () => {
  it('reviewed languages record v1', () => {
    expect(consentTextVersion('te-IN')).toBe('v1');
    expect(consentTextVersion('hi-IN')).toBe('v1');
    expect(consentTextVersion('en-IN')).toBe('v1');
  });
  it('AI-draft languages record v1-draft', () => {
    expect(consentTextVersion('sat-IN')).toBe('v1-draft');
    expect(consentTextVersion('ur-IN')).toBe('v1-draft');
  });
});
