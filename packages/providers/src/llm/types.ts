import type { z } from 'zod';
export interface LlmJsonArgs<T> {
  tier: 'smart' | 'fast';
  system: string;
  user: string;
  // Input type left open so schemas with .default() (input ≠ output) are accepted.
  schema: z.ZodType<T, z.ZodTypeDef, unknown>;
  maxTokens?: number;
  /**
   * How long a reasoning model may "think" before answering. Lower is much faster; use 'low' for
   * plain extraction. Ignored by providers/models without reasoning. Default: the model's own.
   */
  effort?: 'minimal' | 'low' | 'medium' | 'high';
}
export interface LlmProvider { json<T>(args: LlmJsonArgs<T>): Promise<T> }
