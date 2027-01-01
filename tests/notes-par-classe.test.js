// Vue « Par classe » de l'onglet Notes : la direction et les chefs de section
// ne voyaient qu'une liste à plat de toute la section, sans la classe.
import test from "node:test";
import assert from "node:assert/strict";

import { calcMoisAnnee } from "../src/constants.js";
import { getGeneralAverage, getSubjectAverage } from "../src/note-utils.js";
import { creerMatieresComptees } from "../src/reports/bulletins/bulletin-helpers.js";
import { periodeAConsulter, preparerNotesClasse } from "../src/components/ecole/notes-tab/notes-par-classe.js";

const MOIS = calcMoisAnnee("Octobre");
const CLASSE = "7ème A";
const MATIERES = [
  { nom: "Français", coefficient: 3 }, { nom: "Maths", coefficient: 4 },
  { nom: "Histoire", coefficient: 2 }, { nom: "Dessin", coefficient: 1, classes: ["8ème A"] },
];
const matieresForClasse = (classe) => MATIERES.filter((m) => !m.classes || m.classes.includes(classe));
const eleve = (id, nom, extra = {}) => ({ _id: id, nom, prenom: "Essai", classe: CLASSE, statut: "Actif", ...extra });
const ELEVES = [
  eleve("e2", "BETA"), eleve("e1", "ALPHA"), eleve("e3", "GAMMA"),
  eleve("e4", "DELTA", { statut: "Transféré" }), eleve("e5", "OMEGA", { statut: "Transféré" }),
  eleve("x1", "AILLEURS", { classe: "8ème A" }),
];
let seq = 0;
const note = (eleveId, matiere, type, valeur, extra = {}) => ({
  _id: `n${++seq}`, eleveId, matiere, type, note: valeur, periode: "T1", section: "college", enseignantNom: "", ...extra,
});
const NOTES = [
  note("e1", "Maths", "Composition", 15, { enseignantNom: "Prof Maths" }),
  note("e1", "Maths", "Devoir", 12, { mois: "Nov", enseignantNom: "Prof Maths" }),
  note("e1", "Maths", "Interrogation", 10, { mois: "Nov" }),
  note("e1", "Maths", "Devoir", 14, { mois: "Oct" }),
  note("e1", "Français", "Devoir", 9, { mois: "Oct", enseignantNom: "Prof Lettres" }),
  note("e2", "Maths", "Composition", 8),
  note("e4", "Maths", "Composition", 11), // parti depuis, noté au T1
  note("e1", "Maths", "Composition", 20, { periode: "T2" }),
  note("x1", "Maths", "Composition", 18),
];
const preparer = (options = {}) => preparerNotesClasse({
  eleves: ELEVES, notes: NOTES, matieresForClasse, classe: CLASSE, periode: "T1", section: "college", moisAnnee: MOIS, ...options,
});
const noms = (vue) => vue.lignes.map((l) => l.eleve.nom);

test("les élèves de la classe seulement, par ordre alphabétique, partis notés compris", () => {
  const vue = preparer();
  // OMEGA est parti sans note sur la période : il n'a rien à montrer.
  assert.deepEqual(noms(vue), ["ALPHA", "BETA", "DELTA", "GAMMA"]);
  assert.deepEqual(vue.lignes.map((l) => l.parti), [false, false, true, false]);
  assert.equal(vue.nbNotes, 7);
  assert.equal(vue.nbElevesSansNote, 1); // GAMMA
  assert.deepEqual(noms(preparer({ classe: "8ème A" })), ["AILLEURS"]);
  assert.deepEqual(noms(preparer({ periode: "T2" })), ["ALPHA", "BETA", "GAMMA"]);
});

test("colonnes : les matières notées, dans l'ordre de la classe, et celles qui ne le sont pas encore", () => {
  const vue = preparer();
  assert.deepEqual(vue.matieres.map((m) => m.nom), ["Français", "Maths"]);
  assert.deepEqual(vue.sansNote, ["Histoire"]); // Dessin n'est pas dans cette classe
  assert.deepEqual(vue.matieres[1].enseignants, ["Prof Maths"]);
});

test("détail d'une matière : mois par mois, l'oral avant l'écrit, la composition à la fin", () => {
  const vue = preparer();
  const maths = vue.matieres.find((m) => m.nom === "Maths");
  assert.deepEqual(maths.evaluations.map((e) => [e.mois, e.libelle]), [
    ["Oct", "Devoir"], ["Nov", "Interrogation"], ["Nov", "Devoir"], ["", "Composition"],
  ]);
  assert.deepEqual(vue.lignes[0].matieres.Maths.notes.map((n) => n.note.note), [14, 10, 12, 15]);
  // Chaque note retrouve sa colonne.
  const cles = maths.evaluations.map((e) => e.cle);
  assert.ok(vue.lignes.every((l) => (l.matieres.Maths?.notes || []).every((n) => cles.includes(n.evaluation.cle))));
});

test("moyennes : exactement celles du bulletin", () => {
  const vue = preparer();
  const comptees = creerMatieresComptees({ eleves: ELEVES, notes: NOTES, periode: "T1", matieresForClasse })(CLASSE);
  for (const ligne of vue.lignes.filter((l) => l.nb)) {
    const siennes = NOTES.filter((n) => n.eleveId === ligne.eleve._id && n.periode === "T1");
    assert.equal(ligne.moyenne, getGeneralAverage(siennes, comptees, CLASSE), ligne.eleve.nom);
    for (const [matiere, m] of Object.entries(ligne.matieres)) {
      assert.equal(m.moyenne, getSubjectAverage(siennes.filter((n) => n.matiere === matiere), CLASSE));
    }
  }
  // BETA : 8 en maths (coef. 4), rien en français que d'autres ont (coef. 3).
  assert.equal(Math.round(vue.lignes[1].moyenne * 100) / 100, 4.57);
  // Aucune note : pas de moyenne, plutôt qu'un 0 que personne n'a mis.
  assert.equal(vue.lignes[3].moyenne, null);
});

test("matière retirée de la classe : ses notes restent visibles, à part", () => {
  const vue = preparer({ notes: [...NOTES, note("e2", "Dessin", "Composition", 16)] });
  assert.deepEqual(vue.matieres.map((m) => [m.nom, m.horsClasse]), [["Français", false], ["Maths", false], ["Dessin", true]]);
  assert.equal(vue.lignes[1].moyenne, preparer().lignes[1].moyenne, "elle ne compte pas dans la moyenne");
});

test("deux notes de la même évaluation : les deux s'affichent, dans l'ordre de saisie", () => {
  const vue = preparer({ notes: [
    note("e1", "Maths", "Devoir", 13, { mois: "Oct", createdAt: 200 }), note("e1", "Maths", "Devoir", 7, { mois: "Oct", createdAt: 100 }),
  ] });
  assert.equal(vue.matieres[0].evaluations.length, 1);
  assert.deepEqual(vue.lignes[0].matieres.Maths.notes.map((n) => n.note.note), [7, 13]);
});

test("mois : jamais au primaire, signalé quand il manque au secondaire, tu en périodicité mensuelle", () => {
  const seule = (n, options = {}) => preparer({ notes: [n], periode: n.periode, ...options }).matieres[0].evaluations[0];
  const primaire = seule(note("e1", "Maths", "Devoir", 7), { section: "primaire" });
  assert.deepEqual([primaire.mois, primaire.sansMois], ["", false]);
  const ancienne = seule(note("e1", "Maths", "Devoir", 7));
  assert.deepEqual([ancienne.mois, ancienne.sansMois], ["", true]);
  const mensuelle = seule(note("e1", "Maths", "Devoir", 7, { periode: "Nov" }));
  assert.deepEqual([mensuelle.mois, mensuelle.sansMois], ["", false]);
});

test("formes renommées par l'école : son libellé, pas la valeur interne", () => {
  const schoolInfo = { evaluationForms: { secondaire: [{ id: "devoir", label: "Contrôle écrit" }] } };
  const vue = preparer({ schoolInfo });
  assert.equal(vue.matieres.find((m) => m.nom === "Français").evaluations[0].libelle, "Contrôle écrit");
});

test("période ouverte d'office : la dernière qui a des notes, jamais après celle du jour", () => {
  const periodes = ["T1", "T2", "T3"];
  const avec = (...p) => p.map((periode) => ({ periode }));
  assert.equal(periodeAConsulter({ periodes, notes: avec("T1"), periodeSaisie: "T2" }), "T1"); // début janvier
  assert.equal(periodeAConsulter({ periodes, notes: avec("T1", "T2"), periodeSaisie: "T2" }), "T2");
  assert.equal(periodeAConsulter({ periodes, notes: avec("T1", "T3"), periodeSaisie: "T2" }), "T1");
  assert.equal(periodeAConsulter({ periodes, notes: [], periodeSaisie: "T2" }), "T2");
  assert.equal(periodeAConsulter({ periodes, notes: avec("T1"), periodeSaisie: "" }), "T1");
});
