// Ajuster la classe et repêcher (demande du 2026-12-29) : calcul de l'aperçu,
// limites, et verrou de la note ajustée dans la grille de l'enseignant.
import test from "node:test";
import assert from "node:assert/strict";
import {
  ajusterClasse, arrondi, candidatsRepechage, estAjustee, bilanAjustement, lireNombre, lirePlafonds, noteAjustee,
  plafondAjustement, preparerClasse, resumeAjustement, zoneParDefaut,
} from "../src/ajustement-notes.js";
import { getGeneralAverage } from "../src/note-utils.js";
import { toRow, transformRow } from "../src/backend/collection-map.js";
import { cellulesAjustees, collectGridNotes, construireGrille } from "../src/components/portail-enseignant/notes-grid.js";
import { categorieDe } from "../src/components/historique/historique-categories.js";

const MATIERES = [{ nom: "Maths", coefficient: 4 }, { nom: "Français", coefficient: 3 }, { nom: "Dessin", coefficient: 1 }];
const matieresForClasse = () => MATIERES;
const CLASSE = "7ème A";
const eleves = ["a", "b", "c", "d"].map((id) => ({ _id: id, nom: id.toUpperCase(), classe: CLASSE }));
let n = 0;
const note = (eleveId, matiere, valeur, plus = {}) => ({ _id: `n${n += 1}`, eleveId, matiere, type: "Composition", periode: "S1", note: valeur, ...plus });
const contexteDe = (notes, plus = {}) => preparerClasse({ eleves, notes, matieresForClasse, classe: CLASSE, section: "college", ...plus });

test("plafond de la Direction : défauts, réglage, valeurs aberrantes, outil fermé", () => {
  assert.deepEqual(lirePlafonds({}), { secondaire: 2, primaire: 1 });
  assert.equal(plafondAjustement({ ajustementNotes: { secondaire: 1.5 } }, "lycee"), 1.5);
  assert.equal(plafondAjustement({ ajustementNotes: { primaire: 0 } }, "prescolaire"), 0);
  assert.deepEqual(lirePlafonds({ ajustementNotes: { secondaire: 99, primaire: "x" } }), { secondaire: 10, primaire: 1 });
  assert.deepEqual(lirePlafonds({ ajustementNotes: { secondaire: -3, primaire: 99 } }), { secondaire: 2, primaire: 5 });
});

test("saisie d'un nombre : virgule ou point, rien d'autre", () => {
  assert.equal(lireNombre("0,5"), 0.5);
  assert.equal(lireNombre(" -1.25 "), -1.25);
  for (const x of ["", "abc", "1.", "1e3", "--1", null]) assert.equal(lireNombre(x), null);
});

test("une note reste dans le barème et sous le plafond, compté depuis la note de l'enseignant", () => {
  const r = { bareme: 20, plafond: 2 };
  assert.equal(noteAjustee({ note: 12 }, 1, r), 13);
  assert.equal(noteAjustee({ note: 19.5 }, 1, r), 20);
  assert.equal(noteAjustee({ note: 0.5 }, -1, r), 0);
  // Déjà +1.5 : il ne reste que 0.5 de marge.
  assert.equal(noteAjustee({ note: 13.5, noteOrigine: 12 }, 1, r), 14);
  // Plafond baissé par la Direction après coup : +1 ne fait jamais descendre,
  // −1 ne fait jamais monter.
  assert.equal(noteAjustee({ note: 14, noteOrigine: 12 }, 1, { bareme: 20, plafond: 1 }), 14);
  assert.equal(noteAjustee({ note: 10, noteOrigine: 12 }, -1, { bareme: 20, plafond: 1 }), 10);
});

test("ajuster la classe : +1 partout, moyennes et nombre d'élèves à la moyenne", () => {
  const notes = [
    note("a", "Maths", 9), note("a", "Français", 9.5),
    note("b", "Maths", 19.5), note("b", "Français", 12),
    note("c", "Maths", 20), note("c", "Français", 5),
  ];
  const r = ajusterClasse(contexteDe(notes), { points: 1, plafond: 2 });
  assert.equal(r.lignes.length, 5);
  assert.equal(r.bloquees, 1); // 20 ne monte plus
  assert.equal(r.limitees, 1); // 19.5 → 20
  assert.deepEqual(r.lignes.map((l) => l.apres), [10, 10.5, 20, 13, 6]);
  assert.equal(r.bilan.evalues, 3); // d n'a aucune note
  assert.equal(r.bilan.admisAvant, 2);
  assert.equal(r.bilan.admisApres, 3);
  assert.equal(r.bilan.passent, 1);
  // Moyenne annoncée = celle que le bulletin calculera.
  const a = r.bilan.eleves.find((x) => x.eleve._id === "a");
  assert.equal(a.apres, getGeneralAverage([note("a", "Maths", 10), note("a", "Français", 10.5)], MATIERES.slice(0, 2), CLASSE, "college"));
});

test("ajuster la classe : une matière, une évaluation, et la baisse signalée", () => {
  const notes = [note("a", "Maths", 10), note("a", "Français", 10), note("a", "Maths", 11, { type: "Devoir" }), note("b", "Maths", 15)];
  const c = contexteDe(notes);
  assert.equal(ajusterClasse(c, { points: 1, plafond: 2, matiere: "Maths" }).lignes.length, 3);
  assert.equal(ajusterClasse(c, { points: 1, plafond: 2, matiere: "Maths", type: "Devoir" }).lignes.length, 1);
  const baisse = ajusterClasse(c, { points: -1, plafond: 2 });
  assert.equal(baisse.bilan.descendent, 1);
  assert.ok(baisse.lignes.every((l) => l.apres === l.avant - 1));
});

test("ajuster la classe : les notes déjà ajustées sont laissées, sauf demande", () => {
  const notes = [note("a", "Maths", 11, { noteOrigine: 10 }), note("b", "Maths", 10)];
  const c = contexteDe(notes);
  const sans = ajusterClasse(c, { points: 1, plafond: 2 });
  assert.equal(sans.dejaAjustees, 1);
  assert.deepEqual(sans.lignes.map((l) => l.eleveId), ["b"]);
  const avec = ajusterClasse(c, { points: 2, plafond: 2, deja: true });
  assert.equal(avec.lignes.find((l) => l.eleveId === "a").apres, 12);
});

test("seuls les élèves présents et les matières du bulletin sont ajustés", () => {
  const classe = [...eleves.slice(0, 2), { ...eleves[2], statut: "Transféré" }];
  const notes = [note("a", "Maths", 10), note("c", "Maths", 9), note("a", "Matière supprimée", 3), note("z", "Maths", 9)];
  const c = contexteDe(notes, { eleves: classe });
  assert.deepEqual(ajusterClasse(c, { points: 1, plafond: 2 }).lignes.map((l) => l.eleveId), ["a"]);
});

test("repêcher : la zone, l'ordre, et la moyenne visée atteinte au plus juste", () => {
  const notes = [
    note("a", "Maths", 9), note("a", "Français", 9.75), // 9.32
    note("b", "Maths", 9.75), note("b", "Français", 10), // 9.86
    note("c", "Maths", 10), note("c", "Français", 10.1), // déjà à la moyenne
    note("d", "Maths", 6), note("d", "Français", 7), // hors zone
  ];
  const c = contexteDe(notes);
  const liste = candidatsRepechage(c, { bas: 9, cible: 10, plafond: 2 });
  assert.deepEqual(liste.map((x) => x.eleve._id), ["b", "a"]);
  for (const { eleve, lignes, points, apres } of liste) {
    // Moyenne annoncée à côté du nom = celle de l'aperçu, une fois coché.
    assert.equal(apres, bilanAjustement(c, lignes).eleves.find((x) => x.eleve._id === eleve._id).apres);
    assert.ok(apres >= 10 - 1e-9 && apres < 10.02, `${eleve._id} : ${apres}`);
    assert.ok(points > 0 && points <= 2);
    // Un centième de moins ne suffirait pas.
    const moins = lignes.map((l) => ({ ...l, apres: arrondi(l.apres - 0.01) }));
    assert.ok(bilanAjustement(c, moins).eleves.find((x) => x.eleve._id === eleve._id).apres < 10);
  }
  // Les autres ne bougent pas.
  const bilan = bilanAjustement(c, liste[0].lignes);
  assert.ok(bilan.eleves.filter((x) => x.eleve._id !== "b").every((x) => x.avant === x.apres));
});

test("repêcher : le plafond peut l'empêcher, et l'écran dit jusqu'où l'élève irait", () => {
  const c = contexteDe([note("a", "Maths", 7), note("a", "Français", 7), note("b", "Maths", 20), note("b", "Français", 1)]);
  const liste = candidatsRepechage(c, { bas: 0, cible: 14, plafond: 2 });
  const a = liste.find((x) => x.eleve._id === "a");
  assert.equal(a.points, null);
  assert.equal(a.atteignable, 9);
  assert.deepEqual(a.lignes, []);
  // Une note au barème ne monte pas : l'autre porte l'effort.
  const b = liste.find((x) => x.eleve._id === "b");
  assert.ok(b.points == null || b.lignes.every((l) => l.apres <= 20));
});

test("primaire : sur 10, zone de 4,5 à 5", () => {
  assert.deepEqual(zoneParDefaut("primaire"), { bas: 4.5, cible: 5 });
  assert.deepEqual(zoneParDefaut("lycee"), { bas: 9, cible: 10 });
  const c = preparerClasse({ eleves: eleves.map((e) => ({ ...e, classe: "3ème Année A" })), notes: [note("a", "Maths", 4.7), note("a", "Français", 4.7)], matieresForClasse, classe: "3ème Année A", section: "primaire" });
  assert.equal(c.bareme, 10);
  const [a] = candidatsRepechage(c, { bas: 4.5, cible: 5, plafond: 1 });
  assert.equal(a.points, 0.3);
});

test("résumé gardé en base : les seuls élèves touchés, au centième", () => {
  const c = contexteDe([note("a", "Maths", 9.333), note("b", "Maths", 12)]);
  const [{ lignes }] = candidatsRepechage(c, { bas: 9, cible: 10, plafond: 2 });
  const resume = resumeAjustement(bilanAjustement(c, lignes), lignes);
  assert.deepEqual(resume.eleves, [{ id: "a", avant: 9.33, apres: 10 }]);
  assert.equal(resume.admisAvant, 1);
  assert.equal(resume.admisApres, 2);
});

test("colonnes : l'origine se lit, et n'est jamais renvoyée par l'application", () => {
  const lue = transformRow("notes", { id: "x", note: "13", note_origine: "12", ajustement_id: "aj" });
  assert.equal(lue.noteOrigine, 12);
  assert.equal(lue.ajustementId, "aj");
  assert.ok(estAjustee(lue));
  assert.ok(estAjustee(transformRow("notes", { id: "x", note: "1", note_origine: "0" }))); // zéro compte
  assert.ok(!estAjustee(transformRow("notes", { id: "x", note: "13", note_origine: null })));
  const { row } = toRow("notes", { ...lue, note: 14 });
  assert.ok(!("note_origine" in row) && !("ajustement_id" in row) && !("extra" in row));
});

test("portail enseignant : la note ajustée est verrouillée, un vieux brouillon ne l'écrase pas", () => {
  const args = {
    classe: CLASSE, type: "Composition", periode: "S1", matiere: "Maths", periodes: ["S1", "S2"], matieres: ["Maths", "Français"],
    eleves, schoolInfo: {}, utilisateur: { section: "college" },
    mesNotes: [note("a", "Maths", 13, { _id: "aj", noteOrigine: 12, annee: "2026-2027" }), note("b", "Maths", 8, { _id: "libre" })],
  };
  assert.deepEqual(Object.keys(cellulesAjustees(args)), ["a"]);
  assert.deepEqual(Object.keys(cellulesAjustees({ ...args, multiPeriode: true })), ["a|S1"]);
  assert.deepEqual(Object.keys(cellulesAjustees({ ...args, multiMatiere: true })), ["a|Maths"]);
  const initiales = construireGrille(args);
  assert.equal(initiales.a, "13");
  const { aSauver } = collectGridNotes({
    gridForm: { type: "Composition", periode: "S1", matiere: "Maths", initiales, notes: { ...initiales, a: "12", b: "9" } },
    mesNotes: args.mesNotes, schoolInfo: {}, utilisateur: args.utilisateur,
  });
  assert.deepEqual(aSauver.map((x) => [x.noteId, x.note]), [["libre", 9]]);
});

test("journal : les trois actions de la base ont leur catégorie", () => {
  for (const action of ["Notes d'une classe ajustées", "Élèves repêchés", "Ajustement de notes annulé"]) {
    assert.equal(categorieDe({ action }), "notes", action);
  }
});
