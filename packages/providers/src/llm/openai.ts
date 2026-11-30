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

export const openaiLlm: LlmProvider = {
  async json<T>({ tier, system, user, schema, maxTokens, effort }: LlmJsonArgs<T>): Promise<T> {
    const model =
      tier === 'smart'
        ? process.env.LLM_MODEL_SMART || 'gpt-5'
        : process.env.LLM_MODEL_FAST || 'gpt-5-mini';
    // Only reasoning models (gpt-5*, o-series) accept reasoning_effort; others would reject it.
    const reasoning = effort && /^(gpt-5|o\d)/.test(model) ? { reasoning_effort: effort } : {};
    let lastErr: unknown;
    for (let attempt = 0; attempt < 2; attempt++) {
      const res = await client().chat.completions.create({
        model,
        ...reasoning,
        max_completion_tokens: maxTokens ?? 4000, // reasoning models also spend tokens on thinking
        response_format: { type: 'json_object' }, // JSON mode: the word "JSON" must appear in the messages
        messages: [
          {
            role: 'system',
            content: `${system}\n\nRespond with ONE JSON object only. No markdown, no commentary.`,
          },
          {
            role: 'user',
            content:
              attempt === 0
                ? user
                : `${user}\n\nYour previous output did not match the JSON schema: ${problemOf(lastErr)}\nFix exactly that and answer again with the complete JSON object.`,
          },
        ],
      });
      const text = res.choices[0]?.message?.content ?? '';
      try {
        return schema.parse(JSON.parse(text));
      } catch (e) {
        lastErr = e;
      }
    }
    throw new Error(`LLM JSON parse failed: ${String(lastErr)}`);
  },
};
