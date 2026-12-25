// Calcul des montants de fiche + construction des fiches de paie. Extrait de salary-utils.ts (découpage 2026-05-29).

import { SALARY_ALGO_VERSION } from "./types";
import type { Teacher, Person, ScheduleSlot, TeachingEntry, SalaryRecord } from "./types";
import { buildTeacherFullName } from "./names";
import {
  getScheduleSlotHours,
  getTeacherScheduleSlots,
  getTeacherFifthWeekHours,
  getTeacherWeeklyAmount,
  getTeacherFifthWeekAmount,
  getTeacherAbsenceHours,
  getTeacherAbsenceAmount,
  getWeightedPrimeHoraire,
  isRevisionSlot,
  splitTeachingEntriesByRevision,
} from "./schedule";

export function getSalaryExecutionHours(salary: SalaryRecord = {}): number {
  return (Number(salary.vhPrevu) || 0) + (Number(salary.cinqSem) || 0) - (Number(salary.nonExecute) || 0);
}

export function getSalaryMontantBrut(salary: SalaryRecord = {}): number {
  if (salary && salary.montantBrut !== undefined && salary.montantBrut !== null && Number.isFinite(Number(salary.montantBrut))) {
    return Number(salary.montantBrut);
  }
  return getSalaryExecutionHours(salary) * (Number(salary.primeHoraire) || 0);
}

// Retenue pour absences/retards injustifiés (registre des présences, appliquée
// par « ✔ Appliquer les absences ») : distincte des bons, qui sont des avances.
export function getRetenueAbsences(salary: SalaryRecord = {}): number {
  return Number(salary.retenueAbsences) || 0;
}

export function getSalaryNet(salary: SalaryRecord = {}): number {
  return getSalaryMontantBrut(salary) - (Number(salary.bon) || 0) - getRetenueAbsences(salary) + (Number(salary.revision) || 0);
}

// 5ᵉ semaine payée sur cette fiche ? C'est un CHOIX du comptable (« 📅
// Appliquer la 5ᵉ semaine »), plus un ajout d'office : la fiche garde les
// jours avec lesquels elle a été calculée. Les fiches générées avant ce choix
// l'ont donc, comme avant ; une fiche saisie à la main ne l'a pas.
export function hasFifthWeekApplied(salary: SalaryRecord = {}): boolean {
  return (salary.paramSnapshot?.jours5eme?.length || 0) > 0;
}

export function getForfaitNet(salary: SalaryRecord = {}): number {
  return Number(salary.montantForfait || 0) - Number(salary.bon || 0) - getRetenueAbsences(salary) + Number(salary.revision || 0);
}

// Payée au forfait (primaire, personnel) ou à l'heure (secondaire).
export const isForfaitSalary = (salary: SalaryRecord = {}): boolean =>
  salary.section === "Primaire" || salary.section === "Personnel";

// Net d'une fiche, quelle que soit sa section.
export const getNetFiche = (salary: SalaryRecord = {}): number =>
  (isForfaitSalary(salary) ? getForfaitNet(salary) : getSalaryNet(salary));

// Salaire payé : la fiche ne se modifie plus et ne se supprime plus, il faut
// d'abord annuler le paiement (cf. salary/paiement.ts).
export const estPayee = (salary: SalaryRecord = {}): boolean => Boolean(salary?.paiement?.id);

// Part de la colonne « Révision » saisie à la main (le reste vient des
// créneaux de révision de l'emploi du temps, `revisionEdt`).
export function getRevisionManuelle(salary: SalaryRecord = {}): number {
  return (Number(salary.revision) || 0) - (Number(salary.revisionEdt) || 0);
}

const heuresTexte = (heures: number): string => String(Math.round(heures * 10) / 10).replace(".", ",");

export function buildSecondarySalaryObservation(teacher: Teacher = {}, slots: ScheduleSlot[] = []): string {
  const heuresRevision = slots.filter(isRevisionSlot).reduce((sum, slot) => sum + getScheduleSlotHours(slot), 0);
  const parts = [`Statut: ${teacher.statut || "—"}`];
  if (heuresRevision > 0) parts.push(`Révisions : ${heuresTexte(heuresRevision)} h/sem`);
  if ((teacher.primeParClasse || []).some((item) => item.classe && item.prime)) {
    parts.push("Prime pondérée par classe");
  }
  return parts.join(" • ");
}

export type SecondarySalaryOptions = {
  mois?: string;
  emplois?: ScheduleSlot[];
  enseignements?: TeachingEntry[];
  jours5eme?: string[];
  primeDefaut?: number | string;
};

export function buildSecondarySalaryRecord(teacher: Teacher = {}, {
  mois,
  emplois = [],
  enseignements = [],
  jours5eme = [],
  primeDefaut = 0,
}: SecondarySalaryOptions = {}): SalaryRecord | null {
  const nomComplet = buildTeacherFullName(teacher);
  if (!nomComplet) return null;

  const creneaux = getTeacherScheduleSlots(emplois, teacher);
  // Les créneaux de révision sont payés dans la colonne « Révision » : ni
  // dans le volume horaire, ni dans le montant des cours (auparavant fondus
  // dans le montant, la colonne restait à 0). Le total payé ne change pas.
  const cours = creneaux.filter((slot) => !isRevisionSlot(slot));
  const revisions = creneaux.filter(isRevisionSlot);
  // Toutes les heures « Absent » sont reconnues sur l'ensemble des créneaux,
  // puis rangées côté cours ou côté révision.
  const absences = splitTeachingEntriesByRevision(enseignements, creneaux);
  const vhHebdo = Math.round(cours.reduce((sum, slot) => sum + getScheduleSlotHours(slot), 0) * 10) / 10;
  const vhPrevu = Math.round(vhHebdo * 4 * 10) / 10;
  const cinqSem = getTeacherFifthWeekHours(cours, jours5eme);
  const nonExecute = getTeacherAbsenceHours(absences.cours, teacher, creneaux);
  const montantHebdo = getTeacherWeeklyAmount(teacher, cours, primeDefaut);
  const montant5eme = getTeacherFifthWeekAmount(teacher, cours, jours5eme, primeDefaut);
  const montantAbsences = getTeacherAbsenceAmount(absences.cours, teacher, creneaux, primeDefaut);
  const heuresExecutees = Math.max(0, Math.round(((vhPrevu + cinqSem - nonExecute) || 0) * 10) / 10);
  const montantBrut = Math.max(0, Math.round((montantHebdo * 4) + montant5eme - montantAbsences));
  const primeHoraire = heuresExecutees > 0
    ? Math.round(montantBrut / heuresExecutees)
    : getWeightedPrimeHoraire(teacher, cours, primeDefaut);
  // Révisions du mois : 4 semaines (+ la 5ᵉ si appliquée), moins les heures
  // de révision « Absent ».
  const revisionEdt = Math.max(0, Math.round(
    (getTeacherWeeklyAmount(teacher, revisions, primeDefaut) * 4)
    + getTeacherFifthWeekAmount(teacher, revisions, jours5eme, primeDefaut)
    - getTeacherAbsenceAmount(absences.revision, teacher, creneaux, primeDefaut),
  ));

  return {
    algoVersion: SALARY_ALGO_VERSION,
    section: "Secondaire",
    mois,
    nom: nomComplet,
    matiere: teacher.matiere || "",
    niveau: teacher.grade || "",
    vhHebdo,
    vhPrevu,
    cinqSem,
    nonExecute,
    primeHoraire,
    montantBrut,
    revisionEdt,
    primesVariables: (teacher.primeParClasse || []).some((item) => Boolean(item.classe && item.prime)),
    observation: buildSecondarySalaryObservation(teacher, creneaux),
    paramSnapshot: {
      primeDefaut: Number(primeDefaut) || 0,
      jours5eme: Array.isArray(jours5eme) ? [...jours5eme] : [],
    },
  };
}

export type PrimarySalaryOptions = {
  mois?: string;
  getTeacherMonthlyForfait?: (teacher: Teacher) => number;
};

export function buildPrimarySalaryRecord(teacher: Teacher = {}, { mois, getTeacherMonthlyForfait }: PrimarySalaryOptions = {}): SalaryRecord | null {
  const nomComplet = buildTeacherFullName(teacher);
  if (!nomComplet) return null;

  return {
    algoVersion: SALARY_ALGO_VERSION,
    section: "Primaire",
    mois,
    nom: nomComplet,
    niveau: teacher.grade || teacher.classeTitle || teacher.classe || "",
    matiere: teacher.matiere || "",
    montantForfait: Number(getTeacherMonthlyForfait ? getTeacherMonthlyForfait(teacher) : 0),
    observation: `Statut: ${teacher.statut || "—"}${teacher.classeTitle ? ` · Titulaire ${teacher.classeTitle}` : ""}`,
  };
}

export function buildPersonnelSalaryRecord(person: Person = {}, { mois }: { mois?: string } = {}): SalaryRecord | null {
  const nomComplet = `${person.prenom || ""} ${person.nom || ""}`.trim();
  if (!nomComplet) return null;

  return {
    algoVersion: SALARY_ALGO_VERSION,
    section: "Personnel",
    mois,
    nom: nomComplet,
    poste: person.poste || "",
    categorie: person.categorie || "",
    montantForfait: Number(person.salaireBase || 0),
    observation: person.observation || "",
  };
}
