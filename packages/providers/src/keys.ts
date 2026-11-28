export const KEY_FEATURES: Record<string, string> = {
  OPENAI_API_KEY: 'AI assistant (summaries, questions, prescriptions), report reading, optional speech',
  SARVAM_API_KEY: 'Indian-language speech and translation',
  ELEVENLABS_API_KEY: 'Alternative natural voices',
  EXOTEL_TOKEN: 'Real phone calls (Exotel)',
  TWILIO_AUTH_TOKEN: 'Real phone calls (Twilio)',
};

export function isKeySet(name: string): boolean {
  const v = process.env[name]?.trim();
  return !!v && !/^(your[-_]|<|changeme|change-me|placeholder|xxx)/i.test(v);
}

export class KeyNotSetError extends Error {
  constructor(
    public keyName: string,
    public feature: string,
  ) {
    super(`${keyName} not set`);
  }
}

export function requireKey(name: string, feature: string): string {
  if (!isKeySet(name)) throw new KeyNotSetError(name, feature);
  return process.env[name]!.trim();
}

/** Status for the UI. Booleans only, never key values. */
export function keyStatus() {
  return Object.entries(KEY_FEATURES).map(([key, feature]) => ({ key, feature, set: isKeySet(key) }));
}
