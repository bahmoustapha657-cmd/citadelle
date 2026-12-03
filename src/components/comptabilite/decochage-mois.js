// ══════════════════════════════════════════════════════════════
//  Décocher une mensualité déjà payée : qui peut, et pour quel motif
// ══════════════════════════════════════════════════════════════
// Règle générale : retirer un encaissement exige l'autorisation de la
// Direction (verrou « Comptable » ouvert dans Administration → Autorisation
// de modification, ou compte Direction/admin) — c'est `canEdit`. Sans elle,
// la case d'un mois payé ne se décoche pas.
//
// Exception, à la demande de l'école : La Citadelle corrige elle-même une
// case cochée PAR ERREUR, sans attendre l'autorisation. Le motif est alors
// forcément « erreur de saisie » (aucune sortie de caisse) ; un remboursement
// reste soumis à l'autorisation de la Direction, comme partout. La trace
// (journal des paiements + historique des actions, explication comprise)
// est la même que pour un décochage autorisé.
//
// Clé = schoolId (code école d'origine), comme finances-claires.js.
const ECOLES_ERREUR_SAISIE_SANS_VERROU = new Set(["citadelle"]);

export const erreurSaisieSansVerrou = (schoolId) => ECOLES_ERREUR_SAISIE_SANS_VERROU.has(schoolId);

const TOUS_LES_MOTIFS = ["erreur_saisie", "remboursement"];

// Motifs proposés pour décocher un mois payé ; liste vide = décochage refusé.
// `canCreate` faux (lecture seule, année archivée) : rien ne s'écrit.
export function motifsDecochageMois({ canCreate, canEdit, schoolId }) {
  if (!canCreate) return [];
  if (canEdit) return TOUS_LES_MOTIFS;
  return erreurSaisieSansVerrou(schoolId) ? ["erreur_saisie"] : [];
}
