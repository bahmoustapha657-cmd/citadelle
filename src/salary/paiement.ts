// ══════════════════════════════════════════════════════════════
//  Paiement d'un salaire — logique pure
// ══════════════════════════════════════════════════════════════
// Un salaire se paie PAR PERSONNE ET PAR MOIS : un agent qui cumule deux
// fonctions (enseignant au secondaire + administration) a deux fiches, mais
// reçoit une seule somme et signe un seul acte.
//
// Le paiement est écrit sur chaque fiche concernée (`paiement`, dans le jsonb
// `details`), avec un identifiant commun. Il fige les bons retenus : l'acte
// réimprimé reste celui qui a été signé, même si un bon change ensuite. Tant
// qu'il est là, la fiche est verrouillée (cf. estPayee et ses appelants) ; une
// annulation le retire et l'archive avec son motif (`paiementsAnnules`).

import type { BonPaye, ComplementSalaire, PaiementSalaire, SalaryRecord } from "./types";
import { normalizeSalaryName } from "./names";
import {
  estPayee, getNetFiche, getRetenueAbsences, getRevisionManuelle,
  getSalaryExecutionHours, getSalaryMontantBrut, isForfaitSalary,
} from "./records";
import { findBonsForSalary, type BonRecord } from "./aggregation";

const nombre = (v: unknown): number => Number(v) || 0;
const somme = (liste: number[]): number => liste.reduce((s, n) => s + n, 0);

const memePersonneEtMois = (a: SalaryRecord, b: SalaryRecord): boolean =>
  normalizeSalaryName(a.nom || "") === normalizeSalaryName(b.nom || "")
  && String(a.mois || "").trim() === String(b.mois || "").trim();

// Fiches réglées ensemble avec `fiche`. Payée : celles du même paiement. Non
// payée : toutes celles, encore à payer, de la même personne ce mois-là.
export function fichesDuPaiement(fiche: SalaryRecord = {}, salaires: SalaryRecord[] = []): SalaryRecord[] {
  if (estPayee(fiche)) {
    const liees = salaires.filter((s) => estPayee(s) && s.paiement?.id === fiche.paiement?.id);
    return liees.length ? liees : [fiche];
  }
  if (!normalizeSalaryName(fiche.nom || "")) return [fiche];
  const liees = salaires.filter((s) => !estPayee(s) && memePersonneEtMois(s, fiche));
  return liees.length ? liees : [fiche];
}

// Bons enregistrés pour cette fiche mais pas encore reportés dans sa colonne
// « Bon » : « Appliquer les bons » n'a pas été cliqué, le net est trop élevé.
export function bonsNonDeduits(fiche: SalaryRecord = {}, bons: BonRecord[] = []): number {
  if (estPayee(fiche)) return 0;
  const enregistres = somme(findBonsForSalary(fiche, bons).map((b) => nombre(b.montant)));
  return Math.max(0, enregistres - nombre(fiche.bon));
}

// Détail des bons RETENUS sur la fiche. Leur somme est toujours celle de la
// colonne « Bon » : un montant saisi à la main sans bon enregistré (ou des bons
// pas tous déduits) donne une ligne sans date ni motif, jamais un faux total.
export function detailBons(fiche: SalaryRecord = {}, bons: BonRecord[] = []): BonPaye[] {
  if (estPayee(fiche)) return fiche.paiement?.bons || [];
  const retenu = nombre(fiche.bon);
  if (!retenu) return [];
  const lignes = findBonsForSalary(fiche, bons)
    .map((b) => ({ id: b._id, date: String(b.date || ""), motif: String(b.motif || ""), montant: nombre(b.montant) }))
    .filter((b) => b.montant !== 0)
    .sort((a, b) => a.date.localeCompare(b.date));
  const enregistres = somme(lignes.map((b) => b.montant));
  if (enregistres > retenu) return [{ montant: retenu }];
  return enregistres < retenu ? [...lignes, { montant: retenu - enregistres }] : lignes;
}

export type PartSalaire = {
  fiche: SalaryRecord;
  forfait: boolean;
  heures: { prevues: number; cinquieme: number; nonFaites: number; faites: number } | null;
  brut: number;
  bons: BonPaye[];
  retenue: number;
  revision: number;
  revisionEdt: number;
  revisionManuelle: number;
  net: number;
};

export type SalaireAPayer = {
  nom: string;
  mois: string;
  parts: PartSalaire[];
  net: number;
  // Ce qu'il faut remettre : un net négatif (bons plus élevés que le salaire)
  // ne se paie pas.
  attendu: number;
  nonDeduits: number;
  paiement: PaiementSalaire | null;
};

// Tout ce que montrent la fenêtre « Payer » et l'acte imprimé.
export function preparerPaiement(fiches: SalaryRecord[] = [], bons: BonRecord[] = []): SalaireAPayer {
  const parts = fiches.map((fiche): PartSalaire => {
    const forfait = isForfaitSalary(fiche);
    return {
      fiche,
      forfait,
      heures: forfait ? null : {
        prevues: nombre(fiche.vhPrevu),
        cinquieme: nombre(fiche.cinqSem),
        nonFaites: nombre(fiche.nonExecute),
        faites: getSalaryExecutionHours(fiche),
      },
      brut: forfait ? nombre(fiche.montantForfait) : getSalaryMontantBrut(fiche),
      bons: detailBons(fiche, bons),
      retenue: getRetenueAbsences(fiche),
      revision: nombre(fiche.revision),
      revisionEdt: nombre(fiche.revisionEdt),
      revisionManuelle: getRevisionManuelle(fiche),
      net: getNetFiche(fiche),
    };
  });
  const net = somme(parts.map((p) => p.net));
  return {
    nom: fiches[0]?.nom || "",
    mois: fiches[0]?.mois || "",
    parts,
    net,
    attendu: Math.max(0, net),
    nonDeduits: somme(fiches.map((f) => bonsNonDeduits(f, bons))),
    paiement: estPayee(fiches[0]) ? (fiches[0].paiement as PaiementSalaire) : null,
  };
}

// Écart entre la somme remise et le net : positif = trop remis.
export const ecartPaiement = (attendu: number, montantRemis: unknown): number => nombre(montantRemis) - attendu;

// ── Paiement en plusieurs fois ──────────────────────────────────
export const complementsDe = (p: PaiementSalaire | null | undefined): ComplementSalaire[] => p?.complements || [];

// Somme remise le jour du paiement : celle de l'acte signé ce jour-là, qui se
// réimprime à l'identique même après un complément.
export const premierVersement = (p: PaiementSalaire): number =>
  nombre(p.montantRemis) - somme(complementsDe(p).map((c) => nombre(c.montant)));

export const resteDu = (salaire: SalaireAPayer): number =>
  (salaire.paiement ? Math.max(0, salaire.attendu - nombre(salaire.paiement.montantRemis)) : 0);

// Le paiement affiché est-il encore celui à compléter ? Faux si un autre poste
// l'a annulé, refait ou complété depuis. Une version qui ne le connaît pas
// encore (serveur en retard sur cet appareil) ne compte pas.
export function complementPerime(affichee: SalaryRecord, versions: SalaryRecord[] = []): boolean {
  const id = affichee.paiement?.id;
  const connus = new Set(complementsDe(affichee.paiement).map((c) => c.id));
  return versions.some((v) =>
    (v.paiementsAnnules || []).some((p) => p.id === id)
    || (estPayee(v) && v.paiement?.id !== id)
    || complementsDe(v.paiement).some((c) => !connus.has(c.id)));
}

// Un paiement qui ne suit pas la fiche s'explique : montant différent du net,
// ou bon laissé de côté.
export const motifObligatoire = (salaire: SalaireAPayer, montantRemis: unknown): boolean =>
  ecartPaiement(salaire.attendu, montantRemis) !== 0 || salaire.nonDeduits > 0;

// La fiche affichée est-elle encore bonne à payer ? `versions` : relues juste
// avant d'écrire, celle de l'appareil d'abord, puis celle du serveur
// (lireVersionsDoc).
//  - « paye » : un autre poste l'a déjà payée. Un paiement que CETTE fiche a
//    annulé et que le serveur connaît encore n'en est pas un.
//  - « modifie » : le net a changé depuis l'affichage. Seule la première
//    version compte : le serveur peut être en retard sur nos propres écritures.
export function conflitPaiement(affichee: SalaryRecord, versions: SalaryRecord[] = []): "paye" | "modifie" | null {
  const annules = new Set([affichee, ...versions]
    .flatMap((v) => v.paiementsAnnules || []).map((p) => p.id));
  if (versions.some((v) => estPayee(v) && !annules.has(v.paiement?.id || ""))) return "paye";
  if (versions[0] && getNetFiche(versions[0]) !== getNetFiche(affichee)) return "modifie";
  return null;
}

export type SuiviPaiements = {
  personnes: number;
  payees: number;
  aPayer: number;
  resteNet: number;
  remis: number;
};

// Où en est la paie du mois, en PERSONNES (deux fonctions = une personne).
export function suiviPaiements(salairesMois: SalaryRecord[] = []): SuiviPaiements {
  const parPersonne = new Map<string, SalaryRecord[]>();
  const remisParPaiement = new Map<string, number>();
  for (const s of salairesMois) {
    const cle = normalizeSalaryName(s.nom || "") || `#${s._id || parPersonne.size}`;
    parPersonne.set(cle, [...(parPersonne.get(cle) || []), s]);
    if (estPayee(s)) remisParPaiement.set(String(s.paiement?.id), nombre(s.paiement?.montantRemis));
  }
  let payees = 0;
  let resteNet = 0;
  for (const fiches of parPersonne.values()) {
    const restantes = fiches.filter((f) => !estPayee(f));
    if (!restantes.length) payees += 1;
    else resteNet += Math.max(0, somme(restantes.map(getNetFiche)));
  }
  return {
    personnes: parPersonne.size,
    payees,
    aPayer: parPersonne.size - payees,
    resteNet,
    remis: somme([...remisParPaiement.values()]),
  };
}

// Bon retenu sur un salaire payé : il figure sur l'acte signé, il ne se modifie
// plus. Un bon laissé de côté au paiement reste libre : il se reporte sur un
// autre mois.
export const bonRetenu = (bon: BonRecord = {}, salaires: SalaryRecord[] = []): boolean =>
  Boolean(bon._id) && salaires.some((s) => estPayee(s) && s.paiement?.bons?.some((b) => b.id === bon._id));

// Fiche déjà payée à laquelle se rattacherait ce bon (même personne, même
// mois, même section de paie) : trop tard pour le retenir sur ce salaire.
export function fichePayeeDuBon(bon: BonRecord = {}, salaires: SalaryRecord[] = []): SalaryRecord | null {
  return salaires.find((s) => estPayee(s) && findBonsForSalary(s, [bon]).length > 0) || null;
}

// N° lisible de l'acte, tiré de la fiche : le même acte réimprimé le garde.
// Après une annulation, le nouvel acte prend un rang (« -2 ») : deux papiers
// signés ne portent jamais le même numéro.
export function numeroActe(fiche: SalaryRecord = {}): string {
  const base = String(fiche._id || "").replace(/[^a-z0-9]/gi, "").slice(-6).toUpperCase();
  const rang = (fiche.paiementsAnnules?.length || 0) + 1;
  return rang > 1 ? `${base}-${rang}` : base;
}

// N° de l'acte d'un salaire (une ou deux fiches). Écrit sur le paiement : il ne
// dépend plus de l'ordre dans lequel les fiches sont lues.
export const numeroActeSalaire = (salaire: SalaireAPayer): string =>
  salaire.paiement?.acte || numeroActe(salaire.parts[0]?.fiche);
