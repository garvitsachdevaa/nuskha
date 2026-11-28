import data from '../data/redflags.json' with { type: 'json' };

export type VitalsInput = Partial<
  Record<'bpSys' | 'bpDia' | 'pulse' | 'spo2' | 'tempC' | 'weightKg', number>
>;
export type Flag = { ruleId: string; label: string; evidence: string; action?: string };

type VitalRule = { field: keyof VitalsInput; op: '<' | '<=' | '>' | '>='; value: number };
type Rule = {
  id: string;
  label: string;
  keywords?: string[];
  trigger?: string[];
  any?: string[];
  vitals?: VitalRule[];
  vitalsMode?: 'any' | 'all';
  action?: string;
};

/** A negator within 3 words directly before the phrase ("no sweating", "without pain"). */
const NEG = /\b(no|not|without|denies|never|nahi)\b(\W+\w+){0,3}\W*$/i;

function hasPhrase(text: string, phrase: string): boolean {
  const t = text.toLowerCase();
  const p = phrase.toLowerCase();
  let idx = t.indexOf(p);
  while (idx !== -1) {
    const before = t.slice(Math.max(0, idx - 40), idx);
    if (!NEG.test(before)) return true;
    idx = t.indexOf(p, idx + 1);
  }
  return false;
}

const cmp = (a: number, op: VitalRule['op'], b: number): boolean =>
  op === '<' ? a < b : op === '<=' ? a <= b : op === '>' ? a > b : a >= b;

export const RED_FLAG_VERSION: string = (data as { version: string }).version;

export function evaluateRedFlags(textEn: string, vitals?: VitalsInput): Flag[] {
  const flags: Flag[] = [];
  const rules = (data as { rules: Rule[] }).rules;
  for (const r of rules) {
    if (r.keywords?.length) {
      const hit = r.keywords.find((k) => hasPhrase(textEn, k));
      if (hit) {
        flags.push({ ruleId: r.id, label: r.label, evidence: hit, action: r.action });
        continue;
      }
    }
    if (r.trigger?.length && r.any?.length) {
      const trig = r.trigger.some((k) => hasPhrase(textEn, k));
      const anyHit = r.any.find((k) => hasPhrase(textEn, k));
      if (trig && anyHit) {
        flags.push({ ruleId: r.id, label: r.label, evidence: anyHit, action: r.action });
        continue;
      }
    }
    if (r.vitals?.length && vitals) {
      const checks = r.vitals.map((v) => {
        const got = vitals[v.field];
        return got !== undefined && cmp(got, v.op, v.value);
      });
      const hit = r.vitalsMode === 'any' ? checks.some(Boolean) : checks.every(Boolean);
      if (hit) flags.push({ ruleId: r.id, label: r.label, evidence: 'vitals', action: r.action });
    }
  }
  return flags;
}
