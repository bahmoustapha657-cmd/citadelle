// Règles d'accès de `notes` (migration 20261207135911_notes_lecture_rapide) :
// lire les notes d'une année close au serveur dépassait le temps limite des
// requêtes (8 s) parce que les fonctions d'accès étaient évaluées pour
// chaque ligne, et la règle d'écriture FOR ALL avec elles. Ces tests gardent
// la forme rapide ET le même accès qu'avant.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";

const DOSSIER = "supabase/migrations";
const FICHIER = "20261207135911_notes_lecture_rapide.sql";
const sansCommentaires = (sql) => sql.replace(/--[^\n]*/g, "");
const sql = sansCommentaires(readFileSync(`${DOSSIER}/${FICHIER}`, "utf8"));
const espaces = (s) => s.replace(/\s+/g, " ").trim();

// Texte de `create policy <nom> on public.notes … ;`
const politique = (nom) => {
  const m = new RegExp(`create policy ${nom} on public\\.notes([^;]*);`).exec(sql);
  assert.ok(m, `politique ${nom} absente`);
  return espaces(m[1]);
};

// Condition d'écriture attendue : celle de l'ancienne notes_write
// (même école ET (droit d'écriture du module OU professeur de l'élève)),
// module par module.
const ECRITURE = espaces(`(
  ecole_id = (select public.auth_ecole_id())
  and (
    (public.section_module(section) = 'primaire' and (select public.has_module_write('primaire')))
    or (public.section_module(section) = 'secondaire' and (select public.has_module_write('secondaire')))
    or public.teacher_can_write_note(eleve_id, matiere, section)
  )
)`);

test("lecture : école et rôle évalués une fois par requête, plus pour chaque note", () => {
  const p = politique("notes_select");
  assert.ok(p.startsWith("for select to authenticated"));
  assert.ok(p.includes("ecole_id = (select public.auth_ecole_id())"));
  assert.ok(p.includes("(select public.auth_role()) <> 'parent'::public.role_compte"));
  assert.ok(p.includes("eleve_id in (select public.my_eleve_ids())"), "un parent lit toujours les notes de ses enfants");
  assert.ok(!/[^(]public\.auth_(ecole_id|role)\(\)/.test(p.replace(/\(select public\.auth_(ecole_id|role)\(\)\)/g, "")),
    "aucun appel nu, évalué ligne par ligne");
});

test("écriture : trois règles aux conditions de l'ancienne notes_write, aucune à la lecture", () => {
  assert.match(sql, /drop policy if exists notes_write on public\.notes;/);
  assert.equal(politique("notes_insert"), `for insert to authenticated with check ${ECRITURE}`);
  assert.equal(politique("notes_update"), `for update to authenticated using ${ECRITURE} with check ${ECRITURE}`);
  assert.equal(politique("notes_delete"), `for delete to authenticated using ${ECRITURE}`);
  // Seule la règle du super-administrateur reste FOR ALL, et elle ne coûte
  // qu'une évaluation par requête.
  const forAll = [...sql.matchAll(/create policy (\w+) on public\.notes\s+for all/g)].map((m) => m[1]);
  assert.deepEqual(forAll, ["notes_superadmin"]);
  assert.equal(politique("notes_superadmin"),
    "for all to authenticated using ((select public.is_superadmin())) with check ((select public.is_superadmin()))");
});

test("aucune migration postérieure ne recrée notes_write (évaluée à chaque lecture)", () => {
  const suivantes = readdirSync(DOSSIER).filter((f) => f.endsWith(".sql") && f > FICHIER);
  for (const f of suivantes) {
    const contenu = sansCommentaires(readFileSync(`${DOSSIER}/${f}`, "utf8"));
    assert.ok(!/create policy notes_write\b/i.test(contenu), `${f} recrée notes_write`);
  }
});
