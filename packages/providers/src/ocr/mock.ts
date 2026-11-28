import type { OcrProvider } from './types';

const LAB_REPORT = [
  'SRI SAI DIAGNOSTICS, NALGONDA',
  'Date: 02/11/2025',
  'Test: Lipid Profile',
  'Total Cholesterol: 228 mg/dL (ref < 200) HIGH',
  'LDL Cholesterol: 162 mg/dL (ref < 100) HIGH',
  'HDL Cholesterol: 41 mg/dL (ref > 40)',
  'Triglycerides: 175 mg/dL (ref < 150) HIGH',
  'Fasting Blood Sugar: 98 mg/dL (ref 70-100)',
].join('\n');

export const mockOcr: OcrProvider = {
  async ocr() {
    return { text: LAB_REPORT };
  },
};
