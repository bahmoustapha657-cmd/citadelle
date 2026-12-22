import assert from "node:assert/strict";
import test from "node:test";
import { SECTIONS_ECOLE } from "../src/constants.js";
import { resolveCollection } from "../src/backend/collection-map.js";
import { matieresPourAnnee, schoolInfoPourAnnee } from "../src/reglages-annee.js";
import {
  GROUPES_PERIODICITE, anneesAFiger, bilanMigration, choixParDefaut, ciblesPossibles, cleOrpheline,
  detecterPeriodesOrphelines, figerPeriodicite, groupeDeSection, groupesARevoir, periodesParGroupe,
  planifierAppreciations, planifierMigration, proposerRangement, rangementComplet, reunirOrphelines,
  texteFusionne, tranchePeriode,
} from "../src/components/migration-periodes/migration-periodes-utils.js";

const ANNEE = "2025-2026";
const note = (section, periode, annee = ANNEE) => ({ section, periode, annee });

// Convention guinéenne typique : primaire au trimestre, secondaire au semestre.
const ECOLE = { periodicitePrimaire: "trimestre", periodiciteSecondaire: "semestre" };

// ── Périodicité par groupe ──────────────────────────────────────────────────

test("chaque section scolaire appartient à exactement un groupe de périodicité", () => {
  const sections = GROUPES_PERIODICITE.flatMap((g) => g.sections);
  assert.deepEqual([...sections].sort(), [...SECTIONS_ECOLE].sort());
  assert.equal(groupeDeSection("college"), "secondaire");
  assert.equal(groupeDeSection("lycee"), "secondaire");
  assert.equal(groupeDeSection("primaire"), "primaire");
  assert.equal(groupeDeSection("prescolaire"), "prescolaire");
  assert.equal(groupeDeSection("inconnue"), null);
  assert.equal(groupeDeSection(undefined), null);
});

test("les collections d'un groupe visent la table notes, sur les sections du groupe", () => {
  for (const g of GROUPES_PERIODICITE) {
    const resolues = g.collections.map((nom) => resolveCollection(nom));
    assert.ok(resolues.every((r) => r?.table === "notes"), g.groupe);
    assert.deepEqual(resolues.map((r) => r.section).sort(), [...g.sections].sort(), g.groupe);
  }
});

test("les appréciations d'un groupe visent la table appreciations, section par section", () => {
  for (const g of GROUPES_PERIODICITE) {
    const resolues = g.collectionsAppreciations.map((nom) => resolveCollection(nom));
    assert.ok(resolues.every((r) => r?.table === "appreciations"), g.groupe);
    // Même ordre que `sections` : la collection d'une appréciation se déduit de sa section.
    assert.deepEqual(resolues.map((r) => r.section), g.sections, g.groupe);
  }
});

test("periodesParGroupe : un réglage par groupe, maternelle repliée sur le primaire", () => {
  assert.deepEqual(periodesParGroupe(ECOLE), {
    prescolaire: ["T1", "T2", "T3"],
    primaire: ["T1", "T2", "T3"],
    secondaire: ["S1", "S2"],
  });
  // Sans réglage propre, la maternelle suit le PRIMAIRE, jamais le secondaire.
  const inverse = periodesParGroupe({ periodicitePrimaire: "semestre", periodiciteSecondaire: "trimestre" });
  assert.deepEqual(inverse.prescolaire, ["S1", "S2"]);
});

test("periodesParGroupe : le réglage propre de la maternelle prime", () => {
  const p = periodesParGroupe({ ...ECOLE, periodicitePrescolaire: "mensuel" }, ["Oct", "Nov", "Déc"]);
  assert.deepEqual(p.prescolaire, ["Oct", "Nov", "Déc"]);
  assert.deepEqual(p.primaire, ["T1", "T2", "T3"]);
});

// ── Détection ───────────────────────────────────────────────────────────────

// LE cas qui impose de raisonner par section : T1 n'existe plus au secondaire
// (passé au semestre) mais reste la période courante du primaire.
test("T1 orpheline au secondaire, valide au primaire : seul le secondaire est signalé", () => {
  const notes = [
    note("primaire", "T1"), note("primaire", "T2"),
    note("college", "T1"), note("lycee", "T1"), note("college", "S1"),
  ];
  assert.deepEqual(detecterPeriodesOrphelines(notes, periodesParGroupe(ECOLE)), [
    { groupe: "secondaire", periode: "T1", count: 2, annees: [ANNEE] },
  ]);
});

test("la maternelle est mesurée à SA périodicité", () => {
  const periodes = periodesParGroupe({ ...ECOLE, periodicitePrescolaire: "semestre" });
  const notes = [note("prescolaire", "T1"), note("prescolaire", "S1"), note("primaire", "T1")];
  assert.deepEqual(detecterPeriodesOrphelines(notes, periodes), [
    { groupe: "prescolaire", periode: "T1", count: 1, annees: [ANNEE] },
  ]);
});

// Régression du 2026-08-15 : tant que la maternelle héritait du secondaire,
// ses notes trimestrielles (783 à La Citadelle) passaient pour orphelines.
test("maternelle sans réglage, primaire au trimestre : ses trimestres sont valides", () => {
  const notes = [note("prescolaire", "T1"), note("prescolaire", "T3")];
  assert.deepEqual(detecterPeriodesOrphelines(notes, periodesParGroupe(ECOLE)), []);
});

test("une même période orpheline dans deux groupes donne deux entrées distinctes", () => {
  const periodes = periodesParGroupe({ ...ECOLE, periodicitePrescolaire: "semestre" });
  const notes = [note("prescolaire", "T2"), note("college", "T2"), note("lycee", "T2"), note("primaire", "T2")];
  const orphelines = detecterPeriodesOrphelines(notes, periodes);
  assert.deepEqual(orphelines.map((o) => [o.groupe, o.periode, o.count]), [
    ["prescolaire", "T2", 1],
    ["secondaire", "T2", 2],
  ]);
  assert.notEqual(cleOrpheline(orphelines[0]), cleOrpheline(orphelines[1]));
});

test("toutes les années sont comptées et listées, sans doublon", () => {
  const notes = [
    note("college", "T3", "2025-2026"), note("college", "T3", "2024-2025"),
    note("lycee", "T3", "2025-2026"), { section: "college", periode: "T3" },
  ];
  const [orpheline] = detecterPeriodesOrphelines(notes, periodesParGroupe(ECOLE));
  assert.equal(orpheline.count, 4);
  assert.deepEqual(orpheline.annees, ["2024-2025", "2025-2026"]);
});

test("ordre stable : groupe, puis trimestres, semestres, mois, le reste en dernier", () => {
  const periodes = periodesParGroupe({
    periodicitePrescolaire: "semestre", periodicitePrimaire: "semestre", periodiciteSecondaire: "semestre",
  });
  const notes = [
    note("college", "Zzz"), note("college", "T3"), note("lycee", "T1"), note("primaire", "T2"),
    note("prescolaire", "Oct"), note("prescolaire", "T1"),
  ];
  assert.deepEqual(detecterPeriodesOrphelines(notes, periodes).map(cleOrpheline), [
    "prescolaire/T1", "prescolaire/Oct", "primaire/T2", "secondaire/T1", "secondaire/T3", "secondaire/Zzz",
  ]);
});

test("jamais orpheline : sans période, section inconnue, ou périodicité du groupe inconnue", () => {
  const notes = [
    note("college", ""), note("college", undefined), { periode: "T1" }, note("inconnue", "T1"), null,
  ];
  assert.deepEqual(detecterPeriodesOrphelines(notes, periodesParGroupe(ECOLE)), []);
  // Sans référence, on ne juge pas — et on ne propose surtout pas de supprimer.
  assert.deepEqual(detecterPeriodesOrphelines([note("college", "T1")], { primaire: ["T1"] }), []);
  assert.deepEqual(detecterPeriodesOrphelines([note("college", "T1")], { secondaire: [] }), []);
  assert.deepEqual(detecterPeriodesOrphelines(undefined, periodesParGroupe(ECOLE)), []);
});

// ── Où va une ancienne période ──────────────────────────────────────────────

const MOIS = ["Oct", "Nov", "Déc", "Jan", "Fév", "Mar", "Avr", "Mai", "Jun"];
const TRIMESTRES = ["T1", "T2", "T3"];
const SEMESTRES = ["S1", "S2"];

test("trimestre → semestre : T1 et T3 évidents, T2 à cheval", () => {
  assert.deepEqual(ciblesPossibles("T1", SEMESTRES, MOIS), ["S1"]);
  assert.deepEqual(ciblesPossibles("T3", SEMESTRES, MOIS), ["S2"]);
  assert.deepEqual(ciblesPossibles("T2", SEMESTRES, MOIS), ["S1", "S2"]);
});

test("semestre → trimestre : chaque semestre est à cheval sur le 2e trimestre", () => {
  assert.deepEqual(ciblesPossibles("S1", TRIMESTRES, MOIS), ["T1", "T2"]);
  assert.deepEqual(ciblesPossibles("S2", TRIMESTRES, MOIS), ["T2", "T3"]);
});

test("mois → trimestre ou semestre : chaque mois dans le sien, le 5e mois à cheval", () => {
  assert.deepEqual(ciblesPossibles("Oct", TRIMESTRES, MOIS), ["T1"]);
  assert.deepEqual(ciblesPossibles("Jan", TRIMESTRES, MOIS), ["T2"]);
  assert.deepEqual(ciblesPossibles("Jun", TRIMESTRES, MOIS), ["T3"]);
  assert.deepEqual(ciblesPossibles("Jan", SEMESTRES, MOIS), ["S1"]);
  assert.deepEqual(ciblesPossibles("Mar", SEMESTRES, MOIS), ["S2"]);
  assert.deepEqual(ciblesPossibles("Fév", SEMESTRES, MOIS), ["S1", "S2"]);
});

test("trimestre → mois : les trois mois du trimestre", () => {
  assert.deepEqual(ciblesPossibles("T2", MOIS, MOIS), ["Jan", "Fév", "Mar"]);
});

test("le mois de rentrée décale les mois, pas les trimestres", () => {
  const depuisSeptembre = ["Sep", "Oct", "Nov", "Déc", "Jan", "Fév", "Mar", "Avr", "Mai"];
  assert.deepEqual(ciblesPossibles("Déc", TRIMESTRES, depuisSeptembre), ["T2"]);
  assert.deepEqual(ciblesPossibles("Déc", TRIMESTRES, MOIS), ["T1"]);
});

test("période inconnue ou mois hors de l'année : toutes les périodes sont possibles", () => {
  assert.deepEqual(ciblesPossibles("Zzz", SEMESTRES, MOIS), ["S1", "S2"]);
  assert.deepEqual(ciblesPossibles("Jul", TRIMESTRES, MOIS), TRIMESTRES);
  assert.equal(tranchePeriode("T4", MOIS), null);
  assert.deepEqual(ciblesPossibles("T1", undefined, MOIS), []);
});

test("propositions : évidentes rangées d'office, à cheval laissées sans réponse", () => {
  const orphelines = [
    { groupe: "secondaire", periode: "T1", count: 5, annees: [ANNEE] },
    { groupe: "secondaire", periode: "T2", count: 4, annees: [ANNEE] },
    { groupe: "secondaire", periode: "T3", count: 3, annees: [ANNEE] },
  ];
  const propositions = proposerRangement(orphelines, periodesParGroupe(ECOLE, MOIS), MOIS);
  assert.deepEqual(propositions.map((p) => [p.periode, p.options, p.evidente]), [
    ["T1", ["S1"], true], ["T2", ["S1", "S2"], false], ["T3", ["S2"], true],
  ]);
  // Jamais tout dans la 1re période : T2 attend la réponse de la direction.
  const choix = choixParDefaut(propositions);
  assert.deepEqual(choix, { "secondaire/T1": "S1", "secondaire/T3": "S2" });
  assert.equal(rangementComplet(propositions, choix), false);
  assert.equal(rangementComplet(propositions, { ...choix, "secondaire/T2": "S2" }), true);
  // Une réponse hors des options proposées ne compte pas.
  assert.equal(rangementComplet(propositions, { ...choix, "secondaire/T2": "T1" }), false);
});

// ── Quand ranger, et quelles années figer ───────────────────────────────────

test("groupes à revoir : ceux dont la liste de périodes change", () => {
  const avant = periodesParGroupe({ periodicitePrimaire: "trimestre", periodiciteSecondaire: "trimestre" }, MOIS);
  assert.deepEqual(groupesARevoir(avant, periodesParGroupe(ECOLE, MOIS)), ["secondaire"]);
  assert.deepEqual(groupesARevoir(avant, avant), []);
  // Le préscolaire suit le primaire : passer le primaire au semestre touche les deux.
  const primaireSemestre = periodesParGroupe({ periodicitePrimaire: "semestre", periodiciteSecondaire: "trimestre" }, MOIS);
  assert.deepEqual(groupesARevoir(avant, primaireSemestre), ["prescolaire", "primaire"]);
  // Au mois, un autre mois de rentrée change les codes de mois.
  const mensuel = { periodicitePrimaire: "mensuel", periodiciteSecondaire: "trimestre" };
  const septembre = ["Sep", ...MOIS.slice(0, 8)];
  assert.deepEqual(groupesARevoir(periodesParGroupe(mensuel, MOIS), periodesParGroupe(mensuel, septembre)), ["prescolaire", "primaire"]);
});

test("années à figer : antérieures, sans réglages figés, sans doublon", () => {
  const figees = { "2023-2024": { ecole: { periodiciteSecondaire: "trimestre" } } };
  assert.deepEqual(
    anneesAFiger(["2024-2025", "2023-2024", "2026-2027", "2024-2025", "2025-2026", "", undefined], "2026-2027", figees),
    ["2024-2025", "2025-2026"],
  );
  assert.deepEqual(anneesAFiger(["2025-2026"], "", {}), []);
  assert.deepEqual(anneesAFiger(undefined, "2026-2027"), []);
});

test("figer : la périodicité effective d'avant, sans toucher aux années déjà figées", () => {
  const maintenant = new Date("2026-11-25T10:00:00Z");
  const existante = { figesLe: "2025-07-01T00:00:00.000Z", ecole: { periodiciteSecondaire: "semestre" }, matieres: {} };
  const avant = {
    periodicite: "trimestre", periodicitePrimaire: "trimestre", periodiciteSecondaire: "trimestre",
    reglagesAnnees: { "2023-2024": existante },
  };
  const suite = figerPeriodicite(avant, ["2023-2024", "2025-2026"], maintenant);
  assert.equal(suite["2023-2024"], existante);
  assert.deepEqual(suite["2025-2026"], {
    figesLe: "2026-11-25T10:00:00.000Z",
    // Maternelle sans réglage propre : celui du primaire, écrit en clair.
    ecole: { periodicite: "trimestre", periodicitePrescolaire: "trimestre", periodicitePrimaire: "trimestre", periodiciteSecondaire: "trimestre" },
  });
  // L'année passée se relit bien avec SA périodicité, matières du jour.
  const vue = schoolInfoPourAnnee({ anneeScolaire: "2026-2027", periodiciteSecondaire: "semestre", reglagesAnnees: suite }, "2025-2026");
  assert.deepEqual(periodesParGroupe(vue, MOIS).secondaire, TRIMESTRES);
  assert.deepEqual(matieresPourAnnee([{ nom: "Maths" }], vue, "2025-2026", "college"), [{ nom: "Maths" }]);
  assert.equal(figerPeriodicite(avant, []), undefined);
});

// ── Plan d'écriture ─────────────────────────────────────────────────────────

test("plan : une écriture par (groupe, période), sur les seules collections du groupe, pour l'année seulement", () => {
  const orphelines = [
    { groupe: "secondaire", periode: "T1", count: 5, annees: [ANNEE] },
    { groupe: "secondaire", periode: "T3", count: 2, annees: [ANNEE] },
    { groupe: "prescolaire", periode: "S2", count: 4, annees: [ANNEE] },
  ];
  const mapping = { "secondaire/T1": "S1", "secondaire/T3": "S2", "prescolaire/S2": "T3" };
  assert.deepEqual(planifierMigration(orphelines, mapping, periodesParGroupe(ECOLE), ANNEE), [
    { groupe: "secondaire", periode: "T1", cible: "S1", collections: ["notesCollege", "notesLycee"], annee: ANNEE, attendu: 5 },
    { groupe: "secondaire", periode: "T3", cible: "S2", collections: ["notesCollege", "notesLycee"], annee: ANNEE, attendu: 2 },
    { groupe: "prescolaire", periode: "S2", cible: "T3", collections: ["notesPrescolaire"], annee: ANNEE, attendu: 4 },
  ]);
});

test("plan : jamais sans année — les années passées ne se réécrivent pas", () => {
  const orphelines = [{ groupe: "secondaire", periode: "T1", count: 1, annees: [] }];
  assert.throws(() => planifierMigration(orphelines, { "secondaire/T1": "S1" }, periodesParGroupe(ECOLE)), /annee/);
});

test("plan : une destination étrangère au groupe est refusée", () => {
  // S1 est valide au secondaire, pas au primaire resté au trimestre : l'y
  // écrire fabriquerait de nouvelles orphelines.
  const orphelines = [{ groupe: "primaire", periode: "Oct", count: 1, annees: [] }];
  assert.throws(
    () => planifierMigration(orphelines, { "primaire/Oct": "S1" }, periodesParGroupe(ECOLE), ANNEE),
    /périodicité de Primaire a changé/,
  );
});

test("plan : une période redevenue valide depuis l'analyse n'est plus rangée", () => {
  // Analyse faite au semestre ; le secondaire est repassé au trimestre,
  // fenêtre ouverte : T1 est de nouveau la période courante.
  const orphelines = [{ groupe: "secondaire", periode: "T1", count: 9, annees: [] }];
  const retour = periodesParGroupe({ periodicitePrimaire: "trimestre", periodiciteSecondaire: "trimestre" });
  assert.throws(() => planifierMigration(orphelines, { "secondaire/T1": "T2" }, retour, ANNEE), /a changé/);
});

test("plan : sans destination choisie, aucune écriture ; clé sans orpheline ignorée", () => {
  const orphelines = [{ groupe: "secondaire", periode: "T1", count: 1, annees: [] }];
  const periodes = periodesParGroupe(ECOLE);
  assert.deepEqual(planifierMigration(orphelines, {}, periodes, ANNEE), []);
  assert.deepEqual(planifierMigration(orphelines, { "secondaire/T1": "", "primaire/T1": "T2" }, periodes, ANNEE), []);
});

// ── Bilan ───────────────────────────────────────────────────────────────────

const ok = (value) => ({ status: "fulfilled", value });
const ko = (message) => ({ status: "rejected", reason: new Error(message) });

test("bilan : comptes réels, lignes ignorées par la RLS signalées", () => {
  const operations = [
    { groupe: "secondaire", periode: "T1", cible: "S1", attendu: 5 },
    { groupe: "secondaire", periode: "T3", cible: "S2", attendu: 2 },
  ];
  // T1 : collège 3 + lycée 2 = les 5 attendues. T3 : 1 seule rangée sur 2.
  assert.deepEqual(bilanMigration(operations, [[ok(3), ok(2)], [ok(1), ok(0)]]), {
    totalMaj: 6, nonTraitees: 1, erreurs: [],
  });
});

test("bilan : une écriture en échec n'efface pas celles qui ont abouti", () => {
  const operations = [{ groupe: "secondaire", periode: "T2", cible: "S1", attendu: 6 }];
  const bilan = bilanMigration(operations, [[ok(4), ko("réseau indisponible")]]);
  assert.equal(bilan.totalMaj, 4);
  assert.deepEqual(bilan.erreurs, ["T2 (secondaire) : réseau indisponible"]);
  // L'écart vient de l'échec, déjà signalé : pas de double compte.
  assert.equal(bilan.nonTraitees, 0);
});

test("bilan : des notes apparues depuis l'analyse ne créent pas d'écart négatif", () => {
  const operations = [{ groupe: "primaire", periode: "S1", cible: "T1", attendu: 2 }];
  assert.deepEqual(bilanMigration(operations, [[ok(3)]]), { totalMaj: 3, nonTraitees: 0, erreurs: [] });
});

// ── Appréciations ───────────────────────────────────────────────────────────

test("orphelines réunies : notes et appréciations par période, période sans note comprise", () => {
  const periodes = periodesParGroupe(ECOLE);
  const notes = detecterPeriodesOrphelines([note("college", "T1"), note("lycee", "T1", "2024-2025")], periodes);
  const appreciations = detecterPeriodesOrphelines([note("college", "T1"), note("college", "T2"), note("lycee", "T2")], periodes);
  assert.deepEqual(reunirOrphelines(notes, appreciations), [
    { groupe: "secondaire", periode: "T1", count: 2, appreciations: 1, annees: ["2024-2025", ANNEE] },
    // Plus aucune note en T2, mais des appréciations : à ranger aussi.
    { groupe: "secondaire", periode: "T2", count: 0, appreciations: 2, annees: [ANNEE] },
  ]);
  assert.deepEqual(reunirOrphelines(notes, [])[0].appreciations, 0);
  assert.deepEqual(reunirOrphelines(), []);
});

const crochets = (periode, texte) => `[${periode}] ${texte}`;

test("texte réuni : une seule appréciation reste telle quelle, plusieurs sont étiquetées par période", () => {
  assert.equal(texteFusionne([{ periode: "T1", texte: " Bon trimestre. " }], null, crochets), "Bon trimestre.");
  assert.equal(
    texteFusionne([{ periode: "T1", texte: "Bon trimestre" }, { periode: "T2", texte: "Des efforts à poursuivre !" }], null, crochets),
    "[T1] Bon trimestre. [T2] Des efforts à poursuivre !",
  );
  // Celle déjà écrite à l'arrivée passe après.
  assert.equal(
    texteFusionne([{ periode: "T1", texte: "Calme" }], { periode: "S1", texte: "Sérieux." }, crochets),
    "[T1] Calme. [S1] Sérieux.",
  );
  // Appréciations vides ignorées.
  assert.equal(texteFusionne([{ periode: "T1", texte: "" }, { periode: "T2", texte: "Sérieux." }], null, crochets), "Sérieux.");
  assert.equal(texteFusionne([{ periode: "T1", texte: "Calme" }], { periode: "S1", texte: null }, crochets), "Calme");
  assert.equal(texteFusionne([{ periode: "T1", texte: "  " }], null, crochets), "");
  assert.equal(texteFusionne([]), "");
  // Libellé par défaut, sans traduction.
  assert.equal(texteFusionne([{ periode: "T1", texte: "A" }, { periode: "T2", texte: "B" }]), "T1 : A. T2 : B.");
});

test("texte réuni : aucun texte écarté parce qu'il ressemble à un autre", () => {
  // « Bien » est contenu dans « Bien mieux » : ce sont deux appréciations.
  assert.equal(
    texteFusionne([{ periode: "T1", texte: "Bien" }, { periode: "T2", texte: "Bien mieux" }], null, crochets),
    "[T1] Bien. [T2] Bien mieux.",
  );
  assert.equal(
    texteFusionne([{ periode: "T1", texte: "Bien." }], { periode: "S1", texte: "Travail : Bien." }, crochets),
    "[T1] Bien. [S1] Travail : Bien.",
  );
  // Même phrase aux deux trimestres : chacun garde la sienne.
  assert.equal(
    texteFusionne([{ periode: "T1", texte: "Bien." }, { periode: "T2", texte: "Bien." }], null, crochets),
    "[T1] Bien. [T2] Bien.",
  );
});

test("texte réuni : rangement repris après une coupure, rien n'est ajouté deux fois", () => {
  const sources = [{ periode: "T1", texte: "Bon début" }, { periode: "T2", texte: "Doit se reprendre." }];
  const reuni = texteFusionne(sources, null, crochets);
  // Le texte réuni est déjà à l'arrivée ; une ligne, ou les deux, sont restées.
  assert.equal(texteFusionne([sources[0]], { periode: "S1", texte: reuni }, crochets), reuni);
  assert.equal(texteFusionne([sources[1]], { periode: "S1", texte: reuni }, crochets), reuni);
  assert.equal(texteFusionne(sources, { periode: "S1", texte: reuni }, crochets), reuni);
  // Même chose quand une appréciation de l'arrivée faisait partie du texte réuni.
  const avecArrivee = texteFusionne(sources, { periode: "S1", texte: "Semestre correct." }, crochets);
  assert.equal(texteFusionne(sources, { periode: "S1", texte: avecArrivee }, crochets), avecArrivee);
  // Un seul texte (l'autre était vide) : gardé sans étiquette, reconnu quand même.
  assert.equal(texteFusionne([sources[1]], { periode: "S1", texte: "Doit se reprendre." }, crochets), "Doit se reprendre.");
  // Un texte vraiment nouveau s'ajoute, l'ancien passage n'est pas répété.
  assert.equal(
    texteFusionne([sources[0], { periode: "T2", texte: "Autre avis." }], { periode: "S1", texte: reuni }, crochets),
    `[T2] Autre avis. [S1] ${reuni}`,
  );
});

const appr = (_id, section, eleveId, periode, texte, annee = ANNEE) => ({ _id, section, eleveId, periode, texte, annee });

test("appréciations : sans conflit, un déplacement en lot par (collection, période)", () => {
  const appreciations = [
    appr("a1", "college", "e1", "T1", "Bien."), appr("a2", "college", "e2", "T1", "Assez bien."),
    appr("a3", "college", "e2", "T3", "Progrès."), appr("a4", "lycee", "e3", "T1", "Très bien."),
    // Effacée : déplacée avec les autres, mais pas annoncée.
    appr("a8", "college", "e6", "T1", ""),
    // Hors champ : autre année, primaire resté au trimestre, période déjà valide.
    appr("a5", "college", "e1", "T1", "Ancienne.", "2024-2025"), appr("a6", "primaire", "e4", "T1", "Bien."),
    appr("a7", "college", "e5", "S2", "Bien."),
  ];
  const mapping = { "secondaire/T1": "S1", "secondaire/T3": "S2" };
  assert.deepEqual(planifierAppreciations(appreciations, mapping, periodesParGroupe(ECOLE), ANNEE), {
    fusions: [],
    deplacements: [
      { collection: "appreciationsCollege", periode: "T1", cible: "S1", annee: ANNEE, attendu: 3, ecrites: 2 },
      { collection: "appreciationsCollege", periode: "T3", cible: "S2", annee: ANNEE, attendu: 1, ecrites: 1 },
      { collection: "appreciationsLycee", periode: "T1", cible: "S1", annee: ANNEE, attendu: 1, ecrites: 1 },
    ],
  });
});

test("appréciations : deux périodes rangées au même endroit pour un élève → une seule, textes réunis", () => {
  const appreciations = [
    appr("a2", "college", "e1", "T2", "Doit se reprendre"), appr("a1", "college", "e1", "T1", "Bon début."),
    appr("a3", "college", "e2", "T2", "Correct."),
  ];
  const mapping = { "secondaire/T1": "S1", "secondaire/T2": "S1" };
  const { fusions, deplacements } = planifierAppreciations(appreciations, mapping, periodesParGroupe(ECOLE), ANNEE);
  // La ligne la plus récente est gardée, le texte suit l'ordre de l'année.
  assert.deepEqual(fusions, [{
    collection: "appreciationsCollege", id: "a2", periode: "T2", cible: "S1",
    texte: "T1 : Bon début. T2 : Doit se reprendre.", supprimer: ["a1"],
    lots: ["appreciationsCollege|T1", "appreciationsCollege|T2"], ecrites: 2,
  }]);
  // L'autre élève n'a qu'une appréciation : simple déplacement.
  assert.deepEqual(deplacements, [
    { collection: "appreciationsCollege", periode: "T2", cible: "S1", annee: ANNEE, attendu: 1, ecrites: 1 },
  ]);
});

test("appréciations : mois rangés dans leur trimestre, réunis dans l'ordre de l'année", () => {
  const ecole = { ...ECOLE, periodiciteSecondaire: "trimestre" };
  const appreciations = [
    appr("a3", "lycee", "e1", "Déc", "Stable."), appr("a1", "lycee", "e1", "Oct", "Timide."), appr("a2", "lycee", "e1", "Nov", "Mieux."),
  ];
  const mapping = { "secondaire/Oct": "T1", "secondaire/Nov": "T1", "secondaire/Déc": "T1" };
  const { fusions } = planifierAppreciations(appreciations, mapping, periodesParGroupe(ecole), ANNEE);
  assert.equal(fusions.length, 1);
  assert.equal(fusions[0].texte, "Oct : Timide. Nov : Mieux. Déc : Stable.");
  assert.deepEqual([fusions[0].id, fusions[0].supprimer], ["a3", ["a1", "a2"]]);
});

test("appréciations : une appréciation déjà écrite à l'arrivée est gardée, l'ancienne passe devant", () => {
  const appreciations = [
    appr("s1", "lycee", "e1", "S1", "Semestre sérieux."), appr("t1", "lycee", "e1", "T1", "Trimestre calme."),
  ];
  const { fusions, deplacements } = planifierAppreciations(
    appreciations, { "secondaire/T1": "S1" }, periodesParGroupe(ECOLE), ANNEE, (p, t) => `${p} — ${t}`,
  );
  assert.deepEqual(fusions, [{
    collection: "appreciationsLycee", id: "s1", periode: "S1", cible: "S1",
    texte: "T1 — Trimestre calme. S1 — Semestre sérieux.", supprimer: ["t1"],
    lots: ["appreciationsLycee|T1"], ecrites: 1,
  }]);
  assert.deepEqual(deplacements, []);
});

test("appréciations : élève passé d'une section à l'autre, l'unicité en base ne connaît pas la section", () => {
  // Collège et lycée partagent le réglage du secondaire : T1 écrit au collège,
  // S1 déjà écrit au lycée. Deux S1 pour le même élève seraient refusés.
  const appreciations = [appr("c1", "college", "e1", "T1", "Bon début."), appr("l1", "lycee", "e1", "S1", "Bonne arrivée.")];
  const { fusions, deplacements } = planifierAppreciations(appreciations, { "secondaire/T1": "S1" }, periodesParGroupe(ECOLE), ANNEE);
  assert.deepEqual(deplacements, []);
  assert.deepEqual(fusions, [{
    collection: "appreciationsLycee", id: "l1", periode: "S1", cible: "S1",
    texte: "T1 : Bon début. S1 : Bonne arrivée.", supprimer: ["c1"],
    lots: ["appreciationsCollege|T1"], ecrites: 1,
  }]);
});

test("appréciations : sans choix ni année, rien ne bouge", () => {
  const appreciations = [appr("a1", "college", "e1", "T2", "Bien.")];
  assert.deepEqual(planifierAppreciations(appreciations, {}, periodesParGroupe(ECOLE), ANNEE), { fusions: [], deplacements: [] });
  // Destination étrangère au groupe : ignorée (planifierMigration l'a déjà refusée).
  assert.deepEqual(
    planifierAppreciations(appreciations, { "secondaire/T2": "T3" }, periodesParGroupe(ECOLE), ANNEE),
    { fusions: [], deplacements: [] },
  );
  assert.throws(() => planifierAppreciations(appreciations, { "secondaire/T2": "S1" }, periodesParGroupe(ECOLE)), /annee/);
});
