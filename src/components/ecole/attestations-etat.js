// État des notes de l'année écoulée dans l'onglet Attestations / Certificats.
//
// Elles se lisent au SERVEUR (seules celles de l'année en cours sont sur
// l'appareil) : plusieurs secondes sur un réseau faible, 14 s mesurées le
// 2026-12-07 pour les 6 706 notes d'un primaire. Une pièce imprimée avant
// leur arrivée, ou après un échec de lecture, sortait sans moyenne et sans
// prévenir.
//
// Renvoie "sans-objet" (pas d'année précédente ou pas de collection : rien
// n'est chargé), "chargement", "echec" ou "pret".
export function etatNotesPrecedentes({ anneePrec = "", cleNotes = "", chargement = false, erreur = null } = {}) {
  if (!anneePrec || !cleNotes) return "sans-objet";
  if (chargement) return "chargement";
  return erreur ? "echec" : "pret";
}

// On n'imprime pas tant que les notes arrivent. Après un échec, l'impression
// reste possible (un nouvel élève n'a pas de moyenne à attendre), avec le
// message d'erreur affiché au-dessus de la liste.
export const impressionBloquee = (etat) => etat === "chargement";
