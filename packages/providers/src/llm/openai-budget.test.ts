import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

// A fake OpenAI client: records each request and replies from a script.
const calls: { max_completion_tokens: number; reasoning_effort?: string }[] = [];
let replies: { content: string; finish_reason: string }[] = [];
vi.mock('openai', () => ({
  default: class {
    chat = {
      completions: {
        create: async (req: { max_completion_tokens: number; reasoning_effort?: string }) => {
          calls.push({ max_completion_tokens: req.max_completion_tokens, reasoning_effort: req.reasoning_effort });
          const r = replies.shift()!;
          return { choices: [{ message: { content: r.content }, finish_reason: r.finish_reason }] };
        },
      },
    };
  },
}));

const { openaiLlm } = await import('./openai');
const Schema = z.object({ ok: z.boolean() });
process.env.OPENAI_API_KEY = 'test-openai-key';
afterEach(() => { calls.length = 0; replies = []; });

describe('OpenAI JSON calls on reasoning models', () => {
  it('gives the model thinking room on top of the answer budget', async () => {
    replies = [{ content: '{"ok":true}', finish_reason: 'stop' }];
    await openaiLlm.json({ tier: 'smart', system: 'JSON', user: 'x', schema: Schema, maxTokens: 3000, effort: 'low' });
    expect(calls[0]).toEqual({ max_completion_tokens: 6000, reasoning_effort: 'low' });
  });

  it('an empty answer (budget spent thinking) is retried with more room and lighter reasoning', async () => {
    replies = [{ content: '', finish_reason: 'length' }, { content: '{"ok":true}', finish_reason: 'stop' }];
    const out = await openaiLlm.json({ tier: 'smart', system: 'JSON', user: 'x', schema: Schema, maxTokens: 3000 });
    expect(out).toEqual({ ok: true });
    expect(calls[0]!.max_completion_tokens).toBe(11000); // 3000 + default thinking room
    expect(calls[1]).toEqual({ max_completion_tokens: 22000, reasoning_effort: 'low' });
  });

  it('says clearly when the model never answers', async () => {
    replies = [{ content: '', finish_reason: 'length' }, { content: '', finish_reason: 'length' }];
    await expect(openaiLlm.json({ tier: 'fast', system: 'JSON', user: 'x', schema: Schema })).rejects.toThrow(/returned no answer/);
  });
});
