// Regroupements du tableau de bord de l'État (src/etat-tableau.js).
import test from "node:test";
import assert from "node:assert/strict";
import { cheminTerritoire, dernierCalcul, etagesDuTerritoire, indicateurs, sousTerritoires, territoireDesEtages, territoiresOrdonnes, totaliser, vueTableau } from "../src/etat-tableau.js";

const territoires = [
  { id: "R1", parent: null, type: "region", nom: "Région Un" }, { id: "R2", parent: null, type: "region", nom: "Région Deux" },
  { id: "P1", parent: "R1", type: "prefecture", nom: "Préfecture A" }, { id: "P2", parent: "R1", type: "prefecture", nom: "Préfecture B" },
  { id: "S1", parent: "P1", type: "secteur", nom: "Secteur" },
];
const s = (total, filles, garcons = total - filles) => ({ total, filles, garcons });
const niveau = (nom, eleves, filles, evalues, admis) => ({ niveau: nom, classes: 1, redoublants: 0, ...s(eleves, filles), ...(evalues ? { evalues, admis } : {}) });
const section = (niveaux, plus = {}) => ({ niveaux, enseignants: { total: 2, femmes: 1, hommes: 1 }, departs: {}, absences: {}, ...plus });
const ecole = (id, territoire, sections, plus = {}) => ({ id, nom: `École ${id}`, territoire, statut: "prive", calculeLe: "2026-12-19T02:00:00+00:00", chiffres: { version: 1, sections, enseignants: { total: 3, femmes: 1, hommes: 2 } }, ...plus });

const grande = ecole("G", "P1", {
  college: section([niveau("7ème Année", 900, 400, s(900, 400), s(450, 250))], { departs: { abandons: s(100, 60) }, absences: { jours: 1800, justifies: 900, repetes: 10, eleves: 300, retards: 5, renvois: 2 } }),
  lycee: section([niveau("Terminale SM", 100, 40, s(100, 40), s(50, 20))]),
});
const petite = ecole("P", "S1", { prescolaire: section([niveau("Petite Section", 20, 10)]), primaire: section([niveau("autre", 5, 5, s(5, 5), s(5, 5)), niveau("6ème Année", 10, 4, s(10, 4), s(10, 4)), niveau("1ère Année", 10, 4, s(0, 0), s(0, 0))]) }, { statut: "public" });
const vide = ecole("V", "P2", null, { chiffres: null, calculeLe: null });
const ailleurs = ecole("A", "R2", { primaire: section([niveau("1ère Année", 7, 3)]) });
const ecoles = [grande, petite, vide, ailleurs];

test("les taux se calculent sur les sommes, pas en moyenne de taux", () => {
  const total = totaliser([grande, petite]);
  assert.equal(total.evalues.total, 1015);
  assert.equal(total.admis.total, 515);
  const i = indicateurs(total);
  assert.ok(Math.abs(i.reussite - (515 / 1015) * 100) < 1e-9);
  assert.equal(total.sansChiffres, 0);
});

test("enseignants : total de l'école sans filtre, ceux du cycle avec un filtre", () => {
  assert.equal(totaliser([grande]).enseignants.total, 3);
  assert.equal(totaliser([grande], "college").enseignants.total, 2);
});

test("abandon sur les élèves de l'année, présents et partis", () => {
  assert.equal(indicateurs(totaliser([grande])).abandon, 100 / 1100 * 100);
  assert.equal(indicateurs(totaliser([grande])).joursParEleve, 1.8);
  assert.equal(indicateurs(totaliser([grande])).partJustifiees, 50);
});

test("aucune base : null, jamais un faux zéro", () => {
  const i = indicateurs(totaliser([vide]));
  assert.deepEqual([i.reussite, i.partFilles, i.abandon, i.elevesParEnseignant, i.joursParEleve], [null, null, null, null, null]);
  assert.equal(totaliser([vide]).sansChiffres, 1);
});

test("niveaux dans l'ordre de la scolarité, « autre » à la fin de son cycle", () => {
  assert.deepEqual(totaliser([grande, petite]).niveaux.map((n) => n.niveau),
    ["Petite Section", "1ère Année", "6ème Année", "autre", "7ème Année", "Terminale SM"]);
});

test("le pays : une ligne par région qui a des écoles", () => {
  const vue = vueTableau({ territoires, ecoles });
  assert.deepEqual(vue.lignes.map((l) => [l.type, l.nom, l.total.ecoles]), [["territoire", "Région Un", 3], ["territoire", "Région Deux", 1]]);
  assert.equal(vue.total.ecoles, 4);
  assert.equal(vue.total.sansChiffres, 1);
});

test("une préfecture : ses secteurs, puis ses écoles directes", () => {
  const vue = vueTableau({ territoires, ecoles, territoireId: "P1" });
  assert.deepEqual(vue.lignes.map((l) => [l.type, l.id]), [["territoire", "S1"], ["ecole", "G"]]);
  assert.equal(vue.total.ecoles, 2);
});

test("une école rattachée à la région elle-même n'est pas perdue", () => {
  const vue = vueTableau({ territoires, ecoles, territoireId: "R2" });
  assert.deepEqual(vue.lignes.map((l) => l.id), ["A"]);
});

test("filtres : statut, cycle, école seule", () => {
  assert.deepEqual(vueTableau({ territoires, ecoles, statut: "public" }).total.ecoles, 1);
  const lycee = vueTableau({ territoires, ecoles, section: "lycee" });
  assert.equal(lycee.total.eleves.total, 100);
  assert.equal(lycee.total.ecoles, 2, "l'école sans chiffres reste visible : on ne sait pas si elle a un lycée");
  const seule = vueTableau({ territoires, ecoles, territoireId: "P1", ecoleId: "P" });
  assert.equal(seule.ecole.id, "P");
  assert.equal(seule.total.eleves.total, 45);
  assert.deepEqual(seule.lignes, []);
});

test("somme des lignes = total affiché", () => {
  const vue = vueTableau({ territoires, ecoles });
  for (const cle of ["total", "filles", "garcons"]) assert.equal(vue.lignes.reduce((n, l) => n + l.total.eleves[cle], 0), vue.total.eleves[cle]);
});

test("territoires : chemin, descendance, ordre ; un cycle de parents ne boucle pas", () => {
  assert.deepEqual(cheminTerritoire(territoires, "S1").map((t) => t.id), ["R1", "P1", "S1"]);
  assert.deepEqual([...sousTerritoires(territoires, "R1")].sort(), ["P1", "P2", "R1", "S1"]);
  assert.deepEqual(territoiresOrdonnes(territoires).map((t) => t.chemin),
    ["Région Deux", "Région Un", "Région Un › Préfecture A", "Région Un › Préfecture A › Secteur", "Région Un › Préfecture B"]);
  const boucle = [{ id: "x", parent: "y", nom: "X" }, { id: "y", parent: "x", nom: "Y" }];
  assert.equal(sousTerritoires(boucle, "x").size, 2);
  assert.equal(cheminTerritoire(boucle, "x").length, 2);
});

test("date du dernier calcul", () => {
  assert.equal(dernierCalcul(ecoles), "2026-12-19T02:00:00+00:00");
  assert.equal(dernierCalcul([vide]), null);
});

test("liste d'un agent : les territoires sous le sien, sans leur parent, restent rangés", () => {
  const sousP1 = [{ id: "S2", parent: "P1", type: "secteur", nom: "Zeta" }, { id: "S1", parent: "P1", type: "secteur", nom: "Alpha" }];
  assert.deepEqual(territoiresOrdonnes(sousP1).map((x) => x.chemin), ["Alpha", "Zeta"]);
  const sousR1 = territoires.filter((x) => x.parent === "R1" || x.parent === "P1");
  assert.deepEqual(territoiresOrdonnes(sousR1).map((x) => x.chemin), ["Préfecture A", "Préfecture A › Secteur", "Préfecture B"]);
});

test("école : le territoire se choisit étage par étage, la préfecture ou la commune exigée", () => {
  assert.deepEqual(etagesDuTerritoire(territoires, "S1"), { region: "R1", milieu: "P1", secteur: "S1" });
  assert.deepEqual(etagesDuTerritoire(territoires, "P2"), { region: "R1", milieu: "P2", secteur: "" });
  assert.deepEqual(etagesDuTerritoire(territoires, undefined), { region: "", milieu: "", secteur: "" });
  assert.equal(territoireDesEtages({ region: "R1", milieu: "P1", secteur: "S1" }), "S1");
  assert.equal(territoireDesEtages({ region: "R1", milieu: "P1", secteur: "" }), "P1");
  assert.equal(territoireDesEtages({ region: "R1", milieu: "", secteur: "" }), "");
});
