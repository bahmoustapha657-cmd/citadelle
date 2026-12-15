// Numéro du comptable imprimé sur les reçus (ecoles.extra.telephoneComptable).
// Mêmes bornes que le serveur (maj_reglages_compta, migration
// 20261215132943_telephone_comptable.sql) : chiffres, espaces et + ( ) . / , -,
// 40 caractères au plus ; vide = rien d'imprimé. Logique pure.
export const LONGUEUR_TELEPHONE_COMPTABLE = 40;

export const normaliserTelephoneComptable = (valeur) => String(valeur ?? "").trim().replace(/\s+/g, " ");

export const telephoneComptableValide = (valeur) => {
  const tel = normaliserTelephoneComptable(valeur);
  return tel.length <= LONGUEUR_TELEPHONE_COMPTABLE && /^[0-9+ ()./,-]*$/.test(tel);
};
