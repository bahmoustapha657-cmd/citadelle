// Auteur d'une fiche élève : la base ne gardait pas qui l'avait créée, et
// created_at n'est que l'heure d'arrivée au serveur. Chaque nouvelle fiche
// garde désormais son auteur et l'heure du geste sur l'appareil, et
// l'inscription entre au journal.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import {
  ACTION_INSCRIPTION, estCollectionEleves, inscritPar, ligneJournalInscription, marquerCreation, preparerCreation,
} from "../src/inscription-auteur.js";
import { champsFicheModifiee } from "../src/components/comptabilite/enrolment/fiche-modifiable.js";
import { colonnesEcrites, toRow, transformRow } from "../src/backend/collection-map.js";

const AUTEUR = { nom: " Comptable Deux ", compteId: "compte-2" };
const INSTANT = new Date("2026-12-02T09:15:00.000Z");
const fiche = () => ({
  nom: "ELEVE", prenom: "Test", classe: "6ème Année A", matricule: "P26/900",
  statut: "Actif", typeInscription: "Première inscription", mens: { Octobre: "Impayé" },
});

test("seules les fiches élèves sont marquées, jamais leurs absences ni les autres collections", () => {
  for (const nom of ["elevesPrescolaire", "elevesPrimaire", "elevesCollege", "elevesLycee"]) {
    assert.equal(estCollectionEleves(nom), true, nom);
  }
  for (const nom of ["elevesPrimaire_absences", "notesCollege", "classesLycee", "historique", "paiements", "", undefined]) {
    assert.equal(estCollectionEleves(nom), false, String(nom));
  }
  const note = { eleveId: "e1", note: 12 };
  assert.deepEqual(preparerCreation("notesCollege", note, AUTEUR, INSTANT), { item: note, journal: null });
});

test("la fiche créée garde son auteur et l'heure du geste sur l'appareil", () => {
  const origine = fiche();
  const { item } = preparerCreation("elevesPrimaire", origine, AUTEUR, INSTANT);
  assert.deepEqual(item.creePar, { nom: "Comptable Deux", compteId: "compte-2", le: "2026-12-02T09:15:00.000Z" });
  assert.equal(item.nom, "ELEVE");
  assert.equal(origine.creePar, undefined, "l'item de l'appelant n'est pas modifié");

  // Dans le jsonb `extra`, pas dans une colonne : rien à ajouter au schéma
  // local PowerSync, et la relecture rend le même champ.
  const { row, extraKeys } = toRow("eleves", item);
  assert.ok(extraKeys.includes("creePar"));
  assert.equal(row.cree_par, undefined);
  assert.deepEqual(row.extra.creePar, item.creePar);
  assert.deepEqual(transformRow("eleves", { id: "e1", ...row }).creePar, item.creePar);
  // La colonne serveur cree_par n'est jamais écrite par l'application.
  assert.ok(!colonnesEcrites("eleves").includes("cree_par"));
});

test("une fiche préremplie depuis une autre n'emporte pas l'auteur de l'originale", () => {
  const copie = { ...fiche(), creePar: { nom: "Direction", compteId: "compte-1", le: "2026-09-01T08:00:00.000Z" } };
  const { creePar } = marquerCreation(copie, AUTEUR, INSTANT);
  assert.equal(creePar.compteId, "compte-2");
  assert.equal(creePar.le, "2026-12-02T09:15:00.000Z");
  // Compte inconnu : l'heure reste, sans inventer d'auteur.
  assert.deepEqual(marquerCreation(fiche(), {}, INSTANT).creePar, { nom: "", compteId: null, le: "2026-12-02T09:15:00.000Z" });
});

test("l'inscription entre au journal, au format des autres actions", () => {
  const { journal } = preparerCreation("elevesCollege", fiche(), AUTEUR, INSTANT);
  assert.deepEqual(journal("e-42"), {
    action: ACTION_INSCRIPTION,
    details: "ELEVE Test (6ème Année A) · P26/900",
    auteur: "Comptable Deux",
    date: INSTANT.getTime(),
    eleveId: "e-42",
    compteId: "compte-2",
  });
  assert.equal(ACTION_INSCRIPTION, "Élève inscrit");
});

test("journal : réinscription, élève transféré, fiche incomplète", () => {
  const transfere = ligneJournalInscription({
    _id: "e-7", nom: "ELEVE", prenom: "Accueilli", classe: "7ème Année B", matricule: "C26/310",
    typeInscription: "Réinscription", etablissementOrigine: "École d'origine",
  }, AUTEUR, 1);
  assert.equal(transfere.details, "ELEVE Accueilli (7ème Année B) · C26/310 · Réinscription · venu de École d'origine");
  assert.equal(transfere.eleveId, "e-7");

  const vide = ligneJournalInscription({}, {}, 1);
  assert.equal(vide.details, "?");
  assert.equal(vide.auteur, "");
  assert.equal(vide.eleveId, null);
  assert.equal(vide.compteId, null);
});

test("fiche : « inscription saisie par » seulement si la fiche porte son auteur", () => {
  assert.equal(inscritPar(fiche()), null, "fiche créée avant : rien n'est repris");
  assert.equal(inscritPar(null), null);
  assert.equal(inscritPar({ creePar: "texte" }), null);
  assert.equal(inscritPar({ creePar: { nom: "", le: "pas une date" } }), null);

  const { item } = preparerCreation("elevesLycee", fiche(), AUTEUR, INSTANT);
  const info = inscritPar(item);
  assert.equal(info.nom, "Comptable Deux");
  assert.equal(info.le.toISOString(), "2026-12-02T09:15:00.000Z");
  assert.deepEqual(inscritPar({ creePar: { nom: "Comptable Deux", le: "illisible" } }), { nom: "Comptable Deux", le: null });
});

test("modifier l'élève ne réécrit jamais son auteur", () => {
  const { item } = preparerCreation("elevesPrimaire", fiche(), AUTEUR, INSTANT);
  const champs = champsFicheModifiee({ _id: "e1", ...item, nom: "ELEVE CORRIGE" });
  assert.equal(champs.creePar, undefined);
  assert.equal(champs.nom, "ELEVE CORRIGE");
});

// ── Côté base ────────────────────────────────────────────────────────────────
const dossier = new URL("../supabase/migrations/", import.meta.url);
const fichier = readdirSync(dossier).find((f) => f.endsWith("_eleves_cree_par.sql"));
const sql = fichier ? readFileSync(new URL(fichier, dossier), "utf8") : "";
const instructions = sql.split("\n").filter((l) => !l.trimStart().startsWith("--")).join("\n");

test("migration : les fiches existantes restent sans auteur, les nouvelles prennent la session", () => {
  assert.ok(fichier, "migration eleves_cree_par absente");
  const ajout = instructions.indexOf("add column if not exists cree_par uuid;");
  const defaut = instructions.indexOf("alter column cree_par set default auth.uid()");
  assert.ok(ajout >= 0 && defaut > ajout, "colonne ajoutée sans défaut, défaut posé ensuite");
  assert.doesNotMatch(instructions, /add column[^;]*cree_par[^;]*default/i);
  assert.doesNotMatch(instructions, /\bupdate\s+public\.eleves\b/i, "aucune reprise des fiches existantes");
});

test("migration : la session fait foi à l'insertion, la valeur ne change plus ensuite", () => {
  assert.match(instructions, /new\.cree_par := coalesce\(auth\.uid\(\), new\.cree_par\)/);
  assert.match(instructions, /new\.cree_par := old\.cree_par/);
  assert.match(instructions, /before insert or update of cree_par on public\.eleves/);
  assert.match(instructions, /revoke all on function public\.eleves_cree_par\(\) from public, anon, authenticated/);
});

test("le schéma local PowerSync ne porte pas cree_par (ni lue ni écrite par l'application)", () => {
  const schema = readFileSync(new URL("../src/backend/powersync/schema.js", import.meta.url), "utf8");
  assert.doesNotMatch(schema, /cree_par/);
});
