// Types partagés du domaine paie. Extrait de salary-utils.ts (découpage 2026-05-29).

// Bumper à chaque changement de formule de salaire (heures, prime, montantBrut)
// qui rendrait les fiches précédentes non reproductibles.
// v2 (2026-12-03) : les créneaux de révision sortent du volume horaire et du
// montant des cours, pour la colonne « Révision » (revisionEdt).
export const SALARY_ALGO_VERSION = 2;

export type PrimeParClasse = {
  classe?: string;
  prime?: number | string;
};

export type Teacher = {
  _id?: string;
  nom?: string;
  prenom?: string;
  nomComplet?: string;
  enseignantNom?: string;
  matiere?: string;
  classe?: string;
  classeTitle?: string;
  grade?: string;
  statut?: string;
  primeHoraire?: number | string;
  primeParClasse?: PrimeParClasse[];
  montantForfait?: number | string;
  salaireBase?: number | string;
  forfait?: number | string;
};

export type ScheduleSlot = {
  jour?: string;
  heureDebut?: string;
  heureFin?: string;
  classe?: string;
  enseignant?: string;
  type?: string;
  primeRevision?: number | string;
};

export type TeachingEntry = {
  heure?: string;
  classe?: string;
  enseignantNom?: string;
  statut?: string;
};

export type Person = {
  nom?: string;
  prenom?: string;
  poste?: string;
  categorie?: string;
  salaireBase?: number | string;
  statut?: string;
  observation?: string;
};

export type ParamSnapshot = {
  primeDefaut: number;
  jours5eme: string[];
};

// Bon retenu sur un salaire payé, figé au paiement. Sans date ni motif : montant
// saisi à la main dans la colonne « Bon ».
export type BonPaye = {
  id?: string;
  date?: string;
  motif?: string;
  montant: number;
};

// Paiement d'un salaire (cf. salary/paiement.ts). Une personne à deux fonctions
// a deux fiches et UN paiement : même `id` et même `montantRemis` sur les deux.
export type PaiementSalaire = {
  id: string;
  date: string; // AAAA-MM-JJ
  par: string; // qui a payé
  le: number; // horodatage de la saisie
  netTotal: number; // net à payer, toutes fonctions
  // Somme réellement remise à ce jour, toutes fonctions, compléments compris.
  montantRemis: number;
  motif?: string; // pourquoi le montant remis ne suit pas la fiche
  bons: BonPaye[]; // bons retenus sur CETTE fiche
  acte?: string; // n° de l'acte signé (absent des tout premiers paiements)
  complements?: ComplementSalaire[]; // sommes remises plus tard, dans l'ordre
};

// Reste d'un salaire payé en partie, remis plus tard contre un acte signé.
export type ComplementSalaire = {
  id: string;
  date: string; // AAAA-MM-JJ
  par: string;
  le: number;
  montant: number;
};

export type PaiementAnnule = PaiementSalaire & {
  annuleLe: number;
  annulePar: string;
  motifAnnulation: string;
};

export type SalaryRecord = {
  _id?: string;
  algoVersion?: number;
  section?: "Primaire" | "Secondaire" | "Personnel" | string;
  mois?: string;
  nom?: string;
  matiere?: string;
  niveau?: string;
  poste?: string;
  categorie?: string;
  vhHebdo?: number;
  vhPrevu?: number;
  cinqSem?: number;
  nonExecute?: number;
  primeHoraire?: number;
  montantBrut?: number | string;
  montantForfait?: number | string;
  primesVariables?: boolean;
  observation?: string;
  paramSnapshot?: ParamSnapshot;
  bon?: number | string;
  // Colonne « Révision » : total payé (créneaux de l'EDT + ajout à la main).
  revision?: number | string;
  // Part de `revision` calculée depuis les créneaux de révision de l'EDT.
  revisionEdt?: number;
  retenueAbsences?: number | string;
  detailAbsences?: string;
  // Salaire payé : la fiche est verrouillée. null après une annulation.
  paiement?: PaiementSalaire | null;
  paiementsAnnules?: PaiementAnnule[];
  createdAt?: number;
  updatedAt?: number;
};

export type SalaryTotals = {
  montant: number;
  bon: number;
  retenue: number;
  revision: number;
  net: number;
};
