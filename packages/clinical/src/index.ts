export { evaluateRedFlags, RED_FLAG_VERSION } from './redflags';
export type { Flag, VitalsInput } from './redflags';
export {
  nextQuestion,
  flattenBanks,
  isApplicable,
  BANKS,
  KNOWN_CATEGORIES,
} from './questions';
export type {
  AnswerType,
  HistoryLite,
  PatientContext,
  PlannedQuestion,
  QuestionItem,
} from './questions';
export { specialtyFor, categoriesFor, categoriesMentionedIn } from './specialty';
export { cToF, fToC, formatTempF, FEVER_F } from './temperature';
