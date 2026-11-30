/** "45M, chest burning…" → "chest burning…": the queue shows age/sex from the patient record, not AI text. */
export const stripDemographics = (s: string) => s.replace(/^\s*\d{1,3}\s*[MFO]\b[,:;.\s-]*/i, '');
