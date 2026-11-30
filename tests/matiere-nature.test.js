import test from "node:test";
import assert from "node:assert/strict";

import {
  estEnseignee, estEvaluee, matieresEnseignees, matieresEvaluees, matieresNotablesPar, natureMatiere, sansNumero,
} from "../src/matiere-nature.js";
import { readFileSync, readdirSync } from "node:fs";
import { getGeneralAverage } from "../src/note-utils.js";
import { noteBelongsToTeacherScope } from "../src/backend/teacher-scope.js";

// Structure de La Citadelle visée : au collège, « Français » est enseigné
// (emploi du temps) mais ce sont « Dictée et Questions » et « Rédaction » qui
// sont notées et figurent au bulletin.
const COLLEGE = [
  { nom: "Mathématiques", coefficient: 2 },
  { nom: "Français", coefficient: 3, nature: "rubrique" },
  { nom: "Dictée et Questions", coefficient: 2, nature: "epreuve", rattachement: "Français" },
  { nom: "Rédaction", coefficient: 1, nature: "epreuve", rattachement: "Français" },
];
const noms = (liste) => liste.map((m) => m.nom);

test("nature : une matière sans nature (créée avant) reste enseignée ET évaluée", () => {
  assert.equal(natureMatiere({ nom: "Calcul" }), "matiere");
  assert.equal(natureMatiere({ nom: "Calcul", nature: "inconnue" }), "matiere");
  assert.equal(estEvaluee({ nom: "Calcul" }), true);
  assert.equal(estEnseignee({ nom: "Calcul" }), true);
});

test("nature : emploi du temps = matières + rubriques, notes = matières + épreuves", () => {
  assert.deepEqual(noms(matieresEnseignees(COLLEGE)), ["Mathématiques", "Français"]);
  assert.deepEqual(noms(matieresEvaluees(COLLEGE)), ["Mathématiques", "Dictée et Questions", "Rédaction"]);
});

test("moyenne générale : une rubrique enseignée seulement ne compte jamais, même passée par erreur", () => {
  const notes = [
    { matiere: "Mathématiques", type: "Moyenne", note: 12 },
    { matiere: "Dictée et Questions", type: "Moyenne", note: 15 },
    { matiere: "Rédaction", type: "Moyenne", note: 9 },
  ];
  // (12×2 + 15×2 + 9×1) / 5 = 12,6 — sans le coefficient 3 de « Français ».
  assert.equal(Number(getGeneralAverage(notes, COLLEGE, "7ème Année A").toFixed(2)), 12.6);
  assert.equal(
    getGeneralAverage(notes, COLLEGE, "7ème Année A"),
    getGeneralAverage(notes, matieresEvaluees(COLLEGE), "7ème Année A"),
  );
});

test("portail : le professeur de Français note les épreuves rattachées, pas la rubrique", () => {
  assert.deepEqual(noms(matieresNotablesPar(COLLEGE, "Français")), ["Dictée et Questions", "Rédaction"]);
  // Même comparaison que la RLS (lower/btrim).
  assert.deepEqual(noms(matieresNotablesPar(COLLEGE, "  français ")), ["Dictée et Questions", "Rédaction"]);
  assert.deepEqual(noms(matieresNotablesPar(COLLEGE, "Mathématiques")), ["Mathématiques"]);
  assert.deepEqual(matieresNotablesPar(COLLEGE, ""), []);
  assert.deepEqual(matieresNotablesPar(COLLEGE, "Anglais"), []);
});

test("périmètre des notes : la matière du profil et ses matières rattachées", () => {
  const ids = new Set(["e1"]);
  const autorisees = ["Français", "Dictée et Questions", "Rédaction"];
  for (const matiere of autorisees) {
    assert.equal(noteBelongsToTeacherScope({ eleveId: "e1", matiere }, ids, autorisees, new Set(), "college"), true, matiere);
  }
  assert.equal(noteBelongsToTeacherScope({ eleveId: "e1", matiere: "Mathématiques" }, ids, autorisees, new Set(), "college"), false);
  assert.equal(noteBelongsToTeacherScope({ eleveId: "e1", matiere: "" }, ids, ["", "Rédaction"], new Set(), "college"), false);
  assert.equal(noteBelongsToTeacherScope({ eleveId: "e1", matiere: "Rédaction" }, ids, [], new Set(), "college"), false);
});

// ── Matière numérotée (« Mathématiques 1 » : 1er professeur de Mathématiques) ──

test("matière numérotée : le numéro de professeur est ôté, comme dans la RLS", () => {
  assert.equal(sansNumero("Mathématiques 1"), "mathématiques");
  assert.equal(sansNumero(" Physique  2 "), "physique");
  assert.equal(sansNumero("Français 12"), "français");
  // Pas un numéro de professeur : inchangé.
  assert.equal(sansNumero("6ème"), "6ème");
  assert.equal(sansNumero("Anglais"), "anglais");
  assert.equal(sansNumero(""), "");
});

test("matière numérotée : le professeur note la VRAIE matière et ses matières rattachées", () => {
  const MATIERES = [...COLLEGE, { nom: "Physique", coefficient: 2 }];
  assert.deepEqual(noms(matieresNotablesPar(MATIERES, "Mathématiques 1")), ["Mathématiques"]);
  assert.deepEqual(noms(matieresNotablesPar(MATIERES, "Physique 2")), ["Physique"]);
  assert.deepEqual(noms(matieresNotablesPar(MATIERES, "Français 1")), ["Dictée et Questions", "Rédaction"]);
  // Sans matière de ce nom : rien à noter, comme avant.
  assert.deepEqual(matieresNotablesPar(MATIERES, "Chimie 1"), []);
});

// Migrations dans l'ordre d'application : la DERNIÈRE définition fait foi.
const migrations = () => {
  const dossier = new URL("../supabase/migrations/", import.meta.url);
  return readdirSync(dossier).filter((f) => f.endsWith(".sql")).sort()
    .map((f) => readFileSync(new URL(f, dossier), "utf8").replace(/\r\n/g, "\n"));
};

test("RLS : la dernière définition de teacher_can_write_note ôte le numéro, au nom et au rattachement", () => {
  const definitions = migrations()
    .map((texte) => texte.match(/create or replace function (?:"?public"?\.)?"?teacher_can_write_note"?\([\s\S]*?\n\$\$;/i)?.[0])
    .filter(Boolean);
  const derniere = definitions.at(-1);
  assert.ok(derniere, "définition présente dans les migrations");
  const sansNumeroSql = "regexp_replace(lower(btrim(c.matiere)), '\\s+[0-9]+$', '')";
  assert.equal(derniere.split(sansNumeroSql).length - 1, 2, "matière du profil ET rattachement");
  // Le reste de la règle est conservé.
  assert.match(derniere, /join enseignant_classes ec on ec\.compte_id = c\.id/);
  assert.match(derniere, /ec\.section::text in \('primaire', 'prescolaire'\)/);
  assert.match(derniere, /m\.extra->>'rattachement'/);
  // Même expression que le front.
  assert.equal("mathématiques 1".replace(/\s+[0-9]+$/, ""), sansNumero("Mathématiques 1"));
});

test("RLS : un enseignant ajoute au journal ses refus, et rien d'autre", () => {
  const policies = migrations().flatMap((texte) => texte.match(/create policy "?historique_insert"?[\s\S]*?;/gi) || []);
  const derniere = policies.at(-1);
  assert.ok(derniere, "policy présente dans les migrations");
  assert.match(derniere, /ecole_id = public\.auth_ecole_id\(\)/);
  assert.match(derniere, /public\.is_staff\(\)/);
  assert.match(derniere, /auth_role\(\) = 'enseignant'\s+and jsonb_typeof\(extra -> 'refus'\) = 'object'/);
  assert.match(derniere, /for insert to authenticated/);
});
