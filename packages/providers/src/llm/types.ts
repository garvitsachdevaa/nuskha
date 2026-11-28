import type { z } from 'zod';
export interface LlmJsonArgs<T> {
  tier: 'smart' | 'fast';
  system: string;
  user: string;
  // Input type left open so schemas with .default() (input ≠ output) are accepted.
  schema: z.ZodType<T, z.ZodTypeDef, unknown>;
  maxTokens?: number;
}
export interface LlmProvider { json<T>(args: LlmJsonArgs<T>): Promise<T> }
