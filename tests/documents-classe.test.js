// Documents de la classe (portail enseignant) : liste nominative, tableau des
// âges, service de balayage. Noms inventés.
import { test } from "node:test";
import assert from "node:assert/strict";

import {
  DISPENSE, anneeDeRentree, anneeNaissance, changerSemaines, compterSexes, garderService, lireService, melangerBalayage,
  repartirBalayage, serviceBalayage, tableauAges,
} from "../src/documents-classe.js";
import { listeNominativeHTML, serviceBalayageHTML, tableauAgesHTML } from "../src/reports/documents-classe.js";

const JOURS = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi"];
const classeDe = (garcons, filles) => [
  ...Array.from({ length: garcons }, (_, i) => ({ _id: `g${i}`, nom: "NOMG", prenom: `P${i}`, sexe: "M" })),
  ...Array.from({ length: filles }, (_, i) => ({ _id: `f${i}`, nom: "NOMF", prenom: `P${i}`, sexe: "F" })),
];
const tailles = (placement, nb) => Array.from({ length: nb }, (_, n) => Object.values(placement).filter((v) => v === n).length);
const ecart = (valeurs) => Math.max(...valeurs) - Math.min(...valeurs);
const memoire = () => {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), m };
};

test("effectif : une fiche sans sexe reste dans le total", () => {
  assert.deepEqual(compterSexes([{ sexe: "M" }, { sexe: "f" }, { sexe: "" }, {}]), { garcons: 1, filles: 1, sansSexe: 2, total: 4 });
});

test("année de naissance : dates de l'app, ISO, année seule, illisible", () => {
  assert.equal(anneeNaissance("05/03/2017"), 2017);
  assert.equal(anneeNaissance("2017-03-05"), 2017);
  assert.equal(anneeNaissance("vers 2016"), 2016);
  assert.equal(anneeNaissance("2015"), 2015);
  assert.equal(anneeNaissance("620202015"), 0);
  assert.equal(anneeNaissance(""), 0);
  assert.equal(anneeNaissance(undefined), 0);
});

test("année de la rentrée : celle de l'école, sinon la rentrée la plus récente", () => {
  assert.equal(anneeDeRentree("2026-2027", new Date(2027, 3, 1)), 2026);
  assert.equal(anneeDeRentree("", new Date(2027, 3, 1)), 2026);
  assert.equal(anneeDeRentree("", new Date(2026, 9, 1)), 2026);
});

test("tableau des âges : âge au 31 décembre de la rentrée, dates impossibles à part", () => {
  const eleves = [
    { _id: 1, sexe: "M", dateNaissance: "31/12/2016" }, { _id: 2, sexe: "F", dateNaissance: "01/01/2016" },
    { _id: 3, sexe: "F", dateNaissance: "2014-06-01" }, { _id: 4, sexe: "M", dateNaissance: "" },
    { _id: 5, sexe: "F", dateNaissance: "10/10/2026" }, // année en cours saisie par erreur
  ];
  const ages = tableauAges(eleves, "2026-2027");
  assert.deepEqual(ages.lignes.map((l) => [l.age, l.naissance, l.garcons, l.filles, l.total]), [[10, 2016, 1, 1, 2], [12, 2014, 0, 1, 1]]);
  assert.deepEqual(ages.aVerifier.map((e) => e._id), [4, 5]);
  assert.equal(ages.moyenne, 10.7);
  // Les lignes et « âge non connu » retombent toujours sur l'effectif.
  assert.equal(ages.lignes.reduce((s, l) => s + l.total, 0) + ages.sansAge.total, ages.totaux.total);
  assert.equal(tableauAges([], "2026-2027").moyenne, null);
});

test("balayage : équipes égales à un élève près, filles et garçons répartis partout", () => {
  for (const [g, f] of [[20, 25], [31, 4], [3, 0], [0, 17], [37, 41]]) {
    const eleves = classeDe(g, f);
    for (const nb of [5, 6, 10]) {
      const placement = repartirBalayage(eleves, nb);
      assert.equal(Object.keys(placement).length, g + f);
      assert.ok(ecart(tailles(placement, nb)) <= 1, `${g}+${f} sur ${nb}`);
      const filles = Object.fromEntries(Object.entries(placement).filter(([id]) => id.startsWith("f")));
      assert.ok(ecart(tailles(filles, nb)) <= 1, `filles ${g}+${f} sur ${nb}`);
    }
  }
  assert.deepEqual(repartirBalayage(classeDe(2, 2), 0), {});
});

test("balayage : un nouvel élève s'ajoute sans déplacer les autres ; dispensé jamais placé", () => {
  const eleves = classeDe(10, 9);
  const avant = { ...repartirBalayage(eleves, 5), g0: DISPENSE };
  const apres = repartirBalayage([...eleves, { _id: "nouveau", sexe: "F" }], 5, avant);
  Object.entries(avant).forEach(([id, equipe]) => assert.equal(apres[id], equipe));
  assert.ok(Number.isInteger(apres.nouveau));
  const melange = melangerBalayage(eleves, 5, avant, () => 0.3);
  assert.equal(melange.g0, DISPENSE);
  assert.ok(ecart(tailles(melange, 5)) <= 1);
});

test("balayage sur deux semaines : dix équipes, chaque élève une seule fois", () => {
  const eleves = classeDe(30, 30);
  const { semaines, dispenses } = serviceBalayage({ eleves, jours: JOURS, semaines: 2 });
  assert.deepEqual(semaines.map((s) => s.jours.map((j) => j.eleves.length)), [[6, 6, 6, 6, 6], [6, 6, 6, 6, 6]]);
  assert.equal(new Set(semaines.flatMap((s) => s.jours.flatMap((j) => j.eleves.map((e) => e._id)))).size, 60);
  assert.deepEqual(dispenses, []);
  assert.deepEqual(serviceBalayage({ eleves, jours: [], semaines: 1 }).semaines, []);
});

test("autre nombre de semaines : équipes refaites et toutes gardées, un inscrit de plus ne déplace personne", () => {
  const eleves = classeDe(12, 11);
  const service = changerSemaines({ semaines: 1, affectations: { g0: 3, g1: DISPENSE } }, 2, eleves, JOURS);
  assert.equal(service.semaines, 2);
  assert.equal(service.affectations.g1, DISPENSE);
  assert.equal(Object.keys(service.affectations).length, 23);
  const apres = repartirBalayage([{ _id: "premier", sexe: "F" }, ...eleves], 10, service.affectations);
  Object.entries(service.affectations).forEach(([id, equipe]) => assert.equal(apres[id], equipe));
});

test("service gardé sur l'appareil : relu tel quel, refait si les jours de classe changent", () => {
  const stockage = memoire();
  const cle = { ownerId: "u1", annee: "2026-2027", classe: "CM2" };
  assert.deepEqual(lireService(cle, JOURS, stockage), { semaines: 1, affectations: {} });
  assert.equal(garderService(cle, JOURS, { semaines: 2, affectations: { a: 3, b: DISPENSE } }, stockage), true);
  assert.deepEqual(lireService(cle, JOURS, stockage), { semaines: 2, affectations: { a: 3, b: DISPENSE } });
  assert.deepEqual(lireService(cle, [...JOURS, "Samedi"], stockage), { semaines: 2, affectations: { b: DISPENSE } });
  assert.deepEqual(lireService({ ...cle, classe: "CM1" }, JOURS, stockage).affectations, {});
  assert.deepEqual(lireService({ ...cle, ownerId: "u2" }, JOURS, stockage).affectations, {});
  stockage.m.set([...stockage.m.keys()][0], "{abîmé");
  assert.deepEqual(lireService(cle, JOURS, stockage), { semaines: 1, affectations: {} });
  assert.equal(garderService(cle, JOURS, { semaines: 1, affectations: {} }, { setItem() { throw new Error("plein"); } }), false);
});

const CONTEXTE = { classe: "CM2", annee: "2026-2027", section: "primaire", nomEns: "Prénom NOM", titulaire: true, schoolInfo: { nom: "École Essai" } };
const ELEVES = [
  { _id: "a", nom: "ALPHA", prenom: "<b>Un", sexe: "M", matricule: "EDU001", dateNaissance: "01/02/2015", contactTuteur: "600000001", tuteur: "Tuteur A" },
  { _id: "b", nom: "BRAVO", prenom: "Deux", sexe: "F", matricule: "EDU002", dateNaissance: "", contactTuteur: "600000002" },
];

test("liste nominative : ni téléphone ni tuteur sans demande, noms échappés, bon numéro", () => {
  const simple = listeNominativeHTML({ eleves: ELEVES, ...CONTEXTE });
  assert.ok(!simple.includes("600000001") && !simple.includes("Tuteur A"));
  assert.ok(simple.includes("ALPHA &lt;b&gt;Un") && !simple.includes("<b>Un"));
  assert.ok(simple.includes("EDU001") && simple.includes("A4 portrait"));
  const complete = listeNominativeHTML({ eleves: ELEVES, avecParents: true, ...CONTEXTE });
  assert.ok(complete.includes("600000001") && complete.includes("Tuteur A") && complete.includes("A4 landscape"));
  // Un élève a son matricule officiel : la colonne ne mélange pas les deux numéros.
  const officielle = listeNominativeHTML({ eleves: [{ ...ELEVES[0], ien: "DG-9" }, ELEVES[1]], ...CONTEXTE });
  assert.ok(officielle.includes("DG-9") && !officielle.includes("EDU002"));
});

test("tableau des âges et balayage imprimés : dispensé absent de la feuille", () => {
  const ages = tableauAgesHTML({ eleves: ELEVES, ages: tableauAges(ELEVES, "2026-2027"), ...CONTEXTE });
  assert.ok(ages.includes("<td>2015</td>") && ages.includes("École Essai"));
  const service = serviceBalayage({ eleves: ELEVES, jours: JOURS, affectations: { b: DISPENSE } });
  const feuille = serviceBalayageHTML({ eleves: ELEVES, service, ...CONTEXTE });
  assert.ok(feuille.includes("ALPHA") && !feuille.includes("BRAVO"));
});
