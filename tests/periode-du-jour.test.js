// Période proposée d'office à la saisie des notes : celle qui contient la date
// du jour. La grille, « + Ajouter », l'import et le portail enseignant
// s'ouvraient toujours sur la première période ; depuis janvier, une note
// pouvait partir sous T1 (constaté le 2027-01-01).
import test from "node:test";
import assert from "node:assert/strict";

import { calcMoisAnnee, finAnneeScolaire, TOUS_MOIS_LONGS } from "../src/constants.js";
import { getPeriodesForSection, moisDePeriode } from "../src/period-utils.js";
import { champMois, moisParDefaut, periodeDuJour } from "../src/notes-mois.js";

const ANNEE = "2026-2027";
const OCTOBRE = calcMoisAnnee("Octobre"); // Oct … Jun
const TRIMESTRES = ["T1", "T2", "T3"];
const SEMESTRES = ["S1", "S2"];

// le(2027, 1, 4) : le 4 janvier 2027.
const le = (an, mois, jour = 15) => new Date(an, mois - 1, jour, 10);
const proposee = (periodes, maintenant, options = {}) =>
  periodeDuJour({ periodes, moisAnnee: OCTOBRE, annee: ANNEE, maintenant, ...options });

test("trimestres : T1 d'octobre à décembre, T2 de janvier à mars, T3 d'avril à juin", () => {
  const attendu = { 10: "T1", 11: "T1", 12: "T1", 1: "T2", 2: "T2", 3: "T2", 4: "T3", 5: "T3", 6: "T3" };
  for (const [mois, periode] of Object.entries(attendu)) {
    assert.equal(proposee(TRIMESTRES, le(Number(mois) >= 9 ? 2026 : 2027, Number(mois))), periode, `mois ${mois}`);
  }
});

test("la période change le premier jour du mois, pas avant", () => {
  assert.equal(proposee(TRIMESTRES, new Date(2026, 11, 31, 23, 59)), "T1");
  assert.equal(proposee(TRIMESTRES, new Date(2027, 0, 1, 0, 0)), "T2");
  assert.equal(proposee(TRIMESTRES, new Date(2027, 2, 31, 23, 59)), "T2");
  assert.equal(proposee(TRIMESTRES, new Date(2027, 3, 1, 0, 0)), "T3");
});

test("semestres : le 5e mois, partagé, reste au S1 qui se termine", () => {
  assert.equal(proposee(SEMESTRES, le(2026, 10)), "S1");
  assert.equal(proposee(SEMESTRES, le(2027, 1)), "S1");
  assert.equal(proposee(SEMESTRES, le(2027, 2)), "S1"); // février : S1 et S2
  assert.equal(proposee(SEMESTRES, le(2027, 3)), "S2");
  assert.equal(proposee(SEMESTRES, le(2027, 6)), "S2");
});

test("périodicité mensuelle : le mois en cours", () => {
  assert.equal(proposee(OCTOBRE, le(2026, 10)), "Oct");
  assert.equal(proposee(OCTOBRE, le(2027, 1)), "Jan");
  assert.equal(proposee(OCTOBRE, le(2027, 6)), "Jun");
  assert.equal(proposee(OCTOBRE, le(2027, 8)), "Jun"); // vacances
});

test("vacances : la dernière période après les cours, la première avant la rentrée", () => {
  for (const mois of [7, 8, 9]) {
    assert.equal(proposee(TRIMESTRES, le(2027, mois)), "T3", `mois ${mois}, année pas encore clôturée`);
    assert.equal(proposee(SEMESTRES, le(2027, mois)), "S2", `mois ${mois}, année pas encore clôturée`);
  }
  // Année suivante ouverte dès juin ou l'été : elle n'a pas commencé.
  for (const mois of [6, 7, 8, 9]) {
    assert.equal(proposee(TRIMESTRES, le(2027, mois), { annee: "2027-2028" }), "T1", `mois ${mois}, année suivante`);
  }
});

test("année passée consultée : la première période, quelle que soit la date", () => {
  for (const maintenant of [le(2026, 10), le(2027, 1), le(2027, 5), le(2027, 8)]) {
    const passee = { annee: "2025-2026", anneeEnCours: ANNEE };
    assert.equal(proposee(TRIMESTRES, maintenant, passee), "T1");
    assert.equal(proposee(SEMESTRES, maintenant, passee), "S1");
    assert.equal(proposee(OCTOBRE, maintenant, passee), "Oct");
  }
});

test("école jamais passée à l'année suivante : elle y saisit encore, le mois décide", () => {
  const restee = { annee: "2025-2026", anneeEnCours: "2025-2026" };
  assert.equal(proposee(TRIMESTRES, le(2026, 11), restee), "T1");
  assert.equal(proposee(TRIMESTRES, le(2027, 1), restee), "T2");
  assert.equal(proposee(SEMESTRES, le(2027, 3), restee), "S2");
});

test("le mois de début réglé par l'école déplace les périodes", () => {
  const septembre = { moisAnnee: calcMoisAnnee("Septembre") }; // Sep … Mai
  assert.equal(proposee(TRIMESTRES, le(2026, 9), septembre), "T1");
  assert.equal(proposee(TRIMESTRES, le(2026, 12), septembre), "T2");
  assert.equal(proposee(TRIMESTRES, le(2027, 3), septembre), "T3");
  assert.equal(proposee(TRIMESTRES, le(2027, 6), septembre), "T3"); // vacances
  const janvier = { moisAnnee: calcMoisAnnee("Janvier") }; // Jan … Sep
  assert.equal(proposee(TRIMESTRES, le(2026, 11), janvier), "T1"); // pas commencée
  assert.equal(proposee(TRIMESTRES, le(2027, 1), janvier), "T1");
  assert.equal(proposee(TRIMESTRES, le(2027, 9), janvier), "T3");
});

test("même calendrier que finAnneeScolaire : le dernier jour de classe est dans la dernière période", () => {
  for (const debut of TOUS_MOIS_LONGS) {
    const moisAnnee = calcMoisAnnee(debut);
    const fin = finAnneeScolaire(ANNEE, debut);
    const veille = new Date(fin.getFullYear(), fin.getMonth(), 0, 12);
    const rentree = new Date(fin.getFullYear(), fin.getMonth() - 9, 1, 8);
    assert.equal(periodeDuJour({ periodes: moisAnnee, moisAnnee, annee: ANNEE, maintenant: veille }), moisAnnee[8], debut);
    assert.equal(periodeDuJour({ periodes: moisAnnee, moisAnnee, annee: ANNEE, maintenant: rentree }), moisAnnee[0], debut);
  }
});

test("réglages pas encore arrivés : la première période, jamais une valeur inventée", () => {
  const maintenant = le(2027, 1);
  assert.equal(proposee(TRIMESTRES, maintenant, { annee: "" }), "T1");
  assert.equal(proposee(TRIMESTRES, maintenant, { annee: undefined }), "T1");
  assert.equal(proposee(TRIMESTRES, maintenant, { annee: "2026" }), "T1");
  assert.equal(proposee(TRIMESTRES, maintenant, { moisAnnee: [] }), "T1");
  assert.equal(proposee([], maintenant), "");
  // Trimestres d'attente, puis les semestres de l'école : la période suit.
  const college = (info) => getPeriodesForSection(info, "college", OCTOBRE);
  assert.equal(proposee(college({}), maintenant), "T2");
  assert.equal(proposee(college({ periodiciteSecondaire: "semestre" }), maintenant), "S1");
});

// Le défaut d'origine : en janvier, la grille s'ouvrait sur T1 et n'avait pas
// de mois à proposer (moisParDefaut n'en propose jamais hors de la période).
test("pendant l'année, le mois en cours est toujours proposé avec la période du jour", () => {
  for (const periodes of [TRIMESTRES, SEMESTRES]) {
    for (let rang = 0; rang < 9; rang++) {
      const maintenant = new Date(2026, 9 + rang, 10);
      const periode = proposee(periodes, maintenant);
      const { choix } = champMois({ type: "Devoir", section: "college", periode, moisAnnee: OCTOBRE });
      assert.equal(moisParDefaut(choix, maintenant), OCTOBRE[rang], `${periode}, ${OCTOBRE[rang]}`);
    }
  }
  assert.equal(moisParDefaut(moisDePeriode("T1", OCTOBRE), le(2027, 1)), "");
});
