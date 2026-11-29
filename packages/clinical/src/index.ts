export { evaluateRedFlags, RED_FLAG_VERSION } from './redflags';
export type { Flag, VitalsInput } from './redflags';
export {
  nextQuestion,
  fitsPatient,
  flattenBanks,
  BANKS,
  KNOWN_CATEGORIES,
} from './questions';
export type {
  AnswerType,
  HistoryLite,
  PatientLite,
  PlannedQuestion,
  QuestionItem,
} from './questions';
export { specialtyFor, categoriesFor } from './specialty';
