// Écran « Par classe » de l'onglet Notes, rendu pour de vrai : ce que la
// direction et les chefs de section lisent en l'ouvrant. Le calcul lui-même
// est testé dans notes-par-classe.test.js.
import test, { mock } from "node:test";
import assert from "node:assert/strict";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { calcMoisAnnee } from "../src/constants.js";

// Il faut les mocks de modules du test runner (`npm test` passe le drapeau).
const ignore = typeof mock.module !== "function" && "mocks de modules absents : lancer avec --experimental-test-module-mocks";

globalThis.localStorage ||= { getItem: () => null, setItem: () => {}, removeItem: () => {} };
// Hors de Vite, tsx traduit le JSX en React.createElement.
globalThis.React = React;

async function charger() {
  mock.module(new URL("../src/supabaseClient.js", import.meta.url).href, {
    namedExports: { getSupabase: () => ({}), supabaseConfigured: false, uidSessionEnregistree: () => "", creerClientEphemere: () => ({}), CLE_SESSION: "" },
  });
  const { NotesParClasse } = await import("../src/components/ecole/notes-tab/NotesParClasse.jsx");
  return NotesParClasse;
}
const NotesParClasse = ignore ? null : await charger();

const MATIERES = [{ nom: "Maths", coefficient: 1 }, { nom: "Histoire", coefficient: 1 }];
const ELEVES = [
  { _id: "e1", nom: "ALPHA", prenom: "Essai", classe: "7ème A", statut: "Actif" },
  { _id: "e2", nom: "BETA", prenom: "Essai", classe: "7ème A", statut: "Actif" },
  { _id: "x1", nom: "AILLEURS", prenom: "Essai", classe: "8ème A", statut: "Actif" },
];
const note = (_id, eleveId, type, valeur, extra = {}) => ({
  _id, eleveId, matiere: "Maths", type, note: valeur, periode: "T1", enseignantNom: "Prof Maths", ...extra,
});
const NOTES = [
  note("n1", "e1", "Devoir", 12, { mois: "Oct" }), note("n2", "e1", "Composition", 15),
  note("n3", "x1", "Composition", 3),
];
const rendre = (props = {}) => renderToStaticMarkup(createElement(NotesParClasse, {
  cN: false, eleves: ELEVES, notes: NOTES, matieresForClasse: () => MATIERES, periodes: ["T1", "T2", "T3"], periodeSaisie: "T2",
  moisAnnee: calcMoisAnnee("Octobre"), section: "college", schoolInfo: {}, maxNote: 20,
  grilleClasse: "all", setGrilleClasse: () => {}, consultation: { periode: "", matiere: "" }, setConsultation: () => {}, ...props,
})).replace(/<[^>]+>/g, "|").replace(/\|+/g, "|");

test("à l'ouverture : la première classe, ses seuls élèves, sur la période qui a des notes", { skip: ignore }, () => {
  const texte = rendre();
  for (const attendu of ["|ALPHA Essai|", "|BETA Essai|", "|Maths|", "|Prof Maths|", "|12 · 15|", "|14|", "Pas encore de note en T1", "1 élève(s) sans note"]) {
    assert.ok(texte.includes(attendu), `« ${attendu} » absent de : ${texte}`);
  }
  assert.ok(!texte.includes("AILLEURS"), "élève d'une autre classe affiché");
  assert.ok(!/classGrades\./.test(texte), "texte non traduit");
});

test("une matière : chaque évaluation dans sa colonne, avec son mois", { skip: ignore }, () => {
  const texte = rendre({ consultation: { periode: "T1", matiere: "Maths" } });
  for (const attendu of ["|Devoir|Octobre|", "|Composition|", "saisie par Prof Maths", "|ALPHA Essai|14|12|15|", "|BETA Essai|—|—|—|"]) {
    assert.ok(texte.includes(attendu), `« ${attendu} » absent de : ${texte}`);
  }
});

test("la classe choisie dans la grille est gardée ; sans note, l'écran le dit", { skip: ignore }, () => {
  assert.ok(rendre({ grilleClasse: "8ème A" }).includes("|AILLEURS Essai|"));
  assert.ok(rendre({ consultation: { periode: "T2", matiere: "" } }).includes("Aucune note en T2 pour 7ème A"));
  assert.ok(rendre({ eleves: [] }).includes("Aucun élève inscrit dans cette section"));
});

test("maternelle par appréciations : le mot, jamais le chiffre ni une moyenne", { skip: ignore }, () => {
  const notes = [{ ...NOTES[0], note: 9, mois: null }];
  const texte = rendre({ notes, section: "prescolaire", maxNote: 10, parAppreciations: true });
  assert.ok(texte.includes("|A|") && texte.includes("A : Acquis"));
  assert.ok(!/Moyenne|\|9\|/.test(texte), texte);
});
