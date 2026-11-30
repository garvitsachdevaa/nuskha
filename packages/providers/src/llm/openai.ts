import OpenAI from 'openai';
import type { LlmJsonArgs, LlmProvider } from './types';
import { requireKey } from '../keys';
import { openaiClientOptions } from '../openai-client';

let cached: OpenAI | null = null;
function client() {
  // Created lazily so a missing key never crashes startup; requireKey throws KeyNotSetError at call time.
  const apiKey = requireKey('OPENAI_API_KEY', 'AI assistant');
  if (!cached) cached = new OpenAI(openaiClientOptions(apiKey));
  return cached;
}

/** A short, model-readable reason why the last answer was rejected (zod issues or JSON error). */
function problemOf(e: unknown): string {
  const issues = (e as { issues?: { path: (string | number)[]; message: string }[] } | null)?.issues;
  if (Array.isArray(issues) && issues.length) {
    return issues.slice(0, 8).map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`).join('; ');
  }
  return (e instanceof Error ? e.message : String(e)).slice(0, 300);
}

type Effort = NonNullable<LlmJsonArgs<unknown>['effort']>;

/**
 * Reasoning models (gpt-5*, o-series) spend part of the token budget thinking before they answer, and an
 * answer cut off by the budget comes back EMPTY ("Unexpected end of JSON input"). So they get thinking
 * room on top of the answer budget, sized to the reasoning effort (default = medium).
 */
const THINK_ROOM: Record<Effort | 'default', number> = { minimal: 1000, low: 3000, medium: 8000, high: 16000, default: 8000 };
const LIGHTER: Record<Effort, Effort> = { high: 'medium', medium: 'low', low: 'minimal', minimal: 'minimal' };

export const openaiLlm: LlmProvider = {
  async json<T>({ tier, system, user, schema, maxTokens, effort }: LlmJsonArgs<T>): Promise<T> {
    const model =
      tier === 'smart'
        ? process.env.LLM_MODEL_SMART || 'gpt-5'
        : process.env.LLM_MODEL_FAST || 'gpt-5-mini';
    // Only reasoning models accept reasoning_effort; others would reject it.
    const reasoningModel = /^(gpt-5|o\d)/.test(model);
    let eff: Effort | undefined = effort;
    let budget = (maxTokens ?? 4000) + (reasoningModel ? THINK_ROOM[eff ?? 'default'] : 0);
    let lastErr: unknown;
    let empty = false;
    for (let attempt = 0; attempt < 2; attempt++) {
      const res = await client().chat.completions.create({
        model,
        ...(reasoningModel && eff ? { reasoning_effort: eff } : {}),
        max_completion_tokens: budget,
        response_format: { type: 'json_object' }, // JSON mode: the word "JSON" must appear in the messages
        messages: [
          {
            role: 'system',
            content: `${system}\n\nRespond with ONE JSON object only. No markdown, no commentary.`,
          },
          {
            role: 'user',
            content:
              attempt === 0 || empty
                ? user
                : `${user}\n\nYour previous output did not match the JSON schema: ${problemOf(lastErr)}\nFix exactly that and answer again with the complete JSON object.`,
          },
        ],
      });
      const choice = res.choices[0];
      const text = choice?.message?.content ?? '';
      if (!text.trim()) {
        // Ran out of budget while thinking: retry with twice the room and lighter reasoning,
        // not the same request again.
        empty = true;
        lastErr = new Error(`the model returned no answer (finish_reason: ${choice?.finish_reason ?? 'unknown'}, budget ${budget} tokens)`);
        budget *= 2;
        if (reasoningModel) eff = LIGHTER[eff ?? 'medium'];
        continue;
      }
      empty = false;
      try {
        return schema.parse(JSON.parse(text));
      } catch (e) {
        lastErr = e;
      }
    }
    throw new Error(`LLM JSON parse failed: ${problemOf(lastErr)}`);
  },
};
