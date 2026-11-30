import { describe, expect, it } from 'vitest';
import { stripDemographics } from './queue-helpers';

describe('stripDemographics', () => {
  it('removes a leading age/sex prefix from the AI complaint', () => {
    expect(stripDemographics('45M, chest burning 3 days')).toBe('chest burning 3 days');
    expect(stripDemographics('62 F: fever with rash')).toBe('fever with rash');
  });
  it('leaves normal text alone', () => {
    expect(stripDemographics('Chest burning after food')).toBe('Chest burning after food');
    expect(stripDemographics('3 days of fever')).toBe('3 days of fever');
  });
});
