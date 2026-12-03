// Notes : le miroir PowerSync ne garde que celles de l'ANNÉE EN COURS de
// l'école (règles staff_notes / teacher_notes). Le VRAI data-supabase.js et la
// VRAIE lecture locale (local-data.js) sur un SQLite réel qui tient lieu du
// miroir ; un faux client Supabase note chaque requête. On vérifie que :
//   • l'année en cours se lit et s'écrit dans le miroir, sans réseau ;
//   • une autre année (archives, attestation), ou toutes les années, se lit
//     sur le serveur — dans le miroir, elle serait vide ;
//   • une écriture d'une autre année, ou sur une note absente du miroir, part
//     au serveur — dans le miroir, elle disparaîtrait ou ne toucherait rien ;
//   • une école sans année enregistrée garde tout dans le miroir, comme avant.
//
// Il faut les mocks de modules du test runner :
//   node --import tsx --experimental-test-module-mocks --test tests/notes-annee-en-cours.test.js
// `npm test` le passe. Sans ce drapeau, le test est ignoré ;
// filtres-lecture.test.js couvre la règle sans mocks.
import test, { mock } from "node:test";
import assert from "node:assert/strict";
import { AppSchema } from "../src/backend/powersync/schema.js";

const sqlite = await import("node:sqlite").catch(() => null);
const ignore = typeof mock.module !== "function"
  ? "mocks de modules absents : lancer avec --experimental-test-module-mocks"
  : !sqlite && "node:sqlite indisponible sur cette version de Node";

const ECOLE = { code: "ecole-test", id: "ec1" };
const EN_COURS = "2026-2027";
const CLOSE = "2025-2026";

// Requêtes reçues par le faux serveur (hors résolution de l'école).
const serveur = [];
// Notes que le serveur détient (toutes les années).
const notesServeur = [
  { id: "s1", ecole_id: ECOLE.id, section: "primaire", annee: CLOSE, eleve_id: "e1", matiere: "Maths", type: "Devoir", note: 11, periode: "T1" },
  { id: "s2", ecole_id: ECOLE.id, section: "primaire", annee: CLOSE, eleve_id: "e1", matiere: "Maths", type: "Devoir", note: 13, periode: "T2" },
  { id: "m1", ecole_id: ECOLE.id, section: "primaire", annee: EN_COURS, eleve_id: "e1", matiere: "Maths", type: "Devoir", note: 15, periode: "T1" },
];

// Faux client supabase-js : chaque chaîne de requête est notée telle quelle.
function fauxSupabase() {
  const requete = (table) => {
    const r = { table, op: "select", filtres: [] };
    const repondre = () => {
      if (table === "ecoles" && r.op === "select") {
        const code = r.filtres.find(([c]) => c === "code")?.[1];
        return { data: code === ECOLE.code ? { id: ECOLE.id } : null };
      }
      serveur.push(r);
      if (r.op === "select") {
        const data = notesServeur.filter((n) => r.filtres.every(([c, v]) => n[c] === v));
        return { data, count: data.length, error: null };
      }
      if (r.op === "insert" || r.op === "upsert") {
        const lignes = [].concat(r.lignes).map((l, i) => ({ id: l.id || `nouv${i}`, ...l }));
        return { data: r.unique ? lignes[0] : lignes, error: null };
      }
      return { count: 1, error: null }; // update / delete : une ligne touchée
    };
    const q = {
      select: () => q,
      insert: (lignes) => { r.op = "insert"; r.lignes = lignes; return q; },
      upsert: (lignes) => { r.op = "upsert"; r.lignes = lignes; return q; },
      update: (ligne) => { r.op = "update"; r.ligne = ligne; return q; },
      delete: () => { r.op = "delete"; return q; },
      eq: (c, v) => { r.filtres.push([c, v]); return q; },
      neq: () => q, notIn: () => q, order: () => q, range: () => q,
      maybeSingle: async () => repondre(),
      single: async () => { r.unique = true; return repondre(); },
      then: (ok, ko) => Promise.resolve(repondre()).then(ok, ko),
    };
    return q;
  };
  return { from: requete };
}

let db;
async function monter() {
  db = new sqlite.DatabaseSync(":memory:");
  for (const t of AppSchema.toJSON().tables) {
    db.exec(`CREATE TABLE ${t.name} (id TEXT PRIMARY KEY, ${t.columns.map((c) => c.name).join(", ")})`);
  }
  const base = {
    getAll: async (sql, params = []) => db.prepare(sql).all(...params),
    get: async (sql, params = []) => db.prepare(sql).get(...params),
    getOptional: async (sql, params = []) => db.prepare(sql).get(...params) ?? null,
    execute: async (sql, params = []) => db.prepare(sql).run(...params),
  };
  base.writeTransaction = async (fn) => fn(base);
  const url = (chemin) => new URL(chemin, import.meta.url).href;
  mock.module(url("../src/backend/powersync/client.js"), { namedExports: { getPowerSync: () => base } });
  mock.module(url("../src/backend/powersync/tables.js"), {
    namedExports: {
      powerSyncConfigured: true,
      estCouvertHorsLigne: (table) => ["notes", "ecoles"].includes(table),
      // notes n'a pas de colonne jsonb : identité.
      parseJsonCols: (_table, ligne) => ligne,
      stringifyJsonCols: (_table, ligne) => ligne,
    },
  });
  const sb = fauxSupabase();
  mock.module(url("../src/supabaseClient.js"), { namedExports: { getSupabase: () => sb } });
  const stock = new Map();
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: { getItem: (k) => stock.get(k) ?? null, setItem: (k, v) => stock.set(k, String(v)), removeItem: (k) => stock.delete(k) },
  });
  // Miroir : la fiche école (année en cours) et la note de l'année en cours.
  db.prepare("INSERT INTO ecoles (id, code, extra) VALUES (?, ?, ?)")
    .run(ECOLE.id, ECOLE.code, JSON.stringify({ anneeScolaire: EN_COURS, monnaie: "GNF" }));
  const m1 = notesServeur.find((n) => n.id === "m1");
  const cols = Object.keys(m1);
  db.prepare(`INSERT INTO notes (${cols.join(", ")}) VALUES (${cols.map(() => "?").join(", ")})`).run(...cols.map((c) => m1[c]));
  return import("../src/backend/data-supabase.js");
}

const vider = () => { serveur.length = 0; };
const notesDuMiroir = () => db.prepare("SELECT id, annee, note, periode FROM notes ORDER BY id").all()
  .map((n) => ({ ...n }));
const resume = (r) => `${r.op} ${r.table} ${r.filtres.map(([c, v]) => `${c}=${v}`).join(" ")}`.trim();

test("notes : l'année en cours dans le miroir, les autres sur le serveur", { skip: ignore }, async (t) => {
  const data = await monter();

  await t.test("lecture de l'année en cours : le miroir, aucun appel réseau", async () => {
    vider();
    const { items, erreur } = await data.chargerCollection(ECOLE.code, "notesPrimaire", { annee: EN_COURS });
    assert.equal(erreur, undefined);
    assert.deepEqual(items.map((n) => n._id), ["m1"]);
    assert.deepEqual(serveur, []);
  });

  await t.test("lecture d'une année close (archives, attestation) : le serveur", async () => {
    vider();
    const { items } = await data.chargerCollection(ECOLE.code, "notesPrimaire", { annee: CLOSE });
    assert.deepEqual(items.map((n) => n._id).sort(), ["s1", "s2"]);
    assert.deepEqual(serveur.map(resume), [`select notes ecole_id=${ECOLE.id} section=primaire annee=${CLOSE}`]);
  });

  await t.test("lecture de toutes les années : le serveur (le miroir n'a que l'année en cours)", async () => {
    vider();
    const { items } = await data.chargerCollection(ECOLE.code, "notesPrimaire", {});
    assert.deepEqual(items.map((n) => n._id).sort(), ["m1", "s1", "s2"]);
    assert.equal(serveur.length, 1);
  });

  await t.test("note de l'année en cours ajoutée : dans le miroir (file d'envoi PowerSync)", async () => {
    vider();
    await data.ajouterDoc(ECOLE.code, "notesPrimaire", { eleveId: "e2", matiere: "Maths", type: "Devoir", note: 9, periode: "T1", annee: EN_COURS });
    assert.deepEqual(serveur, []);
    assert.equal(notesDuMiroir().length, 2);
  });

  await t.test("note d'une année close ajoutée : au serveur, pas dans le miroir", async () => {
    vider();
    const avant = notesDuMiroir().length;
    const cree = await data.ajouterDoc(ECOLE.code, "notesPrimaire", { eleveId: "e2", matiere: "Maths", type: "Devoir", note: 10, periode: "T3", annee: CLOSE });
    assert.deepEqual(serveur.map((r) => r.op), ["insert"]);
    assert.equal(serveur[0].lignes.annee, CLOSE);
    assert.equal(cree.annee, CLOSE);
    assert.equal(notesDuMiroir().length, avant);
  });

  await t.test("lot de notes : tout dans le miroir si toutes sont de l'année en cours, sinon au serveur", async () => {
    const item = (annee) => ({ eleveId: "e3", matiere: "Maths", type: "Devoir", note: 12, periode: "T1", annee });
    vider();
    await data.ajouterDocs(ECOLE.code, "notesPrimaire", [item(EN_COURS), item(EN_COURS)]);
    assert.deepEqual(serveur, []);
    vider();
    await data.ajouterDocs(ECOLE.code, "notesPrimaire", [item(EN_COURS), item(CLOSE)]);
    assert.deepEqual(serveur.map((r) => r.op), ["insert"]);
    vider();
    await data.upsertDocs(ECOLE.code, "notesPrimaire", [{ _id: "s1", ...item(CLOSE) }]);
    assert.deepEqual(serveur.map((r) => r.op), ["upsert"]);
  });

  await t.test("modification ou suppression d'une note du miroir : dans le miroir", async () => {
    vider();
    await data.modifierChampDoc(ECOLE.code, "notesPrimaire", "m1", { note: 16 });
    await data.modifierDoc(ECOLE.code, "notesPrimaire", { _id: "m1", eleveId: "e1", matiere: "Maths", type: "Devoir", periode: "T1", annee: EN_COURS, note: 17 });
    assert.deepEqual(serveur, []);
    assert.equal(notesDuMiroir().find((n) => n.id === "m1").note, 17);
  });

  await t.test("modification ou suppression d'une note absente du miroir : au serveur", async () => {
    vider();
    await data.modifierChampDoc(ECOLE.code, "notesPrimaire", "s1", { note: 18 });
    await data.modifierDoc(ECOLE.code, "notesPrimaire", { _id: "s2", eleveId: "e1", matiere: "Maths", note: 14, annee: CLOSE });
    await data.supprimerDoc(ECOLE.code, "notesPrimaire", "s2");
    assert.deepEqual(serveur.map(resume), ["update notes id=s1", "update notes id=s2", "delete notes id=s2"]);
  });

  await t.test("écriture en lot par filtre : l'année en cours dans le miroir, une autre au serveur", async () => {
    vider();
    const n = await data.modifierDocsParFiltre(ECOLE.code, "notesPrimaire", { periode: "T1", annee: EN_COURS }, { periode: "T2" });
    assert.equal(n, 4, "les 4 notes T1 de l'année en cours du miroir (m1 et les 3 ajoutées)");
    assert.deepEqual(serveur, []);
    await data.modifierDocsParFiltre(ECOLE.code, "notesPrimaire", { periode: "T1", annee: CLOSE }, { periode: "T2" });
    await data.supprimerDocsParFiltre(ECOLE.code, "notesPrimaire", { periode: "T9", annee: CLOSE });
    assert.deepEqual(serveur.map((r) => r.op), ["update", "delete"]);
    assert.ok(serveur.every((r) => r.filtres.some(([c, v]) => c === "annee" && v === CLOSE)));
  });

  await t.test("école sans année enregistrée : toutes ses notes sont dans le miroir, comme avant", async () => {
    db.prepare("UPDATE ecoles SET extra = ? WHERE id = ?").run(JSON.stringify({ monnaie: "GNF" }), ECOLE.id);
    vider();
    const { items } = await data.chargerCollection(ECOLE.code, "notesPrimaire", { annee: CLOSE });
    assert.deepEqual(items, [], "lue dans le miroir (vide ici), pas sur le serveur");
    await data.ajouterDoc(ECOLE.code, "notesPrimaire", { eleveId: "e4", matiere: "Maths", type: "Devoir", note: 8, periode: "T1", annee: CLOSE });
    assert.deepEqual(serveur, []);
  });
});
