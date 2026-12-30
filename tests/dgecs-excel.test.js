// Fiche de notes DGECS en fichier Excel : le format proposé à la plateforme
// du ministère (une ligne par élève, matricule en tête, une colonne par
// matière, moyenne générale). Un chiffre faux y serait pire qu'une case vide.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as XLSX from "xlsx";
import { PERIODE_ANNEE, ficheNotesDgecs } from "../src/dgecs.js";
import { getGeneralAverage } from "../src/note-utils.js";
import { buildBulletinNotesAnnuelles } from "../src/reports/bulletins/annual-notes.js";
import { creerMatieresComptees } from "../src/reports/bulletins/bulletin-helpers.js";
import { buildFicheNotesDgecsExcel, exporterFicheNotesDgecs } from "../src/reports/dgecs-excel.js";

const CLASSE = "1ère Année A";
const eleve = (_id, nom, prenom, extra = {}) => ({ _id, nom, prenom, sexe: "F", classe: CLASSE, statut: "Actif", ...extra });
const note = (eleveId, matiere, periode, valeur) => ({ eleveId, matiere, periode, type: "Composition", note: valeur });
const MATIERES = [{ nom: "Dictée et Questions", coefficient: 2 }, { nom: "Géographie", coefficient: 1 }];
const PERIODES = ["T1", "T2"];
const ECOLE = { nom: "École d'essai" };
const ELEVES = [
  eleve("a", "Bah", "Aïssatou", { ien: "MA25032033" }),
  eleve("b", "Sow", "Ibrahima", { ien: "0012345678" }),
];
const NOTES = [
  note("a", "Dictée et Questions", "T1", 6), note("a", "Géographie", "T1", 8),
  note("b", "Dictée et Questions", "T1", 5), note("b", "Géographie", "T1", 7.333333),
];

const preparer = ({ eleves = ELEVES, notes = NOTES, matieres = MATIERES, periodes = PERIODES, periode = "T1" } = {}) => {
  const fiche = ficheNotesDgecs({ eleves, notes, matieres, periodes, periode, classe: CLASSE });
  return { fiche, options: { eleves, notes, matieres, periodes, schoolInfo: ECOLE, annee: "2026-2027", maxNote: 10 } };
};
const construire = (cas) => { const { fiche, options } = preparer(cas); return buildFicheNotesDgecsExcel(fiche, options); };
const feuille = (contenu, nom) => contenu.feuilles.find((f) => f.nom === nom)?.lignes;

// La moyenne de l'écran Bulletins (BulletinsTable), recalculée à part.
const moyenneBulletin = (eleveId, { eleves = ELEVES, notes = NOTES, matieres = MATIERES, periodes = PERIODES, periode = "T1" } = {}) => {
  const matieresForClasse = () => matieres;
  const source = periode === PERIODE_ANNEE ? buildBulletinNotesAnnuelles({ eleves, notes, matsFor: matieresForClasse, periodes }) : notes;
  const comptees = creerMatieresComptees({ eleves, notes: source, periode, matieresForClasse })(CLASSE);
  return Number(getGeneralAverage(source.filter((n) => n.eleveId === eleveId && n.periode === periode), comptees, CLASSE).toFixed(2));
};

test("une ligne par élève : matricule, nom, une colonne par matière, moyenne du bulletin", () => {
  const contenu = construire();
  assert.deepEqual(feuille(contenu, "Notes"), [
    ["Matricule", "Prénom et nom", "DICTÉE ET QUESTIONS", "GÉOGRAPHIE", "Moyenne"],
    ["MA25032033", "AÏSSATOU BAH", 6, 8, 6.67],
    ["0012345678", "IBRAHIMA SOW", 5, 7.33, 5.78],
  ]);
  assert.equal(moyenneBulletin("a"), 6.67);
  assert.equal(moyenneBulletin("b"), 5.78);
  assert.equal(contenu.nomFichier, "Notes_DGECS_1ere_Annee_A_T1_2026-2027.xlsx");
  assert.equal(contenu.vide, false);
  // Rien à corriger : pas de feuille « À vérifier ».
  assert.equal(contenu.aVerifier, 0);
  assert.deepEqual(contenu.feuilles.map((f) => f.nom), ["Notes", "Informations"]);
});

test("le fichier dit l'école, l'année, la classe, la période, le barème et les coefficients", () => {
  const infos = feuille(construire(), "Informations");
  const valeur = (libelle) => infos.find((l) => l[0] === libelle)?.[1];
  assert.equal(valeur("École"), "École d'essai");
  assert.equal(valeur("Année scolaire"), "2026-2027");
  assert.equal(valeur("Classe"), CLASSE);
  assert.equal(valeur("Période"), "T1");
  assert.equal(valeur("Notes sur"), 10);
  assert.equal(valeur("Élèves"), 2);
  assert.equal(valeur("DICTÉE ET QUESTIONS"), 2);
  assert.equal(valeur("GÉOGRAPHIE"), 1);
});

test("note manquante : case vide, jamais 0, sans moyenne, et signalée ; un vrai 0 reste 0", () => {
  const notes = [note("a", "Dictée et Questions", "T1", 0), note("a", "Géographie", "T1", 9), note("b", "Géographie", "T1", 4)];
  const contenu = construire({ notes, eleves: [ELEVES[0], { ...ELEVES[1], ien: "" }] });
  assert.deepEqual(feuille(contenu, "Notes").slice(1), [
    ["MA25032033", "AÏSSATOU BAH", 0, 9, 3],
    ["", "IBRAHIMA SOW", "", 4, ""],
  ]);
  assert.deepEqual(feuille(contenu, "À vérifier").slice(1), [
    ["", "IBRAHIMA SOW", "", "Matricule manquant"],
    ["", "IBRAHIMA SOW", "DICTÉE ET QUESTIONS", "Note manquante"],
  ]);
  assert.equal(contenu.aVerifier, 2);
});

test("matière que personne n'a notée : hors moyenne comme au bulletin, dite une seule fois", () => {
  const cas = { matieres: [...MATIERES, { nom: "Chant", coefficient: 1 }] };
  const contenu = construire(cas);
  assert.deepEqual(feuille(contenu, "Notes")[1], ["MA25032033", "AÏSSATOU BAH", 6, 8, "", 6.67]);
  assert.equal(moyenneBulletin("a", cas), 6.67);
  assert.deepEqual(feuille(contenu, "À vérifier").slice(1), [["", "Toute la classe", "CHANT", "Aucune note dans la classe"]]);
});

test("matricule en double : les deux élèves sont signalés", () => {
  const contenu = construire({ eleves: ELEVES.map((e) => ({ ...e, ien: "MA25032033" })) });
  assert.deepEqual(feuille(contenu, "À vérifier").slice(1).map((l) => [l[1], l[3]]), [
    ["AÏSSATOU BAH", "Matricule en double"], ["IBRAHIMA SOW", "Matricule en double"],
  ]);
});

test("année entière : moyenne annuelle ; période manquante chez un élève = case vide signalée", () => {
  const notes = [...NOTES,
    note("a", "Dictée et Questions", "T2", 7), note("a", "Géographie", "T2", 9),
    note("b", "Dictée et Questions", "T2", 6), // Ibrahima : pas de Géographie au T2.
  ];
  const cas = { notes, periode: PERIODE_ANNEE };
  const contenu = construire(cas);
  assert.deepEqual(feuille(contenu, "Notes").slice(1), [
    ["MA25032033", "AÏSSATOU BAH", 6.5, 8.5, 7.17],
    ["0012345678", "IBRAHIMA SOW", 5.5, "", ""],
  ]);
  assert.equal(moyenneBulletin("a", cas), 7.17);
  assert.equal(feuille(contenu, "Informations").find((l) => l[0] === "Période")[1], "Année entière");
  assert.deepEqual(feuille(contenu, "À vérifier").slice(1), [
    ["0012345678", "IBRAHIMA SOW", "GÉOGRAPHIE", "Moyenne annuelle incomplète : il manque une période"],
  ]);
  assert.equal(contenu.nomFichier, "Notes_DGECS_1ere_Annee_A_Annee_entiere_2026-2027.xlsx");
});

test("année pas terminée ou période sans note : rien à exporter", () => {
  // T2 pas encore noté : chaque moyenne annuelle compterait le T2 pour 0.
  assert.equal(construire({ periode: PERIODE_ANNEE }).vide, true);
  assert.equal(construire({ periode: "T2" }).vide, true);
});

test("élève parti : absent du fichier, comme de la fiche", () => {
  const contenu = construire({ eleves: [ELEVES[0], { ...ELEVES[1], statut: "Transféré" }] });
  assert.deepEqual(feuille(contenu, "Notes").slice(1).map((l) => l[1]), ["AÏSSATOU BAH"]);
});

test("le vrai fichier .xlsx se relit : matricule en texte, notes en nombres, case manquante vide", async () => {
  const { fiche, options } = preparer({ notes: NOTES.filter((n) => !(n.eleveId === "b" && n.matiere === "Géographie")) });
  let blob = null;
  const lien = { click() { this.clique = true; } };
  const avant = { document: globalThis.document, creer: URL.createObjectURL, liberer: URL.revokeObjectURL, setTimeout: globalThis.setTimeout };
  globalThis.document = { createElement: () => lien, body: { appendChild() {}, removeChild() {} } };
  URL.createObjectURL = (b) => { blob = b; return "blob:essai"; };
  URL.revokeObjectURL = () => {};
  globalThis.setTimeout = (f) => { f(); return 0; };
  try {
    await exporterFicheNotesDgecs(fiche, options);
  } finally {
    globalThis.document = avant.document;
    URL.createObjectURL = avant.creer;
    URL.revokeObjectURL = avant.liberer;
    globalThis.setTimeout = avant.setTimeout;
  }
  assert.equal(lien.clique, true);
  assert.equal(lien.download, "Notes_DGECS_1ere_Annee_A_T1_2026-2027.xlsx");
  const classeur = XLSX.read(new Uint8Array(await blob.arrayBuffer()), { type: "array" });
  assert.deepEqual(classeur.SheetNames, ["Notes", "Informations", "À vérifier"]);
  const notes = classeur.Sheets.Notes;
  // Les zéros de tête du matricule survivent : cellule texte.
  assert.deepEqual([notes.A3.t, notes.A3.v], ["s", "0012345678"]);
  assert.deepEqual([notes.C2.t, notes.C2.v], ["n", 6]);
  assert.deepEqual([notes.E2.t, notes.E2.v], ["n", 6.67]);
  // Note manquante, et moyenne sans elle : aucune cellule, surtout pas 0.
  assert.equal(notes.D3, undefined);
  assert.equal(notes.E3, undefined);
});

test("les textes du bouton existent dans les trois langues", () => {
  for (const langue of ["fr", "en", "ar"]) {
    const textes = JSON.parse(readFileSync(new URL(`../src/i18n/locales/${langue}.json`, import.meta.url), "utf8")).dgecs.notes;
    for (const cle of ["excel", "excelHint", "excelDone", "excelToCheck", "excelEmpty"]) assert.ok(textes[cle], `${langue} ${cle}`);
    assert.ok(textes.excelToCheck.includes("{{count}}"), langue);
    // Le nom de la feuille reste en français dans le fichier.
    assert.ok(textes.excelToCheck.includes("À vérifier"), langue);
  }
});
