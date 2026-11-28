export interface OcrProvider {
  ocr(file: Buffer, mimeType: string): Promise<{ text: string }>;
}
