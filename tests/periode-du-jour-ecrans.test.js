// Branchement de la période du jour dans les écrans : les vrais hooks du
// module École et du portail enseignant, rendus à une date donnée. La règle
// elle-même est testée dans periode-du-jour.test.js.
import test, { mock } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToString } from "react-dom/server";

import { calcMoisAnnee } from "../src/constants.js";

// Il faut les mocks de modules du test runner (`npm test` passe le drapeau).
const ignore = typeof mock.module !== "function" && "mocks de modules absents : lancer avec --experimental-test-module-mocks";

// getAnnee() lit l'année gardée par l'appareil.
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };

async function charger() {
  const url = (p) => new URL(p, import.meta.url).href;
  // Un premier affichage ne lit rien : ni serveur, ni miroir local.
  mock.module(url("../src/supabaseClient.js"), {
    namedExports: { getSupabase: () => ({}), supabaseConfigured: false, uidSessionEnregistree: () => "", creerClientEphemere: () => ({}), CLE_SESSION: "" },
  });
  mock.module(url("../src/backend/powersync/tables.js"), {
    namedExports: {
      powerSyncConfigured: false, estCouvertHorsLigne: () => false,
      parseJsonCols: (_table, ligne) => ligne, stringifyJsonCols: (_table, ligne) => ligne,
    },
  });
  const [{ SchoolContext }, { useEcole }, { usePortailEnseignant }] = await Promise.all([
    import("../src/contexts/SchoolContext.jsx"),
    import("../src/components/ecole/use-ecole.js"),
    import("../src/components/portail-enseignant/use-portail-enseignant.js"),
  ]);
  return { SchoolContext, useEcole, usePortailEnseignant };
}
const { SchoolContext, useEcole, usePortailEnseignant } = ignore ? {} : await charger();

const ANNEE = "2026-2027";
const ecole = (extra = {}) => ({ code: "essai", anneeScolaire: ANNEE, moisDebut: "Octobre", ...extra });

// Ce que renvoie un hook au premier affichage, à la date `jour`.
function rendre(useHook, schoolInfo, jour) {
  mock.timers.enable({ apis: ["Date"], now: new Date(`${jour}T10:00:00`) });
  let lu;
  const Ecran = () => { lu = useHook(schoolInfo); return null; };
  const contexte = {
    schoolId: "essai", schoolInfo, moisAnnee: calcMoisAnnee(schoolInfo.moisDebut),
    toast: () => {}, logAction: () => {}, envoyerPush: () => {}, planInfo: {},
  };
  try {
    renderToString(createElement(SchoolContext.Provider, { value: contexte }, createElement(Ecran)));
  } finally {
    mock.timers.reset();
  }
  return lu;
}

const moduleEcole = (annee) => () => useEcole({
  cleClasses: "classesCollege", cleEns: "ensCollege", cleNotes: "notesCollege", cleEleves: "elevesCollege",
  section: "college", userRole: "direction", annee,
});
const usePortail = (schoolInfo) => usePortailEnseignant({
  utilisateur: { section: "college", enseignantId: "p1" }, annee: ANNEE, schoolInfo,
});

test("module École en janvier : la saisie s'ouvre sur T2, les bulletins restent sur T1", { skip: ignore }, () => {
  const e = rendre(moduleEcole(ANNEE), ecole(), "2027-01-04");
  assert.equal(e.grillePeriode, "T2");
  assert.equal(e.periodeSaisie, "T2");
  assert.equal(e.periodeB, "T1");
  assert.equal(e.defaultPeriode, "T1");
});

test("module École : semestres, premier trimestre et année passée", { skip: ignore }, () => {
  const semestres = ecole({ periodiciteSecondaire: "semestre" });
  assert.equal(rendre(moduleEcole(ANNEE), semestres, "2027-01-04").grillePeriode, "S1");
  const mars = rendre(moduleEcole(ANNEE), semestres, "2027-03-08");
  assert.equal(mars.grillePeriode, "S2");
  assert.equal(mars.periodeB, "S1");
  assert.equal(rendre(moduleEcole(ANNEE), ecole(), "2026-11-10").grillePeriode, "T1");
  const passee = rendre(moduleEcole("2025-2026"), ecole(), "2027-01-04");
  assert.equal(passee.enModeArchive, true);
  assert.equal(passee.grillePeriode, "T1");
});

test("portail enseignant : la période du jour, parmi celles de l'école", { skip: ignore }, () => {
  assert.equal(rendre(usePortail, ecole(), "2027-01-04").periodeN, "T2");
  assert.equal(rendre(usePortail, ecole({ periodiciteSecondaire: "semestre" }), "2027-01-04").periodeN, "S1");
  assert.equal(rendre(usePortail, ecole({ periodiciteSecondaire: "mensuel" }), "2027-01-04").periodeN, "Jan");
});
