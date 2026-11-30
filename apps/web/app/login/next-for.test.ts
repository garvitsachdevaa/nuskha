import { describe, expect, it } from 'vitest';
import { loginAreaOf, nextFor } from './next-for';

describe('nextFor (where to go after login)', () => {
  it('goes home when there is no next', () => {
    expect(nextFor(null, '/booth')).toBe('/booth');
  });
  it('follows next inside the same role area', () => {
    expect(nextFor('/doctor/case/abc', '/doctor')).toBe('/doctor/case/abc');
    expect(nextFor('/gov/radar', '/gov/doctors')).toBe('/gov/radar');
    expect(nextFor('/booth?x=1', '/booth')).toBe('/booth?x=1');
  });
  it('ignores a next from another role area (no "can\'t open that page" loop)', () => {
    expect(nextFor('/booth', '/patient')).toBe('/patient');
    expect(nextFor('/patient', '/booth')).toBe('/booth');
    expect(nextFor('/doctor/case/abc', '/booth')).toBe('/booth');
  });
  it('follows next outside any role area (print, verify)', () => {
    expect(nextFor('/rx/123/print', '/booth')).toBe('/rx/123/print');
  });
  it('does not confuse a look-alike path with an area', () => {
    expect(nextFor('/boothy', '/patient')).toBe('/boothy');
  });
});

describe('loginAreaOf (which login to show)', () => {
  it('picks the part of the service from the page being opened', () => {
    expect(loginAreaOf('/doctor')).toBe('doctor');
    expect(loginAreaOf('/doctor/case/abc')).toBe('doctor');
    expect(loginAreaOf('/gov/radar')).toBe('gov');
    expect(loginAreaOf('/booth?x=1')).toBe('booth');
    expect(loginAreaOf('/patient')).toBe('patient');
  });
  it('is null for pages outside the four parts, or no page', () => {
    expect(loginAreaOf('/rx/abc')).toBeNull();
    expect(loginAreaOf('/doctors')).toBeNull();
    expect(loginAreaOf(null)).toBeNull();
  });
});
