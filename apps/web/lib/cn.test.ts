import { describe, expect, it } from 'vitest';
import { cn } from './cn';

describe('cn', () => {
  it('keeps custom text sizes next to text colours', () => {
    expect(cn('text-h1 font-semibold', 'text-emergency')).toBe('text-h1 font-semibold text-emergency');
  });
  it('still resolves real conflicts', () => {
    expect(cn('text-h1', 'text-h2')).toBe('text-h2');
    expect(cn('px-2', 'px-4')).toBe('px-4');
  });
});
