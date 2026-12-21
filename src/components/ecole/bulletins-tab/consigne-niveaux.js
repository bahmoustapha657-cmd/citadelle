import { niveauMatiere } from "../../../notation-prescolaire";

// Consigne envoyée à l'IA pour un enfant de maternelle noté par
// appréciations : ses niveaux, jamais une note — le service rédigerait
// « moyenne de 9/20 » pour un enfant qui a tout acquis. Texte destiné au
// service, toujours en français ; chaîne vide si rien n'est évalué.
// i18n-ignore
const NIVEAUX = { acquis: "Acquis", enCours: "En cours d'acquisition", aRenforcer: "À renforcer" };

export function consigneNiveaux(notes, eleve, matieres, options) {
  const lignes = matieres.map(({ nom }) => [nom, niveauMatiere(notes, eleve, nom, options)])
    .filter(([, niveau]) => niveau).map(([nom, niveau]) => `${nom} : ${NIVEAUX[niveau.id]}`);
  if (!lignes.length) return "";
  // i18n-ignore
  return `Enfant de maternelle évalué sans note ni moyenne : n'en cite aucune, reste bienveillant et adresse-toi à ses parents. Niveaux : ${lignes.join(" ; ")}.`;
}
