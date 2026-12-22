// GÉNÉRÉ par scripts/partager-edge.mjs depuis src/notation-prescolaire.js — ne pas modifier ici.
// Notation de la maternelle : en chiffres (sur 10) ou par appréciations —
// logique pure, sans réseau ni React.
//
// Chaque école choisit (Paramètres → Évaluations, ecoles.extra.
// notationPrescolaire). Par défaut : en chiffres, comme avant.
//
// Une appréciation reste rangée dans la colonne `note`, sous la forme d'une
// valeur du barème (Acquis = 9/10…). Rien à migrer, donc : une école change
// d'avis sans perdre une saisie, et ce qui compte des notes (taux de saisie,
// rapport annuel, passage de classe) continue de fonctionner. Seuls changent
// la saisie, l'affichage et les documents, où le chiffre ne paraît jamais.
import { getDirectSubjectAverage, getSubjectAverage } from "./note-utils.ts";
import { notesDeLEleve } from "./note-index.js";

export const NOTATION_CHIFFRES = "chiffres";
export const NOTATION_APPRECIATIONS = "appreciations";

// Du meilleur au plus faible. `part` : valeur enregistrée, en part du barème ;
// `seuil` : à partir de quelle part une note existante se lit à ce niveau —
// les seuils de couleurNote, une note verte à l'écran devient « Acquis ».
// Les parts sont choisies pour qu'une moyenne se lise comme on l'attend : à
// mi-chemin de deux niveaux voisins, l'enfant est au meilleur des deux (À
// renforcer puis En cours = En cours : un progrès n'est jamais effacé).
export const NIVEAUX_ACQUISITION = [
  { id: "acquis", part: 0.9, seuil: 0.7, fond: "#dcfce7", couleur: "#166534", bordure: "#86efac" },
  { id: "enCours", part: 0.6, seuil: 0.5, fond: "#fef3c7", couleur: "#92400e", bordure: "#fcd34d" },
  { id: "aRenforcer", part: 0.4, seuil: 0, fond: "#fee2e2", couleur: "#991b1b", bordure: "#fca5a5" },
];

const arrondi = (v) => Math.round(v * 100) / 100;
const estVide = (v) => v === "" || v === null || v === undefined;

export const lireNotationPrescolaire = (schoolInfo = {}) =>
  (schoolInfo?.notationPrescolaire === NOTATION_APPRECIATIONS ? NOTATION_APPRECIATIONS : NOTATION_CHIFFRES);

// Vrai quand cette section se note par appréciations. Seule la maternelle le
// peut : le primaire et le secondaire gardent leurs notes chiffrées.
export const notationParAppreciations = (schoolInfo = {}, section = "") =>
  section === "prescolaire" && lireNotationPrescolaire(schoolInfo) === NOTATION_APPRECIATIONS;

// Niveau d'une note (ou d'une moyenne) ; null sans note.
export function niveauAcquisition(valeur, maxNote = 10) {
  if (estVide(valeur)) return null;
  const n = Number(valeur);
  if (!Number.isFinite(n)) return null;
  return NIVEAUX_ACQUISITION.find((niveau) => n >= niveau.seuil * maxNote) || NIVEAUX_ACQUISITION.at(-1);
}

// Valeur enregistrée quand on choisit ce niveau ; null pour un id inconnu.
export function valeurNiveau(id, maxNote = 10) {
  const niveau = NIVEAUX_ACQUISITION.find((n) => n.id === id);
  return niveau ? arrondi(niveau.part * maxNote) : null;
}

// Valeur d'une cellule après un choix dans la liste. Revenir au niveau déjà
// enregistré rend la note d'origine : un 8,5 saisi en chiffres ne devient pas
// 9 parce qu'on a ouvert la liste et remis « Acquis ».
export function valeurApresChoix(id, enregistree = "", maxNote = 10) {
  if (!id) return "";
  if (niveauAcquisition(enregistree, maxNote)?.id === id) return String(enregistree);
  const valeur = valeurNiveau(id, maxNote);
  return valeur === null ? "" : String(valeur);
}

// ── Import Excel ────────────────────────────────────────────────
const sansAccents = (texte) => String(texte ?? "").toLowerCase().normalize("NFD")
  .replace(/[\u0300-\u036f]/g, "").replace(/[’']/g, " ").replace(/[^\p{L}\p{N}]+/gu, " ").trim();

const SYNONYMES = {
  acquis: ["acquis", "acquise", "a", "acquired"],
  enCours: ["en cours d acquisition", "en cours", "en voie d acquisition", "ec", "eca", "in progress"],
  aRenforcer: ["a renforcer", "non acquis", "non acquise", "na", "ar", "needs support"],
};

// Lit la case d'un fichier : une appréciation (en toutes lettres ou abrégée,
// dans la langue de l'écran grâce à `libelles` : { acquis: ["…"] }) ou une
// note chiffrée. NaN si la case ne dit ni l'un ni l'autre.
export function lireNiveau(texte, maxNote = 10, libelles = {}) {
  const mot = sansAccents(texte);
  if (!mot) return NaN;
  for (const { id } of NIVEAUX_ACQUISITION) {
    const mots = [...SYNONYMES[id], ...(libelles[id] || []).map(sansAccents)];
    if (mots.includes(mot)) return valeurNiveau(id, maxNote);
  }
  return Number(String(texte).replace(",", "."));
}

// ── Bilans ──────────────────────────────────────────────────────
// Valeur d'un élève dans une matière, null sans évaluation. `periode` null =
// toute l'année : moyenne des SEULES périodes notées. Une période sans
// évaluation n'abaisse pas le niveau (la moyenne annuelle chiffrée, elle, la
// compte zéro — ce serait dire « à renforcer » d'un enfant non évalué).
export function valeurMatiere(notes, eleve, matiere, { periode = null, section = "prescolaire" } = {}) {
  const siennes = notesDeLEleve(notes, eleve._id, periode).filter((n) => n.matiere === matiere && !estVide(n.note));
  if (periode != null) return getSubjectAverage(siennes, eleve.classe, section);
  const directe = getDirectSubjectAverage(siennes);
  if (directe != null) return directe;
  const valeurs = [...new Set(siennes.map((n) => n.periode))]
    .map((p) => getSubjectAverage(siennes.filter((n) => n.periode === p), eleve.classe, section))
    .filter((v) => v != null);
  return valeurs.length ? valeurs.reduce((s, v) => s + v, 0) / valeurs.length : null;
}

// Valeur d'ensemble de l'année (passage de classe) : moyenne des matières
// évaluées, null si aucune ne l'est.
export function valeurAnnee(notes, eleve, matieres = [], options = {}) {
  const valeurs = matieres.map(({ nom }) => valeurMatiere(notes, eleve, nom, options)).filter((v) => v != null);
  return valeurs.length ? valeurs.reduce((s, v) => s + v, 0) / valeurs.length : null;
}

export const niveauMatiere = (notes, eleve, matiere, options = {}) =>
  niveauAcquisition(valeurMatiere(notes, eleve, matiere, options), options.maxNote || 10);

const BILAN_VIDE = { acquis: 0, enCours: 0, aRenforcer: 0, evalues: 0 };

// Nombre de matières à chaque niveau : { acquis, enCours, aRenforcer, evalues }.
export function bilanEleve(notes, eleve, matieres = [], options = {}) {
  const bilan = { ...BILAN_VIDE };
  for (const { nom } of matieres) {
    const niveau = niveauMatiere(notes, eleve, nom, options);
    if (!niveau) continue;
    bilan[niveau.id] += 1;
    bilan.evalues += 1;
  }
  return bilan;
}

// Bilan d'un groupe d'enfants : une évaluation = un enfant dans une matière.
export const bilanGroupe = (eleves, notes, matieresForClasse, options = {}) =>
  additionnerBilans(eleves.map((e) => bilanEleve(notes, e, matieresForClasse(e.classe) || [], options)));

// Bilan de chaque matière évaluée, les plus fragiles d'abord.
export function bilansParMatiere(eleves, notes, matieresForClasse, options = {}) {
  const parMatiere = new Map();
  for (const eleve of eleves) {
    for (const matiere of matieresForClasse(eleve.classe) || []) {
      const b = bilanEleve(notes, eleve, [matiere], options);
      if (!b.evalues) continue;
      parMatiere.set(matiere.nom, additionnerBilans([parMatiere.get(matiere.nom) || BILAN_VIDE, b]));
    }
  }
  return [...parMatiere].map(([matiere, bilan]) => ({ matiere, bilan }))
    .sort((a, b) => a.bilan.acquis / a.bilan.evalues - b.bilan.acquis / b.bilan.evalues);
}

export const additionnerBilans = (bilans = []) => bilans.reduce((total, b) => ({
  acquis: total.acquis + b.acquis,
  enCours: total.enCours + b.enCours,
  aRenforcer: total.aRenforcer + b.aRenforcer,
  evalues: total.evalues + b.evalues,
}), BILAN_VIDE);

// Part (%) de chaque niveau dans un bilan ; 0 partout si rien n'est évalué.
export const partsBilan = (bilan) => Object.fromEntries(NIVEAUX_ACQUISITION.map(({ id }) => [
  id, bilan?.evalues ? Math.round((bilan[id] / bilan.evalues) * 100) : 0,
]));

// Niveau d'ensemble de l'année d'une ligne du livret : ses périodes notées.
export function niveauAnnuelLivret(ligne = {}, periodes = [], maxNote = 10) {
  const valeurs = periodes.map((p) => ligne[p]).filter((v) => !estVide(v) && Number.isFinite(Number(v))).map(Number);
  if (!valeurs.length) return niveauAcquisition(ligne.annuelle, maxNote);
  return niveauAcquisition(valeurs.reduce((s, v) => s + v, 0) / valeurs.length, maxNote);
}
