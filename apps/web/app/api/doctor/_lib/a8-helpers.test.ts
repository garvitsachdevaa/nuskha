import { afterEach, describe, expect, it } from 'vitest';
import { doctorVoice, voiceCloneEnabled } from './voice-clone';
import { roomFor } from './video';

const saved = { ...process.env };
afterEach(() => {
  for (const k of ['VOICE_CLONE_ENABLED', 'ELEVENLABS_API_KEY', 'VIDEO_PROVIDER', 'JITSI_BASE_URL', 'AUTH_SECRET']) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
});

describe('doctor voice clone gating (R14)', () => {
  const consented = { voiceCloneConsent: true, voiceId: 'v123' };
  it('is off by default (flag false in config/app.json and env)', () => {
    delete process.env.VOICE_CLONE_ENABLED;
    expect(voiceCloneEnabled()).toBe(false);
    expect(doctorVoice(consented)).toBeUndefined();
  });
  it('needs the flag, a real ElevenLabs key AND recorded consent with a voice id', () => {
    process.env.VOICE_CLONE_ENABLED = 'true';
    process.env.ELEVENLABS_API_KEY = 'your-elevenlabs-api-key'; // placeholder = not set
    expect(doctorVoice(consented)).toBeUndefined();
    process.env.ELEVENLABS_API_KEY = 'test-value-not-a-real-key';
    expect(doctorVoice(consented)).toBe('v123');
    expect(doctorVoice({ voiceCloneConsent: false, voiceId: 'v123' })).toBeUndefined();
    expect(doctorVoice({ voiceCloneConsent: true, voiceId: null })).toBeUndefined();
  });
});

describe('video room', () => {
  it('mock by default (no external service, no URL)', () => {
    delete process.env.VIDEO_PROVIDER;
    expect(roomFor('case1')).toMatchObject({ provider: 'mock', roomUrl: null });
  });
  it('jitsi: stable, unguessable room per case', () => {
    process.env.VIDEO_PROVIDER = 'jitsi';
    process.env.AUTH_SECRET = 's1';
    const a = roomFor('case1');
    expect(a.roomUrl).toBe(`https://meet.jit.si/${a.roomName}`);
    expect(a.roomName).toMatch(/^nuskha-[0-9a-f]{24}$/);
    expect(roomFor('case1').roomName).toBe(a.roomName);
    expect(roomFor('case2').roomName).not.toBe(a.roomName);
    expect(a.roomName).not.toContain('case1');
    process.env.AUTH_SECRET = 's2';
    expect(roomFor('case1').roomName).not.toBe(a.roomName);
  });
});
