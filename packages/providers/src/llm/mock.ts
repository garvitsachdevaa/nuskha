import type { LlmJsonArgs, LlmProvider } from './types';
import intake from './fixtures/intake.json';
import structuredIntake from './fixtures/structured-intake.json';
import redflag from './fixtures/redflag.json';
import questionPlanner from './fixtures/question-planner.json';
import reportSummary from './fixtures/report-summary.json';
import caseSummary from './fixtures/case-summary.json';
import crossQuestion from './fixtures/cross-question.json';
import rxStructurer from './fixtures/rx-structurer.json';
import patientExplainer from './fixtures/patient-explainer.json';
import followup from './fixtures/followup.json';
import teachback from './fixtures/teachback.json';
import radarMapper from './fixtures/radar-mapper.json';
import translate from './fixtures/translate.json';
import considerations from './fixtures/considerations.json';
import answerParser from './fixtures/answer-parser.json';
import correction from './fixtures/correction.json';
import romanize from './fixtures/romanize.json';
import speakable from './fixtures/speakable.json';

/**
 * Canned agent outputs, keyed by the `#agent:<name>` tag that starts every agent's system prompt.
 * Dev and Abhinav refine their own fixtures. Add new agents here and in ./fixtures/<name>.json.
 */
export const MOCK_FIXTURES: Record<string, unknown> = {
  intake,
  'structured-intake': structuredIntake,
  redflag,
  'question-planner': questionPlanner,
  'report-summary': reportSummary,
  'case-summary': caseSummary,
  'cross-question': crossQuestion,
  'rx-structurer': rxStructurer,
  'patient-explainer': patientExplainer,
  followup,
  teachback,
  'radar-mapper': radarMapper,
  translate,
  considerations,
  'answer-parser': answerParser,
  correction,
  romanize,
  speakable,
};

export function agentTag(system: string): string | null {
  return /#agent:([\w-]+)/.exec(system)?.[1] ?? null;
}

/**
 * A fixture is either the output itself, or keyword variants so mock mode can tell scenarios apart:
 *   { "__variants": [{ "match": ["rash"], "output": {...} }], "__default": {...} }
 * The first variant whose keyword appears in the user prompt (case-insensitive) wins.
 * Used so the full demo (chest burning, then a fever-with-rash case for the radar) runs with no keys.
 */
type Variants = { __variants: { match: string[]; output: unknown }[]; __default: unknown };
const isVariants = (f: unknown): f is Variants =>
  !!f && typeof f === 'object' && Array.isArray((f as Partial<Variants>).__variants) && '__default' in f;

export function pickFixture(fixture: unknown, user: string): unknown {
  if (!isVariants(fixture)) return fixture;
  const text = user.toLowerCase();
  const hit = fixture.__variants.find((v) => v.match.some((m) => text.includes(m.toLowerCase())));
  return hit ? hit.output : fixture.__default;
}

export const mockLlm: LlmProvider = {
  async json<T>({ system, user, schema }: LlmJsonArgs<T>): Promise<T> {
    const tag = agentTag(system);
    if (!tag) throw new Error('Mock LLM: system prompt has no "#agent:<name>" tag line');
    const fixture = MOCK_FIXTURES[tag];
    if (fixture === undefined) throw new Error(`Mock LLM: no fixture for agent "${tag}"`);
    // Validate exactly like the real provider, so a broken fixture fails loudly in tests.
    return schema.parse(structuredClone(pickFixture(fixture, user)));
  },
};
