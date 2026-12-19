// ══════════════════════════════════════════════════════════════════════════
//  Encaissements comptés plusieurs fois — détection (logique pure)
// ══════════════════════════════════════════════════════════════════════════
// Deux postes qui travaillent hors ligne ne se voient pas. S'ils encaissent
// chacun le même mois d'un même élève, la FICHE ne garde qu'un paiement :
// « mens.Oct = Payé » est une seule case, écrite deux fois à l'identique
// (cf. fusion-jsonb). Le JOURNAL, lui, reçoit deux lignes à la synchro, et
// la caisse les compte toutes les deux : le solde « gonfle » sans que
// personne ne l'ait vu. Même effet, en ligne, avec un encaissement calculé
// sur une fiche périmée (cas réel : 600 000 GNF comptés deux fois).
//
// Règle : pour chaque poste (élève, année, mois, inscription ou frais), on
// compare ce que le journal retient à ce que la fiche retient.
//   • Journal : encaissements moins annulations, hors paires « erreur de
//     saisie corrigée » (lignesNeutralisees, comme la caisse).
//   • Fiche : le montant figé du poste s'il est soldé, sinon son acompte.
// Le poste est signalé quand le journal dépasse la fiche ET qu'au moins deux
// encaissements y comptent : un double encaissement en produit toujours
// deux, alors qu'un seul encaissement plus élevé que la fiche (tarif changé
// depuis, montant mal figé) n'est pas un double.
// Un journal EN DESSOUS de la fiche (paiements d'avant le journal) n'est
// pas une anomalie de caisse : la caisse retombe alors sur la fiche.
//
// Logique pure : aucune dépendance React, backend ni i18n.

import {
  acompteFrais, acompteInscription, acompteMois,
  getFraisAnnexesEleve, getTarifConfigForClasse, getTarifInscriptionForEleve,
  getTarifMensuelForClasse, montantInscriptionPaye, montantMoisPaye,
} from "../../mensualite-utils";
import { clePaiement, lignesNeutralisees } from "./paiements-journal";

// « Autre frais » journalisé autrefois sous "autrePayee" (cf. paiements-journal).
const idFrais = (mois) => (mois === "autrePayee" ? "autre" : mois);

// Ce que la fiche retient pour un poste : montant figé s'il est soldé, sinon
// l'acompte versé (0 si rien).
export function montantFiche(eleve = {}, { type, mois }, tarifsClasses = []) {
  if (type === "mensualite") {
    if ((eleve.mens || {})[mois] === "Payé") {
      return montantMoisPaye(eleve, mois, getTarifMensuelForClasse(tarifsClasses, eleve.classe));
    }
    return acompteMois(eleve, mois);
  }
  if (type === "inscription") {
    return eleve.inscriptionPayee
      ? montantInscriptionPaye(eleve, getTarifInscriptionForEleve(eleve, tarifsClasses))
      : acompteInscription(eleve);
  }
  if (type === "frais") {
    const id = idFrais(mois);
    const frais = getFraisAnnexesEleve(eleve, getTarifConfigForClasse(tarifsClasses, eleve.classe))
      .find((f) => f.id === id);
    return frais ? frais.verse : acompteFrais(eleve, id);
  }
  return 0;
}

const montant = (l) => Number(l.montant) || 0;
const ordre = (l) => l.createdAt || 0;

// Postes comptés plusieurs fois, du plus récent au plus ancien. Chacun :
// { cle, eleveId, eleve, eleveNom, classe, type, mois, libelle, compte,
//   fiche, enTrop, encaissements } — `compte` = ce que la caisse retient,
// `fiche` = ce que la fiche retient, `encaissements` = les lignes qui
// comptent (de la plus ancienne à la plus récente).
// `annee` : seules les lignes de cette année sont comparées aux fiches (les
// fiches portent l'état de l'année affichée).
export function encaissementsEnTrop({ paiements = [], eleves = [], tarifsClasses = [], annee = "" } = {}) {
  const lignes = paiements.filter((l) => l && (!annee || l.annee === annee) && l.eleveId);
  const neutres = lignesNeutralisees(lignes);
  const parId = new Map(eleves.map((e) => [e._id, e]));
  const parCle = new Map();
  for (const l of lignes) {
    if (neutres.has(l._id)) continue;
    const cle = clePaiement(l);
    if (!parCle.has(cle)) parCle.set(cle, []);
    parCle.get(cle).push(l);
  }
  const resultats = [];
  for (const [cle, groupe] of parCle) {
    const encaissements = groupe.filter((l) => l.statut !== "annule").sort((a, b) => ordre(a) - ordre(b));
    if (encaissements.length < 2) continue;
    const eleve = parId.get(groupe[0].eleveId);
    // Fiche supprimée : rien à quoi comparer (la caisse la suit déjà au journal).
    if (!eleve) continue;
    const compte = groupe.reduce((s, l) => s + (l.statut === "annule" ? -montant(l) : montant(l)), 0);
    const dernier = encaissements[encaissements.length - 1];
    const fiche = montantFiche(eleve, dernier, tarifsClasses);
    const enTrop = compte - fiche;
    if (enTrop <= 0) continue;
    resultats.push({
      cle,
      eleveId: eleve._id,
      eleve,
      eleveNom: dernier.eleveNom || `${eleve.nom || ""} ${eleve.prenom || ""}`.trim(),
      classe: eleve.classe || dernier.classe || "",
      type: dernier.type,
      mois: dernier.mois,
      libelle: String(dernier.libelle || dernier.mois || "").replace(/\s*\(solde\)$/, ""),
      compte,
      fiche,
      enTrop,
      encaissements,
    });
  }
  return resultats.sort((a, b) => ordre(b.encaissements.at(-1)) - ordre(a.encaissements.at(-1)));
}

// Total compté en trop.
export const totalEnTrop = (postes = []) => postes.reduce((s, p) => s + p.enTrop, 0);
