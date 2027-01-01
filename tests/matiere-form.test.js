// Formulaire d'une matière : des réponses simples à la nature enregistrée.
import assert from "node:assert/strict";
import test from "node:test";
import { erreurMatiere, matiereDe, reponsesDe, suggestions } from "../src/components/ecole/matieres-tab/matiere-form.js";

const classes = [{ nom: "1ère Année A" }, { nom: "6ème Année A" }];
const ecole = [{ _id: "1", nom: "Lecture" }, { _id: "2", nom: "Éducation  civique" }];
const remplie = (champs) => ({ ...reponsesDe(), nom: "Arabe", ...champs });

test("sans rien toucher : notée, à l'emploi du temps, partout, comme les autres", () => {
  assert.deepEqual(matiereDe(remplie()), { nom: "Arabe", nature: "matiere", coefficient: 1, classes: [], rattachement: "" });
});

test("traduit les réponses en nature", () => {
  assert.equal(matiereDe(remplie({ notes: false })).nature, "rubrique");
  assert.equal(matiereDe(remplie({ notes: false, heure: false })).nature, "rubrique");
  assert.equal(matiereDe(remplie({ heure: false })).nature, "epreuve");
});

test("relit une matière enregistrée sans rien y changer", () => {
  for (const nature of ["matiere", "rubrique", "epreuve"]) {
    const m = { nom: "Dictée", nature, coefficient: 2, classes: ["6ème Année A"], rattachement: nature === "rubrique" ? "" : "Français" };
    assert.deepEqual(matiereDe(reponsesDe(m)), m);
  }
  assert.equal(matiereDe(reponsesDe({ nom: "Calcul", coefficient: 0.5 })).coefficient, 0.5);
  assert.deepEqual(matiereDe(reponsesDe({ nom: "Calcul" })), { nom: "Calcul", nature: "matiere", coefficient: 1, classes: [], rattachement: "" });
});

test("nettoie le nom, et oublie les classes quand c'est « toutes »", () => {
  const m = matiereDe(remplie({ nom: "  Travaux   dirigés ", partout: true, classes: ["6ème Année A"] }));
  assert.equal(m.nom, "Travaux dirigés");
  assert.deepEqual(m.classes, []);
});

test("dit ce qui manque", () => {
  assert.equal(erreurMatiere(remplie({ nom: "  " }), ecole), "nom");
  assert.equal(erreurMatiere(remplie({ nom: "LECTURE " }), ecole), "existe");
  assert.equal(erreurMatiere(remplie({ nom: "education civique" }), ecole), "existe");
  assert.equal(erreurMatiere(remplie({ nom: "Lecture" }), ecole, "1"), "");
  assert.equal(erreurMatiere(remplie({ partout: false }), ecole), "classes");
  assert.equal(erreurMatiere(remplie({ partout: false, classes: ["6ème Année A"] }), ecole), "");
});

test("propose seulement ce que l'école n'a pas encore", () => {
  const noms = (x) => suggestions(x).map((m) => m.nom);
  const primaire = suggestions({ section: "primaire", matieres: ecole, classes });
  assert.ok(!primaire.some((m) => m.nom === "Lecture"));
  assert.deepEqual(primaire.find((m) => m.nom === "Langage").classes, ["1ère Année A"]);
  assert.ok(!noms({ section: "college", matieres: [{ nom: "francais" }] }).includes("Français"));
  assert.ok(!noms({ section: "college" }).includes("Philosophie"));
  assert.ok(noms({ section: "lycee" }).includes("Philosophie"));
  assert.deepEqual(noms({ section: "prescolaire", matieres: [{ nom: "Dessin" }], predefinies: [{ nom: "Dessin" }, { nom: "Chant" }] }), ["Chant"]);
});
