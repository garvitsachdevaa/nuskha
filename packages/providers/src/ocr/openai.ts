import OpenAI from 'openai';
import type { OcrProvider } from './types';
import { requireKey } from '../keys';

let cached: OpenAI | null = null;
function client(): OpenAI {
  const apiKey = requireKey('OPENAI_API_KEY', 'Report reading');
  // Optional OpenAI-compatible proxy base URL (Braintrust, OpenRouter, Azure, …).
  const baseURL = process.env.OPENAI_BASE_URL?.trim() || undefined;
  if (!cached) cached = new OpenAI({ apiKey, ...(baseURL ? { baseURL } : {}) });
  return cached;
}

/**
 * OCR a medical document using OpenAI's vision-capable chat model. Accepts image types
 * (JPEG/PNG/WebP) directly and PDFs via the file input part. Returns the transcribed text,
 * with "[unreadable]" markers where the model is unsure (R8-adjacent — no invented values).
 */
export const openaiOcr: OcrProvider = {
  async ocr(file, mimeType) {
    const b64 = file.toString('base64');
    const part =
      mimeType === 'application/pdf'
        ? ({
            type: 'file',
            file: {
              filename: 'report.pdf',
              file_data: `data:application/pdf;base64,${b64}`,
            },
          } as const)
        : ({
            type: 'image_url',
            image_url: { url: `data:${mimeType};base64,${b64}` },
          } as const);

    const res = await client().chat.completions.create({
      model: process.env.LLM_MODEL_SMART || 'gpt-5',
      messages: [
        {
          role: 'user',
          // Chat completions types still omit the PDF file part — we're using a current API
          // shape so we cast to the generic content array.
          content: [
            part,
            {
              type: 'text',
              text: 'Transcribe all text in this medical document exactly as written. Mark unreadable parts as [unreadable]. Output plain text only, no markdown, no commentary.',
            },
          ] as unknown as ChatPart[],
        },
      ],
    });
    return { text: res.choices[0]?.message?.content ?? '' };
  },
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- SDK types evolve; see comment above
type ChatPart = any;
