import assert from "node:assert/strict";
import test from "node:test";
import { filtrerComptes } from "../src/components/admin/admin-panel/comptes-filtre.js";
import {
  affectationCompte, affectations, compterParNiveau, grouperParNiveau, niveauCompte, niveauxProposes, sansClasse,
} from "../src/components/admin/admin-panel/enseignants-niveaux.js";
import { classesDuPerimetre } from "../src/backend/perimetre-enseignant.js";

const ens = (id, section, plus = {}) => ({ _id: id, role: "enseignant", label: "Enseignant", nom: `Prof ${id}`, enseignantNom: `Prof ${id}`, section, sections: section ? [section] : [], ...plus });
const vide = { classes: [], roster: [], emplois: [], enseignements: [], chargement: false, erreur: false };

test("niveau : préscolaire, primaire, et collège ou lycée en secondaire", () => {
  assert.equal(niveauCompte(ens("a", "prescolaire")), "prescolaire");
  assert.equal(niveauCompte(ens("a", "primaire")), "primaire");
  assert.equal(niveauCompte(ens("a", "college")), "secondaire");
  assert.equal(niveauCompte(ens("a", "lycee")), "secondaire");
  // Anciens comptes : comme au portail, qui leur ouvre le collège.
  assert.equal(niveauCompte(ens("a", "secondaire")), "secondaire");
  assert.equal(niveauCompte(ens("a", null)), "secondaire");
  assert.equal(niveauCompte({ role: "enseignant", section: null, sections: ["primaire"] }), "primaire");
});

test("chaque compte est compté dans un seul niveau", () => {
  const n = compterParNiveau([ens("a", "prescolaire"), ens("b", "primaire"), ens("c", "college"), ens("d", "lycee")]);
  assert.deepEqual(n, { tous: 4, prescolaire: 1, primaire: 1, secondaire: 2 });
});

test("un niveau fermé est masqué, sauf s'il porte encore des comptes", () => {
  const ecole = { sectionsActives: ["primaire", "lycee"] };
  assert.deepEqual(niveauxProposes(ecole, { prescolaire: 0 }), ["primaire", "secondaire"]);
  assert.deepEqual(niveauxProposes(ecole, { prescolaire: 2 }), ["prescolaire", "primaire", "secondaire"]);
  assert.deepEqual(niveauxProposes({}, {}), ["prescolaire", "primaire", "secondaire"]);
});

test("titulaire : la classe de sa fiche, ou celle dont la fiche le désigne", () => {
  const sources = {
    ...vide, classes: [{ nom: "3ème Année A" }, { nom: "2ème Année B", enseignantId: "f2" }],
    roster: [{ _id: "f1", nom: "Un", prenom: "Prof", classeTitle: "3eme année A" }, { _id: "f2", nom: "Deux", prenom: "Prof" }],
  };
  assert.deepEqual(affectationCompte(ens("1", "primaire", { enseignantId: "f1" }), sources), { etat: "ok", classes: ["3ème Année A"] });
  assert.deepEqual(affectationCompte(ens("2", "primaire", { enseignantId: "f2" }), sources), { etat: "ok", classes: ["2ème Année B"] });
});

test("secondaire : toutes les classes de l'emploi du temps, dans l'ordre des niveaux", () => {
  const sources = {
    ...vide, classes: [{ nom: "10ème Année A" }, { nom: "7ème Année A" }, { nom: "8ème Année A" }],
    emplois: [{ enseignant: "Prof m", classe: "10ème Année A" }, { enseignant: "prof M", classe: "7ème Année A" }, { enseignant: "Autre", classe: "8ème Année A" }],
  };
  assert.deepEqual(affectationCompte(ens("m", "college"), sources).classes, ["7ème Année A", "10ème Année A"]);
});

test("mêmes classes que celles que la base accorde à l'enseignant", () => {
  const compte = ens("m", "primaire", { enseignantId: "f" });
  const sources = {
    ...vide, classes: [{ nom: "4ème Année A" }, { nom: "4ème Année B" }, { nom: "5ème Année A" }],
    roster: [{ _id: "f", nom: "m", prenom: "Prof", classeTitle: "4ème Année" }],
    eleves: [{ classe: "4ème Année A" }, { classe: "4ème Année B" }, { classe: "5ème Année A" }],
  };
  assert.deepEqual(affectationCompte(compte, sources).classes, classesDuPerimetre(compte, sources).sort());
});

test("sans classe, classe introuvable, compte fermé, lecture en cours", () => {
  const compte = ens("x", "primaire", { enseignantId: "f" });
  const fiche = (plus) => ({ ...vide, classes: [{ nom: "1ère Année A" }], roster: [{ _id: "f", nom: "x", ...plus }] });
  // Le grade n'est pas une classe.
  assert.deepEqual(affectationCompte(compte, fiche({ grade: "Instituteur" })), { etat: "aucune", classes: [] });
  assert.deepEqual(affectationCompte(compte, fiche({ grade: "Instituteur", classeTitle: "9ème Année Z" })), { etat: "introuvable", classes: ["9ème Année Z"] });
  assert.equal(affectationCompte({ ...compte, statut: "Inactif" }, fiche({ classeTitle: "1ère Année A" })).etat, "inactif");
  // Une lecture en cours ou en échec n'accuse personne d'être sans classe.
  for (const etat of [{ chargement: true }, { erreur: true }]) {
    const a = affectationCompte(compte, { ...vide, ...etat });
    assert.equal(a.etat, "inconnu");
    assert.equal(sansClasse(a), false);
  }
  assert.equal(affectationCompte(compte, undefined).etat, "inconnu");
});

const PRIMAIRE = {
  ...vide, classes: [{ nom: "1ère Année A" }, { nom: "2ème Année A" }],
  emplois: [{ enseignant: "Prof b", classe: "2ème Année A" }, { enseignant: "Prof c", classe: "1ère Année A" }, { enseignant: "Prof z", classe: "1ère Année A" }],
};
const COMPTES = [ens("b", "primaire"), ens("z", "primaire", { statut: "Inactif" }), ens("c", "primaire"), ens("s", "primaire"), ens("m", "college")];

test("un bloc par niveau : sans classe d'abord, puis par classe, comptes fermés à la fin", () => {
  const parCompte = affectations(COMPTES, { primaire: PRIMAIRE, college: vide });
  const groupes = grouperParNiveau(COMPTES, parCompte);
  assert.deepEqual(groupes.map((g) => [g.niveau, g.comptes.map((c) => c._id), g.sansClasse]),
    [["primaire", ["s", "c", "b", "z"], 1], ["secondaire", ["m"], 1]]);
});

test("la recherche trouve un enseignant par sa classe", () => {
  const parCompte = affectations(COMPTES, { primaire: PRIMAIRE, college: vide });
  const trouves = filtrerComptes(COMPTES, { recherche: "2eme annee", complement: (c) => parCompte.get(c._id)?.classes });
  assert.deepEqual(trouves.map((c) => c._id), ["b"]);
});
