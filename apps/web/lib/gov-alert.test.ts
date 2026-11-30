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
