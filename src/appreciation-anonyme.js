// ── Appréciations IA : le nom de l'élève ne sort pas d'EduGest ──────────────
// La rédaction automatique est confiée à un prestataire extérieur, hors de
// Guinée. Elle n'a besoin que des résultats : ni le nom ni le prénom ne
// partent, même quand l'enseignant les a écrits dans sa consigne.
const normaliser = (mot) => mot.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const mots = (texte) => String(texte || "").match(/\p{L}+/gu) || [];

// À garder APRÈS les deux fonctions : Rolldown plante au build (« not a char
// boundary ») si un texte accentué suit de trop près un import entre fichiers.
const ELEVE = "l'élève"; // i18n-ignore : consigne toujours rédigée en français

// Remplace chaque mot du nom complet par « l'élève » (accents et majuscules
// ignorés, mots entiers seulement : « Bah » ne touche pas « Bahut »).
export function sansNom(texte, nomComplet) {
  const noms = new Set(mots(nomComplet).filter((m) => m.length > 1).map(normaliser));
  if (!noms.size) return String(texte || "");
  return String(texte || "")
    .replace(/\p{L}+/gu, (mot) => (noms.has(normaliser(mot)) ? ELEVE : mot))
    .replace(/l'élève(?:[\s-]+l'élève)+/g, ELEVE);
}

// Ce qui part vers le prestataire : résultats, classe, période et consigne.
export function demandeSansNom({ nom, consigne, ...resultats } = {}) {
  return { ...resultats, consigne: sansNom(consigne, nom) };
}
