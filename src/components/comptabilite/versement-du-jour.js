// ══════════════════════════════════════════════════════════════════════════
//  Versement du jour — ce qu'un élève a payé AUJOURD'HUI, lu au journal
// ══════════════════════════════════════════════════════════════════════════
// Le reçu imprimé juste après un encaissement met en avant « Versement du
// JJ/MM/AAAA : montant ». Réimprimé depuis la ligne de l'élève, ou en reçu
// famille, il ne le disait pas : la fiche dit ce qui est payé, pas QUAND —
// un acompte n'y porte même pas de date. Le journal des encaissements, lui,
// garde chaque mouvement daté (paiements-journal.js) : on y relit ceux du
// jour.
//
//   • une saisie corrigée (erreur de saisie) ne compte pas : l'encaissement
//     et sa correction sont neutralisés (lignesNeutralisees) ;
//   • un remboursement du jour retire son montant des encaissements du jour
//     de la même clé (même mois ou même frais), les plus récents d'abord ;
//   • les lignes encore gardées sur l'appareil (journal-en-attente) comptent :
//     l'argent est entré, seule leur écriture attend le réseau.
//
// Logique pure : aucune dépendance React ni backend.
import { clePaiement, lignesNeutralisees } from "./paiements-journal";
import { cleJour, parseDateSouple } from "./caisse/caisse-utils";

// Date affichée sur le reçu : même forme que l'encaissement (EncaisserModale).
const dateAffichee = (d) => d.toLocaleDateString("fr-FR");

// Lignes du journal et lignes en attente, sans doublon : une ligne renvoyée
// dont la réponse s'est perdue est à la fois au journal et sur l'appareil,
// sous le même id (fixé à la saisie).
const sansDoublon = (lignes) => {
  const vus = new Set();
  return lignes.filter((l) => {
    if (!l?._id) return true;
    if (vus.has(l._id)) return false;
    vus.add(l._id);
    return true;
  });
};

// `lignes` : journal des encaissements (+ lignes en attente). Renvoie
// { date, total, lignes: [{ libelle, montant }] } — la forme du `versement`
// des reçus (recus.js) — ou null si rien n'a été payé ce jour-là.
export function versementDuJour(lignes = [], eleveId, maintenant = new Date()) {
  if (!eleveId) return null;
  const jour = cleJour(maintenant);
  const siennes = sansDoublon(lignes).filter((l) => l?.eleveId === eleveId);
  // Les paires « erreur de saisie » s'apparient sur TOUT le journal de l'élève :
  // la correction d'aujourd'hui peut viser un encaissement d'hier.
  const neutres = lignesNeutralisees(siennes.filter((l) => l._id));
  const duJour = siennes
    .filter((l) => !neutres.has(l._id))
    .filter((l) => {
      const d = parseDateSouple(l.date);
      return d && cleJour(d) === jour;
    })
    .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));

  const encaisses = duJour
    .filter((l) => l.statut !== "annule")
    .map((l) => ({ cle: clePaiement(l), libelle: l.libelle || "", montant: Number(l.montant) || 0 }));
  for (const rendu of duJour.filter((l) => l.statut === "annule")) {
    let reste = Number(rendu.montant) || 0;
    const cle = clePaiement(rendu);
    for (let i = encaisses.length - 1; i >= 0 && reste > 0; i -= 1) {
      if (encaisses[i].cle !== cle) continue;
      const pris = Math.min(encaisses[i].montant, reste);
      encaisses[i].montant -= pris;
      reste -= pris;
    }
  }

  const retenues = encaisses.filter((l) => l.montant > 0).map(({ libelle, montant }) => ({ libelle, montant }));
  if (!retenues.length) return null;
  return {
    date: dateAffichee(maintenant),
    total: retenues.reduce((s, l) => s + l.montant, 0),
    lignes: retenues,
  };
}

// Reçu imprimé juste après un encaissement : tout ce que le journal du jour
// connaît (le parent a pu payer en plusieurs fois), plus les lignes de CE
// versement qu'il n'a pas encore — le journal peut avoir un temps de retard
// sur l'écran.
export function versementPourRecu(duJour, versement) {
  if (!versement) return duJour || null;
  if (!duJour) return versement;
  const connues = [...duJour.lignes];
  const manquantes = versement.lignes.filter((l) => {
    const i = connues.findIndex((c) => c.libelle === l.libelle && c.montant === l.montant);
    if (i < 0) return true;
    connues.splice(i, 1);
    return false;
  });
  const lignes = [...duJour.lignes, ...manquantes];
  return { date: versement.date || duJour.date, total: lignes.reduce((s, l) => s + l.montant, 0), lignes };
}
