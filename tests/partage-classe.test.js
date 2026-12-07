// Partage d'une classe sans maître entre deux maîtresses (maternelle) et
// interdiction de partager une matière au secondaire. Noms fictifs.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ficheDuTitulaire, titulaireDeClasse, memeTitulaireDesDeux,
  matiereDeBase, professeursDeLaMatiere, creneauxARemplacer,
} from "../src/components/ecole/edt/edt-titulaire.js";
import { getOccupiedTeachers } from "../src/components/ecole/edt/cellule-data.js";
import {
  designation, titulaireActuel, fichesALiberer, ficheLiberee, nomSuggere, planPartage, creneauxDeLAutre,
} from "../src/components/ecole/classes-tab/partage-classe.js";
import { saveClasseAction, saveEnseignantAction, partagerClasseAction } from "../src/components/ecole/ecole-saves.js";
import { classesDuPerimetre } from "../src/backend/perimetre-enseignant.js";

const PS = { _id: "f-ps", prenom: "Maîtresse", nom: "Petite", classeTitle: "Petite Section A" };
const GS = { _id: "f-gs", prenom: "Maîtresse", nom: "Grande", classeTitle: "Grande Section A" };
const MS = { _id: "f-ms", prenom: "Fiche", nom: "Moyenne", classeTitle: "Moyenne Section A" };
const ens = [PS, GS, MS];
const classes = [
  { _id: "c-ps", nom: "Petite Section A" },
  { _id: "c-ms", nom: "Moyenne Section A", enseignant: "" },
  { _id: "c-gs", nom: "Grande Section A" },
];

// ── Titulaire d'une classe ──────────────────────────────────────────────────

test("le titulaire désigné sur la fiche de classe prime sur la « Classe titulaire » d'une fiche", () => {
  assert.equal(ficheDuTitulaire("Moyenne Section A", ens, classes), MS);
  const designee = classes.map((c) => (c._id === "c-ms" ? { ...c, enseignantId: "f-ps" } : c));
  assert.equal(ficheDuTitulaire("moyenne  section a", ens, designee), PS);
  assert.equal(titulaireDeClasse("Moyenne Section A", ens, designee), "Maîtresse Petite");
  // Désignation vers une fiche supprimée : retour à la fiche qui porte la classe.
  const orpheline = classes.map((c) => (c._id === "c-ms" ? { ...c, enseignantId: "disparue" } : c));
  assert.equal(ficheDuTitulaire("Moyenne Section A", ens, orpheline), MS);
  assert.equal(ficheDuTitulaire("", ens, classes), null);
});

test("titulaire actuel : à défaut de fiche, le nom tapé sur la classe s'il correspond à une fiche", () => {
  const sansFiche = [PS, GS];
  const tapee = [{ _id: "c-ms", nom: "Moyenne Section A", enseignant: "maîtresse grande" }];
  assert.equal(titulaireActuel("Moyenne Section A", sansFiche, tapee), GS);
  assert.equal(titulaireActuel("Moyenne Section A", sansFiche, [{ nom: "Moyenne Section A", enseignant: "Inconnue" }]), null);
});

test("enseignantId n'est écrit que pour une SECONDE classe (la sienne passe par sa fiche)", () => {
  assert.deepEqual(designation(PS, "Moyenne Section A"), { enseignantId: "f-ps", enseignant: "Maîtresse Petite" });
  assert.deepEqual(designation(PS, "petite section a"), { enseignantId: null, enseignant: "Maîtresse Petite" });
  assert.deepEqual(designation(null, "Moyenne Section A"), { enseignantId: null, enseignant: "" });
});

test("un titulaire par classe : la fiche qui portait la classe la perd", () => {
  assert.deepEqual(fichesALiberer("Moyenne Section A", "f-ps", ens), [MS]);
  assert.deepEqual(fichesALiberer("Moyenne Section A", "f-ms", ens), []);
  assert.deepEqual(fichesALiberer("Moyenne Section A", "", ens), []);
  assert.equal(ficheLiberee(MS, "Moyenne Section A").classeTitle, "");
  assert.equal(ficheLiberee({ ...MS, classeTitre: "Moyenne Section A" }, "Moyenne Section A").classeTitre, "");
  assert.equal(ficheLiberee(PS, "Moyenne Section A").classeTitle, "Petite Section A");
});

// ── Partage des élèves ──────────────────────────────────────────────────────

const eleves = [
  { _id: "e1", classe: "Moyenne Section A" },
  { _id: "e2", classe: "Moyenne Section A" },
  { _id: "e3", classe: "Moyenne Section A" },
  { _id: "e9", classe: "Petite Section A" },
];

test("nom proposé pour la classe qui reçoit des élèves : première lettre libre", () => {
  assert.equal(nomSuggere("Moyenne Section A", classes), "Moyenne Section B");
  assert.equal(nomSuggere("Moyenne Section A", [...classes, { nom: "Moyenne Section B" }]), "Moyenne Section C");
  assert.equal(nomSuggere("Moyenne Section", classes), "Moyenne Section B");
  assert.equal(nomSuggere("", classes), "");
});

test("partage vers une nouvelle classe : créée avec sa maîtresse, élèves cochés déplacés", () => {
  const plan = planPartage({
    source: classes[1], cibleNom: " Moyenne  Section B ", eleveIds: ["e2", "e3", "e9", "inconnu"],
    ficheSourceId: "f-ps", ficheCibleId: "f-gs", ens, classes, eleves,
    matieres: [
      { _id: "m1", nom: "Graphisme", classes: ["Moyenne Section A"] },
      { _id: "m2", nom: "Comptine", classes: [] },
      { _id: "m3", nom: "Peinture", classes: ["Grande Section A"] },
    ],
  });
  assert.equal(plan.erreur, undefined);
  assert.equal(plan.cible, "Moyenne Section B");
  assert.deepEqual(plan.classeACreer, { nom: "Moyenne Section B", effectif: 0, enseignantId: "f-gs", enseignant: "Maîtresse Grande" });
  // MS A passe à la maîtresse de petite section (seconde classe : enseignantId).
  assert.deepEqual(plan.classesAModifier, [{ ...classes[1], enseignantId: "f-ps", enseignant: "Maîtresse Petite" }]);
  // La fiche qui portait MS A la perd ; un élève d'une autre classe ne bouge pas.
  assert.deepEqual(plan.fichesALiberer, [{ ...MS, classeTitle: "" }]);
  assert.deepEqual(plan.eleves, ["e2", "e3"]);
  assert.deepEqual(plan.matieresAModifier, [{ _id: "m1", nom: "Graphisme", classes: ["Moyenne Section A", "Moyenne Section B"] }]);
});

test("partage vers une classe existante : seul le titulaire qui change est réécrit", () => {
  const avecB = [...classes, { _id: "c-msb", nom: "Moyenne Section B", enseignantId: "f-gs" }];
  const plan = planPartage({
    source: avecB[1], cibleNom: "Moyenne Section B", eleveIds: ["e1"],
    ficheSourceId: "f-ms", ficheCibleId: "f-gs", ens, classes: avecB, eleves,
  });
  assert.equal(plan.classeACreer, null);
  assert.deepEqual(plan.classesAModifier, []);
  assert.deepEqual(plan.fichesALiberer, []);
  assert.deepEqual(plan.eleves, ["e1"]);
});

test("partage : les cas sans objet sont refusés", () => {
  const base = { source: classes[1], eleveIds: ["e1"], ens, classes, eleves };
  assert.equal(planPartage({ ...base, cibleNom: "  " }).erreur, "nomVide");
  assert.equal(planPartage({ ...base, cibleNom: "moyenne section a" }).erreur, "memeClasse");
  assert.equal(planPartage({ ...base, cibleNom: "Moyenne Section B", eleveIds: ["e9"] }).erreur, "aucunEleve");
  assert.equal(planPartage({ ...base, cibleNom: "Moyenne Section B", ficheSourceId: "f-ps", ficheCibleId: "f-ps" }).erreur, "memeEnseignant");
  assert.equal(planPartage({ ...base, source: null, cibleNom: "X" }).erreur, "source");
});

test("une maîtresse qui a encore cours dans l'autre classe est signalée", () => {
  const emplois = [
    { classe: "Moyenne Section A", enseignant: "Maîtresse Grande", matiere: "Éveil" },
    { classe: "Moyenne Section A", enseignant: "Maîtresse Grande (Éveil)", matiere: "Éveil" },
    { classe: "Moyenne Section A", enseignant: "", matiere: "Récréation", type: "recreation" },
    { classe: "Grande Section A", enseignant: "Maîtresse Grande", matiere: "Éveil" },
  ];
  assert.equal(creneauxDeLAutre(emplois, "Moyenne Section A", "Maîtresse Grande").length, 2);
  assert.equal(creneauxDeLAutre(emplois, "Moyenne Section A", "").length, 0);
});

test("les écritures du partage : classe créée avant d'y mettre les élèves", async () => {
  const ordre = [];
  const plan = {
    cible: "Moyenne Section B", classeACreer: { nom: "Moyenne Section B" },
    classesAModifier: [{ _id: "c-ms" }], fichesALiberer: [{ _id: "f-ms" }], matieresAModifier: [{ _id: "m1" }], eleves: ["e2", "e3"],
  };
  await partagerClasseAction(plan, {
    ajC: async (c) => ordre.push(["ajC", c.nom]),
    modC: async (c) => ordre.push(["modC", c._id]),
    modEns: async (f) => ordre.push(["modEns", f._id]),
    modMat: async (m) => ordre.push(["modMat", m._id]),
    modChampE: async (id, champs) => ordre.push(["eleve", id, champs.classe]),
  });
  assert.deepEqual(ordre, [
    ["ajC", "Moyenne Section B"], ["modC", "c-ms"], ["modEns", "f-ms"], ["modMat", "m1"],
    ["eleve", "e2", "Moyenne Section B"], ["eleve", "e3", "Moyenne Section B"],
  ]);
});

// ── Enregistrement d'une classe et d'une fiche ─────────────────────────────

const espions = () => {
  const appels = { ajC: [], modC: [], modEns: [], eleves: [] };
  return {
    appels,
    ajC: (c) => appels.ajC.push(c), modC: (c) => appels.modC.push(c),
    modEns: (f) => appels.modEns.push(f), modChampE: (id, ch) => appels.eleves.push([id, ch]),
  };
};

test("classe enregistrée sans toucher au titulaire : nom tapé autrefois gardé, aucune fiche modifiée", () => {
  const e = espions();
  saveClasseAction({ form: { _id: "c-ms", nom: "Moyenne Section A", enseignant: "Nom tapé", salle: "3" }, modal: "edit_c", classes, eleves: [], ens, ...e });
  assert.equal(e.appels.modC[0].enseignant, "Nom tapé");
  assert.equal("enseignantId" in e.appels.modC[0], false);
  assert.equal("titulaireId" in e.appels.modC[0], false);
  assert.deepEqual(e.appels.modEns, []);
});

test("classe confiée à la maîtresse de petite section : lien écrit, l'ancienne fiche libérée", () => {
  const e = espions();
  saveClasseAction({ form: { _id: "c-ms", nom: "Moyenne Section A", titulaireId: "f-ps" }, modal: "edit_c", classes, eleves: [], ens, ...e });
  assert.equal(e.appels.modC[0].enseignantId, "f-ps");
  assert.equal(e.appels.modC[0].enseignant, "Maîtresse Petite");
  assert.deepEqual(e.appels.modEns, [{ ...MS, classeTitle: "" }]);
  // Retirer le titulaire (« Aucun ») : plus de lien ni de nom.
  const e2 = espions();
  saveClasseAction({ form: { _id: "c-ms", nom: "Moyenne Section A", enseignantId: "f-ps", titulaireId: "" }, modal: "edit_c", classes, eleves: [], ens, ...e2 });
  assert.equal(e2.appels.modC[0].enseignantId, null);
  assert.equal(e2.appels.modC[0].enseignant, "");
});

test("fiche qui prend une classe désignée sur sa fiche de classe : la désignation tombe", async () => {
  const modC = [];
  const ok = await saveEnseignantAction({
    form: { _id: "f-ms", prenom: "Fiche", nom: "Moyenne", classeTitle: "Moyenne Section A" }, modal: "edit_ens", ens,
    classes: [{ _id: "c-ms", nom: "Moyenne Section A", enseignant: "Maîtresse Petite", enseignantId: "f-ps" }],
    toast: () => {}, ajEns: async () => {}, modEns: async () => {}, modC: async (c) => modC.push(c),
  });
  assert.equal(ok, true);
  assert.equal(modC[0].enseignantId, null);
  assert.equal(modC[0].enseignant, "Fiche Moyenne");
});

// ── Ce que chaque maîtresse voit (périmètre du portail et de la base) ──────

test("après le partage, chaque maîtresse voit ses deux classes et pas les élèves de l'autre", () => {
  const apres = [
    { _id: "c-ps", nom: "Petite Section A" },
    { _id: "c-ms", nom: "Moyenne Section A", enseignantId: "f-ps" },
    { _id: "c-msb", nom: "Moyenne Section B", enseignantId: "f-gs" },
    { _id: "c-gs", nom: "Grande Section A" },
  ];
  const sources = {
    roster: [PS, GS], classes: apres,
    eleves: ["Petite Section A", "Moyenne Section A", "Moyenne Section B", "Grande Section A"].map((classe, i) => ({ _id: `e${i}`, classe })),
  };
  const compte = (f) => ({ nom: `${f.prenom} ${f.nom}`, enseignantId: f._id, section: "prescolaire" });
  assert.deepEqual(classesDuPerimetre(compte(PS), sources).sort(), ["Moyenne Section A", "Petite Section A"]);
  assert.deepEqual(classesDuPerimetre(compte(GS), sources).sort(), ["Grande Section A", "Moyenne Section B"]);
});

// ── Emploi du temps ─────────────────────────────────────────────────────────

test("classe multigrade : le titulaire de deux classes n'est pas « occupé » par l'autre", () => {
  const avecMs = classes.map((c) => (c._id === "c-ms" ? { ...c, enseignantId: "f-ps" } : c));
  const sansMs = [PS, GS];
  const enPs = { _id: "s1", classe: "Petite Section A", enseignant: "Maîtresse Petite", jour: "Lundi", heureDebut: "08:00" };
  const enMs = { classe: "Moyenne Section A", enseignant: "Maîtresse Petite" };
  assert.equal(memeTitulaireDesDeux(enMs, enPs, sansMs, avecMs), true);
  // Pas titulaire de la classe en cours : vrai conflit.
  assert.equal(memeTitulaireDesDeux({ classe: "Grande Section A", enseignant: "Maîtresse Petite" }, enPs, sansMs, avecMs), false);
  assert.equal(memeTitulaireDesDeux({ ...enMs, enseignant: "Maîtresse Grande" }, enPs, sansMs, avecMs), false);
  const cellule = { jour: "Lundi", heureDebut: "08:00" };
  assert.deepEqual(getOccupiedTeachers([enPs], cellule), ["Maîtresse Petite"]);
  const tolere = (x) => memeTitulaireDesDeux({ classe: "Moyenne Section A", enseignant: x.enseignant }, x, sansMs, avecMs);
  assert.deepEqual(getOccupiedTeachers([enPs], cellule, tolere), []);
});

test("secondaire : une matière d'une classe n'a qu'un professeur, numéro final compris", () => {
  assert.equal(matiereDeBase("Physique 2"), "physique");
  assert.equal(matiereDeBase(" PHYSIQUE "), "physique");
  assert.equal(matiereDeBase("Sciences Physiques"), "sciences physiques");
  const emploisClasse = [
    { _id: "a", matiere: "Physique", enseignant: "Prof Un" },
    { _id: "b", matiere: "PHYSIQUE 2", enseignant: "Prof Deux (Physique)" },
    { _id: "c", matiere: "Physique", enseignant: "Prof Un" },
    { _id: "d", matiere: "Chimie", enseignant: "Prof Trois" },
    { _id: "r", matiere: "Physique", enseignant: "", type: "recreation" },
  ];
  assert.deepEqual(professeursDeLaMatiere(emploisClasse, "physique 1"), ["Prof Un", "Prof Deux"]);
  assert.deepEqual(professeursDeLaMatiere(emploisClasse, "Physique", "b"), ["Prof Un"]);
  assert.deepEqual(professeursDeLaMatiere(emploisClasse, ""), []);
  // Confier la matière à « Prof Deux » : les créneaux de « Prof Un » lui passent.
  assert.deepEqual(creneauxARemplacer(emploisClasse, "Physique", "Prof Deux", "b").map((e) => e._id), ["a", "c"]);
  assert.deepEqual(creneauxARemplacer(emploisClasse, "Chimie", "Prof Trois").map((e) => e._id), []);
});
