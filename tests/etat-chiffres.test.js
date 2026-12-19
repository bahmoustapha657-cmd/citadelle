// Chiffres d'une école pour le tableau de bord de l'État (src/etat-chiffres.js).
import test from "node:test";
import assert from "node:assert/strict";
import { NIVEAU_AUTRE, TYPES_DEPART, chiffresEcole } from "../src/etat-chiffres.js";
import { getGeneralAverage } from "../src/note-utils.js";

const ANNEE = "2026-2027";
// École publique : personne n'y paie, aucun « non réinscrit » à écarter.
const ecole = { anneeScolaire: ANNEE, statutEtablissement: "public", periodicite: "trimestre", moisDebut: "Octobre" };
const LE_10_DEC = new Date(2026, 11, 10);
let n = 0;
const eleve = (section, classe, sexe, plus = {}) => ({ _id: `e${++n}`, section, classe, sexe, nom: "NOMSECRET", prenom: "Prénomsecret", matricule: "MATSECRET", statut: "Actif", ...plus });
const note = (e, matiere, valeur, periode = "T1", plus = {}) => ({ _id: `n${++n}`, section: e.section, eleveId: e._id, matiere, note: valeur, periode, type: "Composition", annee: ANNEE, ...plus });
const absence = (e, date, plus = {}) => ({ _id: `a${++n}`, section: e.section, eleveId: e._id, type: "Absence", date, justifie: "Non", ...plus });
const calculer = (donnees, info = ecole) => chiffresEcole({ schoolInfo: info, maintenant: LE_10_DEC, ...donnees });
const niveau = (c, section, nom) => c.sections[section].niveaux.find((x) => x.niveau === nom);

test("effectifs par niveau, filles et garçons, sans les partis", () => {
  const eleves = [
    eleve("primaire", "6ème Année A", "F"), eleve("primaire", "6ème Année B", "M"), eleve("primaire", "6ème Année B", null),
    eleve("primaire", "6ème Année B", "M", { redoublantAnnee: ANNEE }),
    eleve("primaire", "6ème Année A", "F", { statut: "Transféré", dateDepart: "2026-11-03" }),
  ];
  const c = calculer({ eleves, classes: [{ section: "primaire", nom: "6ème Année A" }, { section: "primaire", nom: "6ème Année B" }, { section: "primaire", nom: "5ème Année" }] });
  const six = niveau(c, "primaire", "6ème Année");
  assert.deepEqual([six.total, six.filles, six.garcons, six.classes, six.redoublants], [4, 1, 2, 2, 1]);
  assert.equal(niveau(c, "primaire", "5ème Année").total, 0);
  assert.deepEqual(Object.keys(c.sections), ["primaire"], "une section vide n'apparaît pas");
});

test("rien de personnel dans les chiffres, même un nom glissé dans une classe", () => {
  const eleves = [eleve("primaire", "CP de Mme NOMSECRET", "F", { statut: "Actif" }), eleve("college", "7ème Année", "M"),
    eleve("college", "7ème Année", "F", { statut: "Abandonné", dateDepart: "2026-11-20", motifDepart: "MOTIFSECRET" })];
  const c = calculer({
    eleves,
    enseignants: [{ _id: "p1", section: "college", nom: "NOMSECRET", prenom: "Prof", civilite: "M", contact: "622000000" }],
    matieres: [{ section: "college", nom: "Maths", coefficient: 2 }],
    notes: [note(eleves[1], "Maths", 12)],
    absences: [absence(eleves[1], "2026-11-02", { motif: "MOTIFSECRET" })],
  });
  const texte = JSON.stringify(c);
  for (const interdit of ["SECRET", "Prénomsecret", "Prof", "622000000", "Mme"]) assert.ok(!texte.includes(interdit), interdit);
  assert.equal(niveau(c, "primaire", NIVEAU_AUTRE).total, 1);
  // Aucune chaîne hors des niveaux, périodes et clés connues.
  const chaines = []; const parcourir = (x) => { if (typeof x === "string") chaines.push(x); else if (x && typeof x === "object") Object.values(x).forEach(parcourir); };
  parcourir(c);
  assert.deepEqual([...new Set(chaines)].sort(), ["7ème Année", "T1", NIVEAU_AUTRE].sort());
});

test("résultats d'une période : la moyenne du bulletin, seuil à la moitié du barème", () => {
  const a = eleve("college", "7ème Année", "F"), b = eleve("college", "7ème Année", "M"), sansNote = eleve("college", "7ème Année", "M");
  const p = eleve("primaire", "6ème Année", "F"), q = eleve("primaire", "6ème Année", "F");
  const matieres = [
    { section: "college", nom: "Maths", coefficient: 3 }, { section: "college", nom: "Histoire", coefficient: 1 },
    { section: "college", nom: "Jamais notée", coefficient: 5 }, { section: "primaire", nom: "Calcul", coefficient: 1 },
  ];
  const notes = [note(a, "Maths", 10), note(a, "Histoire", 10), note(b, "Maths", 12), note(p, "Calcul", 5), note(q, "Calcul", 4.9)];
  const c = calculer({ eleves: [a, b, sansNote, p, q], matieres, notes });
  const sept = niveau(c, "college", "7ème Année");
  // b : (12×3 + 0×1) / 4 = 9 — l'histoire notée dans la classe lui compte 0.
  assert.equal(getGeneralAverage([notes[2]], matieres.slice(0, 2), "7ème Année", "college"), 9);
  assert.deepEqual(sept.evalues, { total: 2, filles: 1, garcons: 1 });
  assert.deepEqual(sept.admis, { total: 1, filles: 1, garcons: 0 });
  assert.deepEqual(niveau(c, "primaire", "6ème Année").admis, { total: 1, filles: 1, garcons: 0 });
  assert.deepEqual(c.sections.college.periodes, [{ periode: "T1", evalues: { total: 2, filles: 1, garcons: 1 }, admis: { total: 1, filles: 1, garcons: 0 } }]);
});

test("un trimestre qui commence ne fait pas chuter le taux à ce jour", () => {
  const a = eleve("college", "7ème Année", "F"), b = eleve("college", "7ème Année", "M");
  const matieres = [{ section: "college", nom: "Maths", coefficient: 1 }, { section: "college", nom: "Français", coefficient: 1 }];
  const notes = [note(a, "Maths", 12), note(a, "Français", 12), note(b, "Maths", 11), note(b, "Français", 11), note(a, "Maths", 11, "T2")];
  const c = calculer({ eleves: [a, b], matieres, notes });
  assert.equal(niveau(c, "college", "7ème Année").admis.total, 2);
  assert.deepEqual(c.sections.college.periodes.map((x) => [x.periode, x.evalues.total, x.admis.total]), [["T1", 2, 2], ["T2", 1, 1]]);
});

test("maternelle : des effectifs, jamais de réussite", () => {
  const c = calculer({ eleves: [eleve("prescolaire", "Petite Section", "F")] });
  const ligne = c.sections.prescolaire.niveaux.find((x) => x.total === 1);
  assert.equal(ligne.evalues, undefined);
  assert.equal(c.sections.prescolaire.periodes, undefined);
});

test("absences : des jours par élève, pas des cours ; renvois et absences répétées", () => {
  const a = eleve("college", "7ème Année", "F"), b = eleve("college", "7ème Année", "M"), parti = eleve("college", "7ème Année", "M", { statut: "Exclu", dateDepart: "2026-11-30" });
  const absences = [
    absence(a, "2026-11-02", { heureDebut: "08:00" }), absence(a, "2026-11-02", { heureDebut: "10:00" }),
    absence(a, "2026-11-03", { justifie: "Oui" }), absence(a, "04/11/2026"), absence(a, "2025-11-03"),
    // Renvoi du vendredi au lundi : trois jours de classe, dimanche exclu.
    absence(b, "2026-11-06", { type: "Renvoi temporaire", dateFin: "2026-11-09" }),
    absence(b, "2026-11-12", { type: "Retard" }), absence(parti, "2026-11-12"),
  ];
  const c = calculer({ eleves: [a, b, parti], absences });
  assert.deepEqual(c.sections.college.absences, { jours: 6, justifies: 1, eleves: 2, repetes: 1, retards: 1, renvois: 1 });
});

test("départs de l'année seulement, par motif et par sexe", () => {
  const c = calculer({ eleves: [
    eleve("lycee", "11ème Année SM", "F", { statut: "Abandonné", dateDepart: "2026-12-01" }),
    eleve("lycee", "11ème Année SM", "M", { statut: "Abandonné", dateDepart: "2026-05-01" }),
    eleve("lycee", "11ème Année SM", "M", { statut: "Transféré", dateDepart: "15/10/2026" }),
  ] });
  assert.deepEqual(Object.keys(c.sections.lycee.departs), TYPES_DEPART);
  assert.deepEqual(c.sections.lycee.departs.abandons, { total: 1, filles: 1, garcons: 0 });
  assert.equal(c.sections.lycee.departs.transferts.total, 1);
});

test("enseignants : une personne des deux cycles comptée une fois dans l'école", () => {
  const c = calculer({ enseignants: [
    { _id: "1", section: "college", nom: "Exemple", prenom: "Un" }, { _id: "2", section: "lycee", nom: "EXEMPLE ", prenom: "un", civilite: "Mme" },
    { _id: "3", section: "lycee", nom: "Exemple", prenom: "Deux", civilite: "M" },
  ] });
  assert.deepEqual(c.enseignants, { total: 2, femmes: 1, hommes: 1 });
  assert.equal(c.sections.college.enseignants.total, 1);
  assert.equal(c.sections.lycee.enseignants.total, 2);
});

test("section fermée et non réinscrits écartés : hors des chiffres, comme à l'écran", () => {
  const privee = { ...ecole, statutEtablissement: "prive", sectionsActives: ["primaire"] };
  const eleves = [eleve("primaire", "1ère Année", "F", { inscriptionPayee: true, typeInscription: "reinscription" }),
    eleve("primaire", "1ère Année", "M"), eleve("college", "7ème Année", "M", { inscriptionPayee: true })];
  const c = calculer({ eleves }, privee);
  assert.deepEqual(Object.keys(c.sections), ["primaire"]);
  assert.equal(niveau(c, "primaire", "1ère Année").total, 1);
});

test("aucune donnée : un objet vide, pas une erreur", () => {
  assert.deepEqual(chiffresEcole(), { version: 1, sections: {}, enseignants: { total: 0, femmes: 0, hommes: 0 } });
});
