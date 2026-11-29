// Options for every OpenAI SDK client in the project (LLM agents, report OCR, fallback speech).
// OPENAI_BASE_URL points the SDK at an OpenAI-compatible gateway instead of api.openai.com.
// Empty / unset / "your-..." → the SDK's default (api.openai.com).
export function openaiClientOptions(apiKey: string): { apiKey: string; baseURL?: string } {
  const baseURL = process.env.OPENAI_BASE_URL?.trim();
  return baseURL && !/^your[-_]/i.test(baseURL) ? { apiKey, baseURL } : { apiKey };
}
