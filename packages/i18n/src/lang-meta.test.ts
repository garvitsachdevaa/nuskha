import { describe, expect, it } from 'vitest';
import { LANG_META, isRtl, langMeta, REVIEWED_LANGS, scriptOf } from './lang-meta';
import { messages, UI_LANGS } from './index';

describe('LANG_META', () => {
  it('covers every UI language exactly', () => {
    expect(Object.keys(LANG_META).sort()).toEqual([...UI_LANGS].sort());
  });
  it('marks only te/hi/en as reviewed', () => {
    expect([...REVIEWED_LANGS].sort()).toEqual(['en-IN', 'hi-IN', 'te-IN']);
  });
  it('knows RTL languages', () => {
    expect(['ur-IN', 'ks-IN', 'sd-IN'].every(isRtl)).toBe(true);
    expect(isRtl('te-IN')).toBe(false);
  });
  it('maps Manipuri to Bengali script (what mni.json contains)', () => {
    expect(scriptOf('mni-IN')).toBe('beng');
  });
  it('patient UI only where patient strings exist', () => {
    expect(
      Object.values(LANG_META)
        .filter((m) => m.patientUi)
        .map((m) => m.code)
        .sort(),
    ).toEqual(['en-IN', 'hi-IN', 'te-IN']);
  });
  it('patientUi stays in sync with which JSON files carry patient.* strings', () => {
    for (const code of UI_LANGS) {
      expect(LANG_META[code]!.patientUi, code).toBe('patient' in (messages[code] as object));
    }
  });
  it('unknown code falls back to English meta', () => {
    expect(langMeta('xx').code).toBe('en-IN');
  });
});
