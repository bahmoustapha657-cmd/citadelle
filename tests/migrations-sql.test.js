import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { nomDeMigration } from "../scripts/nouvelle-migration.mjs";

const dossier = new URL("../supabase/migrations/", import.meta.url);
const migrations = readdirSync(dossier).filter((f) => f.endsWith(".sql")).sort();

test("migrations : noms <14 chiffres>_<nom>.sql, versions uniques", () => {
  assert.ok(migrations.length >= 1);
  for (const f of migrations) assert.match(f, /^\d{14}_[a-z0-9_]+\.sql$/, f);
  const versions = migrations.map((f) => f.slice(0, 14));
  assert.equal(new Set(versions).size, versions.length);
});

test("migrations : la baseline reste la première", () => {
  assert.equal(migrations[0], "20261008175200_baseline.sql");
});

test("plus de script SQL en vrac dans supabase/ (source unique : migrations/)", () => {
  const enVrac = readdirSync(new URL("../supabase/", import.meta.url)).filter((f) => f.endsWith(".sql"));
  assert.deepEqual(enVrac, [], "nouveau .sql dans supabase/ : en faire une migration (npm run migration:nouvelle)");
});

test("baseline : rôle PowerSync créé avant ses GRANT, Storage après les helpers", () => {
  const b = readFileSync(new URL("20261008175200_baseline.sql", dossier), "utf8");
  const role = b.indexOf("create role powersync_role");
  const premierGrant = b.indexOf('TO "powersync_role"');
  assert.ok(role > 0 && role < premierGrant);
  const helper = b.indexOf('FUNCTION "public"."auth_ecole_id"()');
  assert.ok(helper > 0 && helper < b.indexOf("create policy photos_insert"));
});

test("journal de caisse : supprimer une fiche élève ne le vide plus (pas de cascade)", () => {
  // La DERNIÈRE définition de paiements_eleve_id_fkey fait foi.
  const definitions = migrations.flatMap((f) => readFileSync(new URL(f, dossier), "utf8")
    .match(/constraint\s+"?paiements_eleve_id_fkey"?\s+foreign key[^;]*;/gi) || []);
  assert.ok(definitions.length >= 2, "définition de paiements_eleve_id_fkey introuvable");
  assert.doesNotMatch(definitions.at(-1), /on delete cascade/i);
  // Et la garde explicite (message en français, hint lu par l'écran) existe.
  const toutes = migrations.map((f) => readFileSync(new URL(f, dossier), "utf8")).join("\n");
  assert.match(toutes, /create trigger trg_eleves_garde_suppression\s+before delete on public\.eleves/);
  assert.match(toutes, /hint = 'eleve_avec_encaissements'/);
});

test("nomDeMigration : horodatage UTC + nom nettoyé", () => {
  const d = new Date("2026-10-09T07:05:03Z");
  assert.equal(nomDeMigration("Notes : coefficient élève", d), "20261009070503_notes_coefficient_eleve.sql");
  assert.throws(() => nomDeMigration("  ", d));
});

test("rangement des notes en semestres : mêmes mois que l'application", async () => {
  // notes_periode_reelle recalcule en SQL les mois de l'année (calcMoisAnnee) :
  // un mois mal orthographié (accent) y laisserait la note en T1/T3.
  const { TOUS_MOIS_COURTS, TOUS_MOIS_LONGS } = await import("../src/constants.js");
  const sql = readFileSync(new URL("20261215000605_notes_periode_reelle.sql", dossier), "utf8");
  const liste = (nom) => {
    const m = new RegExp(`${nom} constant text\\[\\] := array\\[([^\\]]*)\\]`).exec(sql);
    assert.ok(m, `${nom} introuvable`);
    return [...m[1].matchAll(/'([^']*)'/g)].map((x) => x[1]);
  };
  assert.deepEqual(liste("mois_courts"), TOUS_MOIS_COURTS);
  assert.deepEqual(liste("mois_longs"), TOUS_MOIS_LONGS);
  assert.match(sql, /create trigger trg_notes_periode_reelle\s+before insert or update of periode on public\.notes/);
});
