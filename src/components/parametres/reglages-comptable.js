// Écran Paramètres réduit du comptable (MonnaieComptableView : monnaie et
// numéro imprimé sur les reçus), ouvert par « Paramètres école » du menu
// profil. Le poste Comptable n'a pas le module Paramètres dans sa carte de
// permissions : sans cette exception, le garde-fou des pages (App.jsx) le
// renvoyait aussitôt sur la Comptabilité, et l'écran restait introuvable.
// L'exception ne donne rien de plus : cet écran n'enregistre que par la RPC
// maj_reglages_compta (droit d'écriture compta), jamais la fiche école.
// Logique pure.
export const PAGE_PARAMETRES = "parametres";

// `role` : clé du poste (postes système = rôles historiques), sinon rôle enum.
export const estComptableSeul = (role) => role === "comptable";

export const reglagesComptableOuverts = (page, utilisateur) =>
  page === PAGE_PARAMETRES && estComptableSeul(utilisateur?.posteCle || utilisateur?.role);
