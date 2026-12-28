import test from "node:test";
import assert from "node:assert/strict";

import {
  SALARY_ALGO_VERSION,
  buildPersonnelSalaryRecord,
  buildPrimarySalaryRecord,
  buildSecondarySalaryRecord,
  buildTeacherFullName,
  findBonsForSalary,
  findExistingSalaryDuplicates,
  findSalaryDuplicate,
  pickBestSalaryFromGroup,
  sumBonsForSalary,
  groupSalariesByPersonMonth,
  getFifthWeekDays,
  getForfaitNet,
  getMissingSalaryProfiles,
  getTeacherAbsenceAmount,
  getScheduleSlotHours,
  getTeacherAbsenceHours,
  getTeacherDefaultSlotHours,
  getTeacherFifthWeekAmount,
  getTeacherFifthWeekHours,
  getTeacherScheduleSlots,
  getSalaryExecutionHours,
  getSalaryMontantBrut,
  getSalaryNet,
  getTeacherWeeklyAmount,
  getWeightedPrimeHoraire,
  mergeSalaryWithManualFields,
  matchesTeacherName,
  summarizeSalaryTotals,
} from "../src/salary-utils.js";

test("matchesTeacherName uses the full teacher identity and ignores legacy suffixes", () => {
  const teacher = { prenom: "Aminata", nom: "Diallo" };

  assert.equal(matchesTeacherName("Aminata Diallo", teacher), true);
  assert.equal(matchesTeacherName("Aminata Diallo (Maths)", teacher), true);
  assert.equal(matchesTeacherName("Diallo", teacher), false);
  assert.equal(matchesTeacherName("Mamadou Diallo", teacher), false);
});

test("getTeacherScheduleSlots only keeps slots for the exact teacher", () => {
  const teacher = { prenom: "Aminata", nom: "Diallo" };
  const emplois = [
    { enseignant: "Aminata Diallo", heureDebut: "08:00", heureFin: "10:00" },
    { enseignant: "Mamadou Diallo", heureDebut: "10:00", heureFin: "12:00" },
    { enseignant: "Aminata Diallo (Maths)", heureDebut: "13:00", heureFin: "15:00" },
  ];

  const slots = getTeacherScheduleSlots(emplois, teacher);
  assert.equal(slots.length, 2);
});

test("salary helpers compute hours from the timetable durations", () => {
  const teacher = {
    prenom: "Aminata",
    nom: "Diallo",
    primeHoraire: 20000,
    primeParClasse: [{ classe: "10A", prime: 25000 }],
  };
  const teacherSlots = [
    { enseignant: "Aminata Diallo", jour: "Lundi", classe: "10A", heureDebut: "08:00", heureFin: "10:00" },
    { enseignant: "Aminata Diallo", jour: "Mercredi", classe: "11A", heureDebut: "10:00", heureFin: "11:00" },
    { enseignant: "Aminata Diallo", jour: "Vendredi", classe: "10A", heureDebut: "08:00", heureFin: "10:00", type: "revision", primeRevision: 30000 },
  ];

  assert.equal(buildTeacherFullName(teacher), "Aminata Diallo");
  assert.equal(getScheduleSlotHours(teacherSlots[0]), 2);
  assert.equal(getTeacherDefaultSlotHours(teacherSlots), 2);
  assert.equal(getTeacherFifthWeekHours(teacherSlots, ["Lundi", "Vendredi"]), 4);
  assert.equal(getWeightedPrimeHoraire(teacher, teacherSlots, 15000), 26000);
});

test("getTeacherAbsenceHours : les heures de l'emploi du temps, pour « Absent » seulement", () => {
  const teacher = { prenom: "Aminata", nom: "Diallo" };
  const teacherSlots = [
    { enseignant: "Aminata Diallo", classe: "10A", heureDebut: "08:00", heureFin: "10:00" },
    { enseignant: "Aminata Diallo", classe: "11A", heureDebut: "10:00", heureFin: "11:00" },
    { enseignant: "Aminata Diallo", classe: "12A", heureDebut: "12:00", heureFin: "16:00" },
  ];
  const enseignements = [
    { enseignantNom: "Aminata Diallo", classe: "10A", heure: "08:00", statut: "Absent" },
    { enseignantNom: "Aminata Diallo", classe: "11A", heure: "10:00", statut: "Absent" },
    // Un cours non fait ne touche pas la paie (demande du 2026-12-28).
    { enseignantNom: "Aminata Diallo", classe: "12A", heure: "12:00", statut: "Non effectué" },
    { enseignantNom: "Mamadou Diallo", classe: "10A", heure: "08:00", statut: "Absent" },
  ];

  assert.equal(getTeacherAbsenceHours(enseignements, teacher, teacherSlots), 3);
});

test("salary helpers keep exact class-based amounts for fifth week and absences", () => {
  const teacher = {
    prenom: "Aminata",
    nom: "Diallo",
    primeHoraire: 20000,
    primeParClasse: [{ classe: "10A", prime: 30000 }],
  };
  const teacherSlots = [
    { enseignant: "Aminata Diallo", jour: "Lundi", classe: "10A", heureDebut: "08:00", heureFin: "10:00" },
    { enseignant: "Aminata Diallo", jour: "Mardi", classe: "11A", heureDebut: "10:00", heureFin: "12:00" },
  ];
  const enseignements = [
    { enseignantNom: "Aminata Diallo", classe: "10A", heure: "08:00", statut: "Absent" },
  ];

  assert.equal(getTeacherWeeklyAmount(teacher, teacherSlots, 15000), 100000);
  assert.equal(getTeacherFifthWeekAmount(teacher, teacherSlots, ["Lundi"], 15000), 60000);
  assert.equal(getTeacherAbsenceAmount(enseignements, teacher, teacherSlots, 15000), 60000);
});

test("salary record builders keep business rules outside the UI", () => {
  const secondary = buildSecondarySalaryRecord({
    prenom: "Aminata",
    nom: "Diallo",
    matiere: "Maths",
    grade: "Titulaire",
    statut: "Actif",
    primeHoraire: 20000,
    primeParClasse: [{ classe: "10A", prime: 30000 }],
  }, {
    mois: "Octobre",
    emplois: [
      { enseignant: "Aminata Diallo", jour: "Lundi", classe: "10A", heureDebut: "08:00", heureFin: "10:00" },
      { enseignant: "Aminata Diallo", jour: "Vendredi", classe: "10A", heureDebut: "08:00", heureFin: "10:00", type: "revision", primeRevision: 35000 },
    ],
    enseignements: [
      { enseignantNom: "Aminata Diallo", classe: "10A", heure: "08:00", statut: "Absent" },
    ],
    jours5eme: ["Vendredi"],
    primeDefaut: 15000,
  });

  assert.equal(secondary.section, "Secondaire");
  assert.equal(secondary.nom, "Aminata Diallo");
  // Le vendredi est un créneau de révision : sa 5ᵉ semaine va dans la révision.
  assert.equal(secondary.cinqSem, 0);
  assert.equal(secondary.nonExecute, 2);
  assert.equal(secondary.montantBrut, 180000);
  assert.equal(secondary.revisionEdt, 350000);
  assert.equal(secondary.primesVariables, true);
  assert.match(secondary.observation, /Prime pondérée par classe/);

  const primary = buildPrimarySalaryRecord({
    prenom: "Mariam",
    nom: "Barry",
    classeTitle: "CM1",
    statut: "Titulaire",
  }, {
    mois: "Octobre",
    getTeacherMonthlyForfait: () => 850000,
  });

  assert.equal(primary.section, "Primaire");
  assert.equal(primary.montantForfait, 850000);
  assert.match(primary.observation, /Titulaire CM1/);

  const personnel = buildPersonnelSalaryRecord({
    prenom: "Moussa",
    nom: "Camara",
    poste: "Comptable",
    categorie: "Administration",
    salaireBase: 1200000,
  }, { mois: "Octobre" });

  assert.equal(personnel.section, "Personnel");
  assert.equal(personnel.montantForfait, 1200000);
});

test("salary summary helpers compute gross, bon and net totals", () => {
  const secondarySalary = {
    section: "Secondaire",
    vhPrevu: 8,
    cinqSem: 2,
    nonExecute: 1,
    primeHoraire: 20000,
    bon: 50000,
    revision: 10000,
  };
  const primarySalary = {
    section: "Primaire",
    montantForfait: 900000,
    bon: 100000,
    revision: 50000,
  };

  assert.equal(getSalaryExecutionHours(secondarySalary), 9);
  assert.equal(getSalaryMontantBrut(secondarySalary), 180000);
  assert.equal(getSalaryNet(secondarySalary), 140000);
  assert.equal(getForfaitNet(primarySalary), 850000);

  const totals = summarizeSalaryTotals([secondarySalary, primarySalary]);
  assert.deepEqual(totals, {
    montant: 1080000,
    bon: 150000,
    retenue: 0,
    revision: 60000,
    net: 990000,
  });
});

test("getMissingSalaryProfiles flags incomplete payroll records", () => {
  const missing = getMissingSalaryProfiles({
    ensCollege: [{ prenom: "A", nom: "B", primeHoraire: 0, primeParClasse: [] }],
    ensLycee: [],
    ensPrimaire: [{ prenom: "C", nom: "D", montantForfait: 0 }],
    personnel: [{ prenom: "E", nom: "F", statut: "Actif", salaireBase: 0 }],
    primeDefaut: 0,
  });

  assert.equal(missing.secMissing.length, 1);
  assert.equal(missing.primMissing.length, 1);
  assert.equal(missing.persMissing.length, 1);
});

test("mergeSalaryWithManualFields preserves bon and revision entered by hand", () => {
  const merged = mergeSalaryWithManualFields(
    { bon: 75000, revision: 10000, autre: "ignore" },
    { section: "Secondaire", nom: "Aminata Diallo", montantBrut: 240000 },
  );

  assert.equal(merged.bon, 75000);
  assert.equal(merged.revision, 10000);
  assert.equal(merged.montantBrut, 240000);
});

test("getFifthWeekDays detects fifth weekdays inside the school year calendar", () => {
  const days = getFifthWeekDays("Mars", new Date("2026-03-15T12:00:00Z"));
  assert.ok(Array.isArray(days));
  assert.ok(days.length > 0);
  assert.equal(days.includes("Dimanche"), false);
});

test("SALARY_ALGO_VERSION est un entier ≥ 1", () => {
  assert.equal(typeof SALARY_ALGO_VERSION, "number");
  assert.equal(SALARY_ALGO_VERSION, 2);
});

test("buildSecondarySalaryRecord stocke algoVersion + paramSnapshot pour reproductibilité", () => {
  const record = buildSecondarySalaryRecord(
    { prenom: "Aminata", nom: "Diallo", primeHoraire: 20000 },
    {
      mois: "Octobre",
      emplois: [{ enseignant: "Aminata Diallo", jour: "Lundi", classe: "10A", heureDebut: "08:00", heureFin: "10:00" }],
      enseignements: [],
      jours5eme: ["Lundi", "Mercredi"],
      primeDefaut: 15000,
    },
  );

  assert.equal(record.algoVersion, SALARY_ALGO_VERSION);
  assert.equal(record.paramSnapshot.primeDefaut, 15000);
  assert.deepEqual(record.paramSnapshot.jours5eme, ["Lundi", "Mercredi"]);
});

test("paramSnapshot est cloné, pas référencé (mutation externe ne change pas la fiche)", () => {
  const jours = ["Lundi"];
  const record = buildSecondarySalaryRecord(
    { prenom: "X", nom: "Y", primeHoraire: 10000 },
    {
      mois: "Octobre",
      emplois: [{ enseignant: "X Y", jour: "Lundi", classe: "10A", heureDebut: "08:00", heureFin: "10:00" }],
      enseignements: [],
      jours5eme: jours,
      primeDefaut: 0,
    },
  );

  jours.push("Mardi"); // mutation après-coup
  assert.deepEqual(record.paramSnapshot.jours5eme, ["Lundi"]);
});

test("buildPrimarySalaryRecord et buildPersonnelSalaryRecord taggent aussi algoVersion", () => {
  const primary = buildPrimarySalaryRecord(
    { prenom: "Mariam", nom: "Barry", classeTitle: "CM1" },
    { mois: "Octobre", getTeacherMonthlyForfait: () => 850000 },
  );
  assert.equal(primary.algoVersion, SALARY_ALGO_VERSION);

  const personnel = buildPersonnelSalaryRecord(
    { prenom: "Moussa", nom: "Camara", salaireBase: 1200000 },
    { mois: "Octobre" },
  );
  assert.equal(personnel.algoVersion, SALARY_ALGO_VERSION);
});

test("invariance : montantBrut stocké reste fixe même si on relit après changement des paramètres", () => {
  // Une vieille fiche secondaire stockée avec son montantBrut.
  // C'est exactement le comportement qui protège du "bug silencieux 6 mois après" :
  // si la formule, la primeDefaut ou les jours 5e changent, le montant
  // déjà calculé reste reproductible via le snapshot.
  const ancienneFiche = {
    section: "Secondaire",
    vhPrevu: 8,
    cinqSem: 2,
    nonExecute: 1,
    primeHoraire: 20000,
    montantBrut: 999999, // valeur figée arbitraire pour le test
  };

  // getSalaryMontantBrut DOIT retourner le snapshot, pas recalculer.
  assert.equal(getSalaryMontantBrut(ancienneFiche), 999999);

  // Même si on simule un environnement où la formule "vraie" donnerait autre chose
  // (heures * prime = 9 * 20000 = 180000), on retourne bien le snapshot.
  assert.notEqual(9 * 20000, getSalaryMontantBrut(ancienneFiche));
});

test("getSalaryMontantBrut recalcule si montantBrut absent (cas migration / fiche partielle)", () => {
  // Fallback : si une fiche legacy n'a pas de montantBrut, on recalcule.
  const ficheLegacy = {
    section: "Secondaire",
    vhPrevu: 8,
    cinqSem: 2,
    nonExecute: 1,
    primeHoraire: 20000,
    // pas de montantBrut
  };
  assert.equal(getSalaryMontantBrut(ficheLegacy), (8 + 2 - 1) * 20000);
});


test("findSalaryDuplicate flags same agent / same month / same section as duplicate", () => {
  const existing = [
    { _id: "a1", nom: "Mamadou Diallo", mois: "Octobre", section: "Secondaire" },
    { _id: "a2", nom: "Aissatou Bah", mois: "Octobre", section: "Primaire" },
  ];
  // doublon exact
  assert.equal(
    findSalaryDuplicate({ nom: "Mamadou Diallo", mois: "Octobre", section: "Secondaire" }, existing)?._id,
    "a1",
  );
  // normalisation : accents, casse, suffixe legacy "(prof)"
  assert.equal(
    findSalaryDuplicate({ nom: "  mamadou DIALLO (prof) ", mois: "Octobre", section: "Secondaire" }, existing)?._id,
    "a1",
  );
  // mois différent => pas doublon
  assert.equal(
    findSalaryDuplicate({ nom: "Mamadou Diallo", mois: "Novembre", section: "Secondaire" }, existing),
    null,
  );
  // section différente => pas doublon
  assert.equal(
    findSalaryDuplicate({ nom: "Mamadou Diallo", mois: "Octobre", section: "Primaire" }, existing),
    null,
  );
  // édition de la fiche elle-même => excludeId la laisse passer
  assert.equal(
    findSalaryDuplicate({ _id: "a1", nom: "Mamadou Diallo", mois: "Octobre", section: "Secondaire" }, existing, { excludeId: "a1" }),
    null,
  );
});

test("groupSalariesByPersonMonth merges multi-function payslips per person/month", () => {
  const sal = [
    { _id: "s1", nom: "Mamadou Diallo", mois: "Octobre", section: "Secondaire", vhPrevu: 8, cinqSem: 0, nonExecute: 0, primeHoraire: 20000, bon: 0, revision: 0 },
    { _id: "s2", nom: "mamadou diallo (prof)", mois: "Octobre", section: "Personnel", montantForfait: 500000, bon: 0, revision: 0 },
    { _id: "s3", nom: "Aissatou Bah", mois: "Octobre", section: "Primaire", montantForfait: 800000, bon: 0, revision: 0 },
    { _id: "s4", nom: "Mamadou Diallo", mois: "Novembre", section: "Secondaire", vhPrevu: 10, cinqSem: 0, nonExecute: 0, primeHoraire: 20000, bon: 0, revision: 0 },
  ];
  const groups = groupSalariesByPersonMonth(sal);
  // 3 groupes : (Mamadou,Oct), (Aissatou,Oct), (Mamadou,Nov)
  assert.equal(groups.length, 3);
  const mamOct = groups.find((g) => g.mois === "Octobre" && g.nom.toLowerCase().includes("mamadou"));
  assert.ok(mamOct);
  assert.equal(mamOct.parts.length, 2);
  assert.deepEqual(mamOct.sections.sort(), ["Personnel", "Secondaire"]);
  assert.equal(mamOct.totalMontant, 8 * 20000 + 500000); // 660000
  assert.equal(mamOct.totalNet, 660000);
  const mamNov = groups.find((g) => g.mois === "Novembre");
  assert.equal(mamNov.parts.length, 1);
  assert.equal(mamNov.totalNet, 200000);
});

test("findExistingSalaryDuplicates regroupe les fiches partageant nom+mois+section (accents/casse/suffixes neutralises)", () => {
  const existing = [
    { _id: "a", nom: "Mamadou Diallo",       mois: "Octobre", section: "Primaire" },
    { _id: "b", nom: "  mamadou DIALLO ",     mois: "Octobre", section: "Primaire" },
    { _id: "c", nom: "Mamadou Diallo (prof)", mois: "Octobre", section: "Primaire" },
    // Pas un doublon : section differente
    { _id: "d", nom: "Mamadou Diallo",       mois: "Octobre", section: "Secondaire" },
    // Pas un doublon : autre personne
    { _id: "e", nom: "Aissatou Sow",         mois: "Octobre", section: "Primaire" },
    // Pas un doublon : autre mois
    { _id: "f", nom: "Mamadou Diallo",       mois: "Novembre", section: "Primaire" },
  ];
  const groups = findExistingSalaryDuplicates(existing);
  assert.equal(groups.size, 1, "un seul groupe de doublons attendu");
  const [group] = [...groups.values()];
  assert.equal(group.length, 3);
  assert.deepEqual(group.map((s) => s._id).sort(), ["a", "b", "c"]);
});

test("findExistingSalaryDuplicates ignore les fiches incompletes (nom/mois/section absent)", () => {
  const groups = findExistingSalaryDuplicates([
    { _id: "x", nom: "",      mois: "Octobre", section: "Primaire" },
    { _id: "y", nom: "Toto",  mois: "",        section: "Primaire" },
    { _id: "z", nom: "Toto",  mois: "Octobre", section: "" },
  ]);
  assert.equal(groups.size, 0);
});

test("pickBestSalaryFromGroup prefere la fiche avec saisie manuelle (bon ou revision > 0)", () => {
  const a = { _id: "a", nom: "X", bon: 0,     revision: 0,     updatedAt: 100 };
  const b = { _id: "b", nom: "X", bon: 5000,  revision: 0,     updatedAt: 50 };
  const c = { _id: "c", nom: "X", bon: 0,     revision: 0,     updatedAt: 200 };
  // b a saisie manuelle, meme s'il est plus ancien → gagne
  assert.equal(pickBestSalaryFromGroup([a, b, c])?._id, "b");
});

test("pickBestSalaryFromGroup prend la plus recente quand aucune fiche n'a de saisie manuelle", () => {
  const a = { _id: "a", nom: "X", bon: 0, revision: 0, updatedAt: 100 };
  const b = { _id: "b", nom: "X", bon: 0, revision: 0, updatedAt: 300 };
  const c = { _id: "c", nom: "X", bon: 0, revision: 0, updatedAt: 200 };
  assert.equal(pickBestSalaryFromGroup([a, b, c])?._id, "b");
});

test("pickBestSalaryFromGroup retombe sur createdAt si updatedAt absent", () => {
  const a = { _id: "a", nom: "X", createdAt: 100 };
  const b = { _id: "b", nom: "X", createdAt: 300 };
  assert.equal(pickBestSalaryFromGroup([a, b])?._id, "b");
});

test("pickBestSalaryFromGroup retourne null/single sans erreur", () => {
  assert.equal(pickBestSalaryFromGroup([]), null);
  const solo = { _id: "solo", nom: "X" };
  assert.equal(pickBestSalaryFromGroup([solo]), solo);
});

test("pickBestSalaryFromGroup tranche par revision quand bon=0", () => {
  const a = { _id: "a", nom: "X", bon: 0, revision: 0,    updatedAt: 100 };
  const b = { _id: "b", nom: "X", bon: 0, revision: 2000, updatedAt: 50 };
  assert.equal(pickBestSalaryFromGroup([a, b])?._id, "b");
});

test("sumBonsForSalary filtre par (nom normalise, mois, section) — pas de bon cross-section", () => {
  const fiche = { nom: "Mamadou DIALLO", mois: "Octobre", section: "Secondaire" };
  const bons = [
    { _id: "1", nom: "Mamadou Diallo",      mois: "Octobre",  section: "Secondaire", montant: 50000 },
    { _id: "2", nom: "mamadou DIALLO",      mois: "Octobre",  section: "Secondaire", montant: 20000 },
    // Bon enregistré pour le même agent en Personnel — ne doit PAS s'appliquer
    { _id: "3", nom: "Mamadou Diallo",      mois: "Octobre",  section: "Personnel",  montant: 99999 },
    // Bon enregistré pour un autre mois — ignoré
    { _id: "4", nom: "Mamadou Diallo",      mois: "Novembre", section: "Secondaire", montant: 77777 },
    // Bon enregistré pour un autre prof — ignoré
    { _id: "5", nom: "Aissatou Sow",        mois: "Octobre",  section: "Secondaire", montant: 11111 },
  ];
  assert.equal(sumBonsForSalary(fiche, bons), 70000);
});

test("sumBonsForSalary neutralise les suffixes legacy '(prof)'", () => {
  const fiche = { nom: "Mamadou Diallo (prof)", mois: "Octobre", section: "Primaire" };
  const bons = [
    { nom: "Mamadou Diallo", mois: "Octobre", section: "Primaire", montant: 30000 },
  ];
  assert.equal(sumBonsForSalary(fiche, bons), 30000);
});

test("sumBonsForSalary retourne 0 si la fiche est incomplete (nom/mois/section absent)", () => {
  assert.equal(sumBonsForSalary({}, [{ nom: "X", mois: "Octobre", section: "Primaire", montant: 1000 }]), 0);
  assert.equal(sumBonsForSalary({ nom: "X" }, []), 0);
});

test("findBonsForSalary retourne les bons exacts d'une fiche pour traçabilité", () => {
  const fiche = { nom: "Aissatou Sow", mois: "Octobre", section: "Primaire" };
  const bons = [
    { _id: "a", nom: "Aissatou Sow", mois: "Octobre", section: "Primaire", montant: 10000 },
    { _id: "b", nom: "Aissatou Sow", mois: "Octobre", section: "Personnel", montant: 99999 },
  ];
  const result = findBonsForSalary(fiche, bons);
  assert.equal(result.length, 1);
  assert.equal(result[0]._id, "a");
});
