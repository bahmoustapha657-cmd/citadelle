// Notes d'une classe telles que la direction et les chefs de section les
// consultent : les élèves de la classe, et pour chacun ses notes matière par
// matière. Logique pure ; l'écran est dans NotesParClasse.jsx.
//
// Les moyennes sont celles du bulletin (mêmes fonctions, mêmes matières
// comptées) : deux chiffres différents pour un même élève ne s'expliquent pas.
import { elevesPourPeriode } from "../../../depart-utils.js";
import { estSorti } from "../../../constants.js";
import { getEvaluationLabel } from "../../../evaluation-forms.js";
import { indexerNotesParEleve, notesDeLEleve } from "../../../note-index.js";
import { getGeneralAverage, getNoteTypeRole, getSubjectAverage, matieresNotees, moisDeNote, noteAvecMois } from "../../../note-utils.js";
import { trierElevesAlpha } from "../../../ordre-eleves.js";

// Période ouverte d'office à la consultation : celle du jour, ou la dernière
// avant elle qui porte des notes. Début janvier, T2 est encore vide : on vient
// lire T1. Sans aucune note, celle du jour.
export function periodeAConsulter({ periodes = [], notes = [], periodeSaisie = "" }) {
  const notees = new Set(notes.map((n) => n.periode));
  for (let i = periodes.indexOf(periodeSaisie); i >= 0; i--) {
    if (notees.has(periodes[i])) return periodes[i];
  }
  return periodeSaisie || periodes[0] || "";
}

// Ordre des évaluations : mois par mois (l'oral puis l'écrit), et enfin celles
// qui n'ont pas de mois — composition, puis moyenne saisie directement.
const RANG_FORME = { oral: 0, ecrit: 1, rubrique: 2, composition: 3, moyenne: 4 };

function evaluationDe(note, { schoolInfo, section, moisAnnee }) {
  const avecMois = noteAvecMois(note.type, section);
  const mois = avecMois ? moisDeNote(note, moisAnnee) || "" : "";
  const libelle = getEvaluationLabel(note.type, schoolInfo, { section });
  const rangMois = moisAnnee.indexOf(mois);
  return {
    cle: `${mois}|${libelle}`,
    libelle,
    // En périodicité mensuelle, la période est déjà le mois : inutile de le redire.
    mois: mois === note.periode ? "" : mois,
    sansMois: avecMois && !mois,
    rang: [avecMois ? 0 : 1, rangMois === -1 ? moisAnnee.length : rangMois, RANG_FORME[getNoteTypeRole(note.type)]],
  };
}
const comparerEvaluations = (a, b) => a.rang[0] - b.rang[0] || a.rang[1] - b.rang[1] || a.rang[2] - b.rang[2]
  || a.libelle.localeCompare(b.libelle, "fr");

// Renvoie :
//   lignes   → un élève par ligne : { eleve, parti, nb, moyenne,
//              matieres: { Maths: { moyenne, notes: [{ note, evaluation }] } } }
//   matieres → celles qui ont au moins une note, dans l'ordre de la classe :
//              { nom, horsClasse, enseignants, evaluations }
//   sansNote → noms des matières de la classe où personne n'est encore noté
//   nbNotes, nbElevesSansNote
// `eleves` : tous ceux de la section, partis compris (elevesPourPeriode).
export function preparerNotesClasse({
  eleves = [], notes = [], matieresForClasse, classe, periode, section = "", schoolInfo = {}, moisAnnee = [],
}) {
  // Les notes de la section se comptent par milliers : on ne garde d'abord que
  // celles de la classe sur la période, en un seul passage.
  const inscrits = eleves.filter((e) => e.classe === classe);
  const ids = new Set(inscrits.map((e) => e._id));
  const notesClasse = notes.filter((n) => n.periode === periode && ids.has(n.eleveId));
  const elevesClasse = trierElevesAlpha(elevesPourPeriode(inscrits, notesClasse, periode), schoolInfo?.triEleves);
  const index = indexerNotesParEleve(notesClasse);
  const comptees = matieresNotees(matieresForClasse(classe), notesClasse);

  const vues = new Map(); // matière → { evaluations, enseignants }
  let nbNotes = 0;
  const lignes = elevesClasse.map((eleve) => {
    const notesEleve = notesDeLEleve(index, eleve._id);
    const matieres = {};
    for (const note of notesEleve) {
      const evaluation = evaluationDe(note, { schoolInfo, section, moisAnnee });
      if (!vues.has(note.matiere)) vues.set(note.matiere, { evaluations: new Map(), enseignants: new Set() });
      const vue = vues.get(note.matiere);
      vue.evaluations.set(evaluation.cle, evaluation);
      if (note.enseignantNom) vue.enseignants.add(note.enseignantNom);
      (matieres[note.matiere] ||= { notes: [] }).notes.push({ note, evaluation });
    }
    for (const m of Object.values(matieres)) {
      m.notes.sort((a, b) => comparerEvaluations(a.evaluation, b.evaluation) || (a.note.createdAt || 0) - (b.note.createdAt || 0));
      m.moyenne = getSubjectAverage(m.notes.map((n) => n.note), classe);
    }
    nbNotes += notesEleve.length;
    return {
      eleve, parti: estSorti(eleve), nb: notesEleve.length, matieres,
      moyenne: notesEleve.length ? getGeneralAverage(notesEleve, comptees, classe) : null,
    };
  });

  const deLaClasse = matieresForClasse(classe).map((m) => m.nom);
  // Une matière renommée, retirée de la classe ou non évaluée garde ses notes :
  // on les montre, en disant qu'elles ne comptent pas.
  const horsClasse = [...vues.keys()].filter((nom) => !deLaClasse.includes(nom)).sort((a, b) => a.localeCompare(b, "fr"));
  const matieres = [...deLaClasse.filter((nom) => vues.has(nom)), ...horsClasse].map((nom) => ({
    nom,
    horsClasse: horsClasse.includes(nom),
    enseignants: [...vues.get(nom).enseignants].sort((a, b) => a.localeCompare(b, "fr")),
    evaluations: [...vues.get(nom).evaluations.values()].sort(comparerEvaluations),
  }));

  return {
    lignes, matieres, nbNotes,
    sansNote: deLaClasse.filter((nom) => !vues.has(nom)),
    nbElevesSansNote: lignes.filter((l) => !l.nb).length,
  };
}
