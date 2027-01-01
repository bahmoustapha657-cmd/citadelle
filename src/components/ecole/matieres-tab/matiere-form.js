// Formulaire d'une matière (logique pure). Il pose des questions de tous les
// jours (« Y donne-t-on des notes ? ») ; les réponses deviennent ici la nature
// de la matière (cf. matiere-nature.js), que personne n'a besoin de connaître.
import { estEnseignee, estEvaluee, natureMatiere } from "../../../matiere-nature.js";
import { completerMatieres } from "../../../programme-primaire.js";

const simple = (v) => String(v || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

// Matière enregistrée (ou rien) → réponses affichées.
export const reponsesDe = (matiere = {}) => ({
  nom: matiere.nom || "",
  notes: estEvaluee(matiere),
  heure: estEnseignee(matiere),
  partout: !matiere.classes?.length,
  classes: [...(matiere.classes || [])],
  compte: Number(matiere.coefficient) > 0 ? Number(matiere.coefficient) : 1,
  rattachement: matiere.rattachement || "",
});

// Réponses → champs enregistrés. Sans note : enseignée seulement, à l'emploi
// du temps par définition. Notée sans heure : une épreuve (Rédaction).
export const matiereDe = (r) => ({
  nom: r.nom.replace(/\s+/g, " ").trim(),
  nature: natureMatiere({ nature: !r.notes ? "rubrique" : r.heure ? "matiere" : "epreuve" }),
  coefficient: r.compte,
  classes: r.partout ? [] : r.classes,
  rattachement: r.notes ? r.rattachement : "",
});

// Ce qui manque encore (clé matieresEcole.form.erreurs.<clé>), ou "".
export function erreurMatiere(r, matieres = [], id = null) {
  if (!simple(r.nom)) return "nom";
  if (matieres.some((m) => m._id !== id && simple(m.nom) === simple(r.nom))) return "existe";
  return !r.partout && !r.classes.length ? "classes" : "";
}

// Noms courants au secondaire : proposés, jamais créés d'office.
const SECONDAIRE = [
  "Français", "Mathématiques", "Anglais", "Histoire", "Géographie", "Éducation civique et morale", // i18n-ignore
  "Physique", "Chimie", "Biologie", "Éducation physique et sportive",
];
const LYCEE = ["Philosophie", "Économie", "Géologie"]; // i18n-ignore

// Matières à proposer d'un geste, celles que l'école a déjà mises à part.
export function suggestions({ section = "", matieres = [], classes = [], predefinies = [] } = {}) {
  if (section === "primaire") return completerMatieres(matieres, classes).ajouts;
  const noms = section === "college" ? SECONDAIRE : section === "lycee" ? [...SECONDAIRE, ...LYCEE] : [];
  const deja = new Set(matieres.map((m) => simple(m.nom)));
  return (noms.length ? noms.map((nom) => ({ nom })) : predefinies).filter((m) => !deja.has(simple(m.nom)));
}
