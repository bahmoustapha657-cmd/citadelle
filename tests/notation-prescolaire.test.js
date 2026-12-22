import test from "node:test";
import assert from "node:assert/strict";
import {
  NIVEAUX_ACQUISITION, bilanEleve, bilanGroupe, bilansParMatiere, lireNiveau, lireNotationPrescolaire,
  niveauAcquisition, niveauAnnuelLivret, niveauMatiere, notationParAppreciations, partsBilan,
  valeurAnnee, valeurApresChoix, valeurNiveau,
} from "../src/notation-prescolaire.js";
import { schoolInfoPourAnnee } from "../src/reglages-annee.js";
import { computeRapportAnnuel } from "../src/reports/rapport-annuel/rapport-data.js";

globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };

const ECOLE = { notationPrescolaire: "appreciations", anneeScolaire: "2026-2027" };
const ENFANT = { _id: "e1", classe: "Moyenne Section", nom: "ENFANT", prenom: "Un", statut: "Actif" };
const note = (matiere, periode, valeur, eleveId = "e1") => ({ eleveId, matiere, periode, note: valeur });
const id = (n) => n?.id ?? null;

test("le choix : en chiffres par défaut, et la maternelle seule peut passer aux appréciations", () => {
  assert.equal(lireNotationPrescolaire(), "chiffres");
  assert.equal(lireNotationPrescolaire({ notationPrescolaire: "autre" }), "chiffres");
  assert.equal(notationParAppreciations({}, "prescolaire"), false);
  assert.equal(notationParAppreciations(ECOLE, "prescolaire"), true);
  for (const section of ["primaire", "college", "lycee", "", undefined]) {
    assert.equal(notationParAppreciations(ECOLE, section), false);
  }
});

test("niveau d'une note : seuils 7 et 5 sur 10, rien sans note", () => {
  assert.deepEqual([10, 7, 6.99, 5, 4.99, 0].map((n) => id(niveauAcquisition(n))),
    ["acquis", "acquis", "enCours", "enCours", "aRenforcer", "aRenforcer"]);
  assert.deepEqual(["", null, undefined, "abc"].map((n) => niveauAcquisition(n)), [null, null, null, null]);
  assert.equal(id(niveauAcquisition(14, 20)), "acquis");
});

test("chaque niveau enregistré se relit au même niveau", () => {
  for (const n of NIVEAUX_ACQUISITION) assert.equal(id(niveauAcquisition(valeurNiveau(n.id))), n.id);
  assert.equal(valeurNiveau("inconnu"), null);
});

test("revenir au niveau déjà enregistré garde la note d'origine", () => {
  assert.equal(valeurApresChoix("acquis", "8.5"), "8.5");
  assert.equal(valeurApresChoix("enCours", "8.5"), String(valeurNiveau("enCours")));
  assert.equal(valeurApresChoix("", "8.5"), "");
});

test("import : appréciation en toutes lettres, abrégée, traduite, ou note", () => {
  assert.equal(lireNiveau("Acquis"), valeurNiveau("acquis"));
  assert.equal(lireNiveau(" en cours d’acquisition "), valeurNiveau("enCours"));
  assert.equal(lireNiveau("À RENFORCER"), valeurNiveau("aRenforcer"));
  assert.equal(lireNiveau("AR"), valeurNiveau("aRenforcer"));
  assert.equal(lireNiveau("مكتسب", 10, { acquis: ["مكتسب"] }), valeurNiveau("acquis"));
  assert.equal(lireNiveau("7,5"), 7.5);
  assert.ok(Number.isNaN(lireNiveau("peut-être")));
  assert.ok(Number.isNaN(lireNiveau("")));
});

test("l'année : les seules périodes évaluées comptent, et un progrès n'est pas effacé", () => {
  const v = valeurNiveau;
  const notes = [
    note("Langage", "T1", v("acquis")),
    note("Graphisme", "T1", v("aRenforcer")), note("Graphisme", "T2", v("enCours")),
    note("Motricité", "T1", v("enCours")), note("Motricité", "T2", v("acquis")),
    // Trois évaluations au T1, une au T2 : chaque période pèse autant.
    note("Chant", "T1", 9), note("Chant", "T1", 9), note("Chant", "T1", 9), note("Chant", "T2", 4),
  ];
  assert.equal(id(niveauMatiere(notes, ENFANT, "Langage")), "acquis");
  assert.equal(id(niveauMatiere(notes, ENFANT, "Graphisme")), "enCours");
  assert.equal(id(niveauMatiere(notes, ENFANT, "Motricité")), "acquis");
  assert.equal(id(niveauMatiere(notes, ENFANT, "Chant")), "enCours");
  assert.equal(niveauMatiere(notes, ENFANT, "Jeux"), null);
  assert.equal(id(niveauMatiere(notes, ENFANT, "Graphisme", { periode: "T1" })), "aRenforcer");
  assert.equal(niveauMatiere(notes, ENFANT, "Langage", { periode: "T2" }), null);
  assert.equal(valeurAnnee([], ENFANT, [{ nom: "Langage" }]), null);
  assert.ok(valeurAnnee(notes, ENFANT, [{ nom: "Langage" }, { nom: "Jeux" }]) >= 7);
});

test("bilans : une évaluation = un enfant dans une matière", () => {
  const matieres = [{ nom: "Langage" }, { nom: "Graphisme" }, { nom: "Jeux" }];
  const autre = { _id: "e2", classe: "Moyenne Section" };
  const notes = [note("Langage", "T1", 9), note("Graphisme", "T1", 4), note("Langage", "T1", 6, "e2")];
  assert.deepEqual(bilanEleve(notes, ENFANT, matieres, { periode: "T1" }), { acquis: 1, enCours: 0, aRenforcer: 1, evalues: 2 });
  const groupe = bilanGroupe([ENFANT, autre], notes, () => matieres, { periode: "T1" });
  assert.deepEqual(groupe, { acquis: 1, enCours: 1, aRenforcer: 1, evalues: 3 });
  assert.deepEqual(partsBilan(groupe), { acquis: 33, enCours: 33, aRenforcer: 33 });
  assert.deepEqual(partsBilan(bilanGroupe([], notes, () => matieres)), { acquis: 0, enCours: 0, aRenforcer: 0 });
  assert.deepEqual(bilansParMatiere([ENFANT, autre], notes, () => matieres, { periode: "T1" }).map((m) => m.matiere), ["Graphisme", "Langage"]);
});

test("livret : l'annuel suit les périodes notées, sinon l'annuelle enregistrée", () => {
  assert.equal(id(niveauAnnuelLivret({ T1: 9, T2: null, annuelle: 3 }, ["T1", "T2", "T3"])), "acquis");
  assert.equal(id(niveauAnnuelLivret({ annuelle: 6 }, ["T1", "T2"])), "enCours");
  assert.equal(niveauAnnuelLivret({}, ["T1"]), null);
});

test("une année passée garde sa notation en chiffres, sauf choix figé à sa clôture", () => {
  assert.equal(notationParAppreciations(schoolInfoPourAnnee(ECOLE, "2026-2027"), "prescolaire"), true);
  assert.equal(notationParAppreciations(schoolInfoPourAnnee(ECOLE, "2025-2026"), "prescolaire"), false);
});

test("rapport annuel : la maternelle affiche la part d'acquis, pas une moyenne", () => {
  const data = {
    annee: "2026-2027", eleves: [ENFANT],
    notes: [{ ...note("Langage", "T1", 9), annee: "2026-2027" }, { ...note("Chant", "T1", 4), annee: "2026-2027" }],
  };
  const [ligne] = computeRapportAnnuel({ ...data, schoolInfo: ECOLE }).lignesPedagogie;
  assert.deepEqual([ligne.moyClasse, ligne.tauxReussite, ligne.tauxAcquis, ligne.nbAvecNotes], [null, null, 50, 1]);
  const [chiffres] = computeRapportAnnuel(data).lignesPedagogie;
  assert.equal(chiffres.moyClasse, 6.5);
});
