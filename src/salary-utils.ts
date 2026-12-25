// ══════════════════════════════════════════════════════════════
//  Salary utils — point d'entrée (barrel)
// ══════════════════════════════════════════════════════════════
// Le fichier monolithique de 637 LOC a été éclaté en modules
// thématiques sous `src/salary/` (refactor 2026-05-29). Ce barrel
// conserve les imports historiques (`import { X } from "./salary-utils"`)
// inchangés. Les helpers internes normalizeText / stripLegacyTeacherSuffix
// restent privés au domaine (non re-exportés ici).

export { SALARY_ALGO_VERSION } from "./salary/types";
export type {
  PrimeParClasse,
  Teacher,
  ScheduleSlot,
  TeachingEntry,
  Person,
  ParamSnapshot,
  BonPaye,
  ComplementSalaire,
  PaiementSalaire,
  PaiementAnnule,
  SalaryRecord,
  SalaryTotals,
} from "./salary/types";

export {
  buildTeacherFullName,
  matchesTeacherName,
  normalizeSalaryName,
} from "./salary/names";

export {
  getScheduleSlotHours,
  getTeacherScheduleSlots,
  getSlotPrimeForTeacher,
  getTeacherDefaultSlotHours,
  getTeacherFifthWeekHours,
  getTeacherWeeklyAmount,
  getTeacherFifthWeekAmount,
  getTeachingEntryHours,
  getTeacherAbsenceHours,
  getTeacherAbsenceAmount,
  getWeightedPrimeHoraire,
  isRevisionSlot,
  splitTeachingEntriesByRevision,
  getFifthWeekDays,
} from "./salary/schedule";

export {
  getSalaryExecutionHours,
  getSalaryMontantBrut,
  getSalaryNet,
  getForfaitNet,
  getNetFiche,
  isForfaitSalary,
  estPayee,
  getRetenueAbsences,
  getRevisionManuelle,
  hasFifthWeekApplied,
  buildSecondarySalaryObservation,
  buildSecondarySalaryRecord,
  buildPrimarySalaryRecord,
  buildPersonnelSalaryRecord,
} from "./salary/records";
export type {
  SecondarySalaryOptions,
  PrimarySalaryOptions,
} from "./salary/records";

export {
  getMissingSalaryProfiles,
  mergeSalaryWithManualFields,
  monthHasFifthWeek,
  findSalaryDuplicate,
  findBonsForSalary,
  sumBonsForSalary,
  findExistingSalaryDuplicates,
  pickBestSalaryFromGroup,
  groupSalariesByPersonMonth,
  summarizeSalaryTotals,
} from "./salary/aggregation";

export {
  bonRetenu,
  bonsNonDeduits,
  complementPerime,
  complementsDe,
  conflitPaiement,
  detailBons,
  ecartPaiement,
  fichePayeeDuBon,
  fichesDuPaiement,
  motifObligatoire,
  numeroActe,
  numeroActeSalaire,
  premierVersement,
  preparerPaiement,
  resteDu,
  suiviPaiements,
} from "./salary/paiement";
export type {
  PartSalaire,
  SalaireAPayer,
  SuiviPaiements,
} from "./salary/paiement";

export type {
  MissingSalaryProfilesOptions,
  MissingSalaryProfiles,
  BonRecord,
  SalaryPersonMonth,
} from "./salary/aggregation";
