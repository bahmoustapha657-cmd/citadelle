// Dépôt dans le miroir de lignes lues sur Supabase (mode secours) : sur un
// VRAI SQLite, avec les tables internes de PowerSync (ps_data__*, ps_crud,
// ps_updated_rows) et des vues comme les siennes. Le serveur est simulé ;
// e2e/tests/mode-secours.spec.js refait le parcours avec les vrais services.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { AppSchema } from "../src/backend/powersync/schema.js";
import { TABLES_HORS_LIGNE } from "../src/backend/powersync/tables.js";
import {
  INTERVALLE_COMPTE_MS, MARGE_MS, SANS_DATE, TABLES_ECOLE, TABLES_NOTES, TABLES_PAR_DROIT,
  ligneMiroir, lirePerimetre, memeLigne, perimetreDuCompte, rafraichirTranche,
} from "../src/backend/powersync/miroir-secours.js";

const sqlite = await import("node:sqlite").catch(() => null);
const skip = !sqlite && "node:sqlite indisponible sur cette version de Node";
const UID = "u1";
const ECOLE = "ec1";

// ── Miroir ───────────────────────────────────────────────────────────────────
function miroir() {
  const db = new sqlite.DatabaseSync(":memory:");
  db.exec(`CREATE TABLE ps_crud (id INTEGER PRIMARY KEY AUTOINCREMENT, data TEXT, tx_id INTEGER);
           CREATE TABLE ps_updated_rows (row_type TEXT, row_id TEXT, PRIMARY KEY (row_type, row_id)) STRICT, WITHOUT ROWID;
           CREATE TABLE ps_sync_state (priority INTEGER PRIMARY KEY, last_synced_at TEXT);`);
  for (const t of AppSchema.toJSON().tables) {
    const cols = t.columns.map((c) => `CAST(json_extract(data, '$.${c.name}') AS ${c.type}) AS ${c.name}`);
    db.exec(`CREATE TABLE ps_data__${t.name} (id TEXT PRIMARY KEY NOT NULL, data TEXT);
             CREATE VIEW ${t.name} AS SELECT id, ${cols.join(", ")} FROM ps_data__${t.name};`);
  }
  const base = {
    db,
    ecritures: 0,
    getAll: async (sql, p = []) => db.prepare(sql).all(...p),
    get: async (sql, p = []) => db.prepare(sql).get(...p),
    getOptional: async (sql, p = []) => db.prepare(sql).get(...p) ?? null,
    async writeTransaction(fn) {
      db.exec("BEGIN");
      try {
        const r = await fn({
          getAll: base.getAll, getOptional: base.getOptional,
          execute: async (sql, p = []) => { if (/INTO ps_data__|FROM ps_data__/.test(sql)) base.ecritures += 1; return db.prepare(sql).run(...p); },
        });
        db.exec("COMMIT");
        return r;
      } catch (e) { db.exec("ROLLBACK"); throw e; }
    },
    poser: (table, id, data) => db.prepare(`INSERT OR REPLACE INTO ps_data__${table} VALUES (?, ?)`).run(id, JSON.stringify(data)),
    enFile: (table, id) => db.prepare("INSERT INTO ps_crud (data) VALUES (?)").run(JSON.stringify({ op: "PATCH", type: table, id, data: {} })),
    lignes: (table) => db.prepare(`SELECT * FROM ${table} ORDER BY id`).all(),
    aRecontroler: () => db.prepare("SELECT row_type || '/' || row_id AS c FROM ps_updated_rows ORDER BY 1").all().map((l) => l.c),
  };
  return base;
}

// ── Serveur : le strict nécessaire de PostgREST ──────────────────────────────
function serveur(tables, { uid = UID, pendant } = {}) {
  const requetes = [];
  const sb = {
    requetes, tables,
    auth: { getSession: async () => ({ data: { session: uid ? { access_token: "j", user: { id: uid } } : null } }) },
    from(table) {
      const q = { table, filtres: [], compte: false, tete: false, de: 0, a: Infinity, une: false };
      const api = {
        select(cols, o = {}) { q.cols = cols; q.compte = !!o?.count; q.tete = !!o?.head; return api; },
        eq(c, v) { q.filtres.push((l) => l[c] === v); return api; },
        in(c, v) { q.filtres.push((l) => v.includes(l[c])); return api; },
        gt(c, v) { q.depuis = v; q.filtres.push((l) => l[c] && Date.parse(l[c]) > Date.parse(v)); return api; },
        order() { return api; },
        range(de, a) { q.de = de; q.a = a; return api; },
        maybeSingle() { q.une = true; return api; },
        abortSignal: async () => {
          requetes.push(q);
          if (tables[table] instanceof Error) return { error: tables[table], status: tables[table].status ?? 500 };
          const toutes = (tables[table] || []).filter((l) => q.filtres.every((f) => f(l)))
            .sort((x, y) => (x.id < y.id ? -1 : 1));
          const data = structuredClone(toutes.slice(q.de, q.a + 1)).slice(0, 1000);
          await pendant?.(q);
          return { data: q.tete ? null : q.une ? data[0] ?? null : data, count: q.compte ? toutes.length : null, status: 200 };
        },
      };
      return api;
    },
  };
  return sb;
}

const A = (n) => `2026-12-20T08:${String(n).padStart(2, "0")}:00+00:00`;
const eleve = (id, extra = {}) => ({
  id, ecole_id: ECOLE, section: "primaire", nom: `Nom ${id}`, prenom: "P", statut: "Actif",
  extra: { mensualites: { Oct: "Payé" } }, created_at: A(0), updated_at: A(0), ...extra,
});
const ELEVES = { table: "eleves", ecoleId: ECOLE };
const rafraichir = (base, sb, tranche, memoire, maintenant) => rafraichirTranche({ base, sb, uid: UID, tranche, memoire, maintenant });

// ── Périmètre ────────────────────────────────────────────────────────────────
test("chaque compte reçoit ce que livrent les règles de synchro, rien de plus", () => {
  const regles = readFileSync(new URL("../supabase/powersync-sync-rules.min.yaml", import.meta.url), "utf8").replace(/\r/g, "");
  const flux = regles.split(/^ {2}(?=[a-z_]+:\s*$)/m).slice(1);
  const parDroit = {};
  const notes = new Set();
  let ecole = [];
  for (const f of flux) {
    const tables = [...f.matchAll(/^ {6}- SELECT .*? FROM ([a-z_]+)/gm)].map((m) => m[1]);
    const droit = f.match(/(perm_[a-z_]+) = true/)?.[1];
    if (droit) parDroit[droit] = tables.sort();
    else if (/^(staff|teacher)_notes/.test(f)) tables.forEach((t) => notes.add(t));
    else if (tables.length) ecole = tables.sort();
  }
  assert.deepEqual([...TABLES_ECOLE].sort(), ecole);
  assert.deepEqual([...notes].sort(), TABLES_NOTES);
  assert.deepEqual(Object.fromEntries(Object.entries(TABLES_PAR_DROIT).map(([d, t]) => [d, [...t].sort()])), parDroit);
  const toutes = [...TABLES_ECOLE, ...TABLES_NOTES, ...Object.values(TABLES_PAR_DROIT).flat()];
  assert.equal(new Set(toutes).size, toutes.length);
  assert.deepEqual([...toutes].sort(), [...TABLES_HORS_LIGNE].sort());
});

test("la comptabilité ne va pas sur le téléphone d'un enseignant, ni les notes des autres sections", () => {
  const prof = perimetreDuCompte({ ecole_id: ECOLE, role: "enseignant" }, { sections: ["college"], annee: "2026-2027" });
  const tables = prof.map((t) => t.table);
  for (const t of [...TABLES_PAR_DROIT.perm_compta, "comptes", "historique", "messages"]) assert.ok(!tables.includes(t), t);
  assert.deepEqual(prof.find((t) => t.table === "notes"), { table: "notes", ecoleId: ECOLE, sections: ["college"], annee: "2026-2027" });
  assert.deepEqual(prof.find((t) => t.table === "absences"), { table: "absences", ecoleId: ECOLE, sections: ["college"] });
  // Aucune classe : aucune note.
  assert.ok(!perimetreDuCompte({ ecole_id: ECOLE, role: "enseignant" }).some((t) => TABLES_NOTES.includes(t.table)));
  assert.deepEqual(perimetreDuCompte({ ecole_id: ECOLE, role: "parent", perm_compta: true }), []);
  assert.deepEqual(perimetreDuCompte({ ecole_id: null, role: "superadmin" }), []);
  const compta = perimetreDuCompte({ ecole_id: ECOLE, role: "comptable", perm_compta: true }).map((t) => t.table);
  assert.ok(compta.includes("paiements") && !compta.includes("comptes"));
});

test("le périmètre est lu sur la ligne du compte connecté et ses classes", async () => {
  const sb = serveur({
    comptes: [{ id: "c1", user_id: UID, ecole_id: ECOLE, role: "enseignant" }, { id: "c2", user_id: "autre", ecole_id: ECOLE, role: "admin", perm_compta: true }],
    enseignant_classes: [
      { user_id: UID, ecole_id: ECOLE, section: "lycee" }, { user_id: UID, ecole_id: ECOLE, section: "college" },
      { user_id: UID, ecole_id: ECOLE, section: "college" }, { user_id: UID, ecole_id: "ec2", section: "primaire" },
    ],
    ecoles: [{ id: ECOLE, annee: "2026-2027" }],
  });
  const notes = (await lirePerimetre(sb, UID)).find((t) => t.table === "notes");
  assert.deepEqual(notes, { table: "notes", ecoleId: ECOLE, sections: ["college", "lycee"], annee: "2026-2027" });
});

// ── Forme des lignes ─────────────────────────────────────────────────────────
test("une ligne prend la forme que PowerSync lui donne, et se compare malgré les écritures différentes", () => {
  const ligne = {
    id: "n1", ecole_id: ECOLE, eleve_id: "e1", note: 15.5, mois: null, colonne_inconnue: "x",
    created_at: "2026-12-20T08:00:00.12+00:00",
  };
  const donnees = ligneMiroir("notes", ligne);
  assert.deepEqual(donnees, { ecole_id: ECOLE, eleve_id: "e1", note: 15.5, created_at: "2026-12-20 08:00:00.12Z" });
  assert.equal(ligneMiroir("absences", { justifie: true }).justifie, 1);
  assert.equal(memeLigne("notes", { ...donnees, note: "15.50", mois: null }, donnees), true);
  assert.equal(memeLigne("notes", { ...donnees, note: 15 }, donnees), false);
  const e = ligneMiroir("eleves", { extra: { b: 1, a: [2] } });
  assert.equal(memeLigne("eleves", { extra: '{"a": [2], "b": 1}' }, e), true);
  assert.equal(memeLigne("eleves", { extra: '{"a": [2], "b": 2}' }, e), false);
});

// ── Dépôt ────────────────────────────────────────────────────────────────────
test("appareil neuf : toute la table arrive, par pages, et sera recontrôlée par PowerSync", { skip }, async () => {
  const base = miroir();
  const tous = Array.from({ length: 2300 }, (_, i) => eleve(`e${String(i).padStart(4, "0")}`));
  const sb = serveur({ eleves: [...tous, eleve("autre", { ecole_id: "ec2" })] });
  const r = await rafraichir(base, sb, ELEVES, {}, 1);
  assert.equal(r.ok, true);
  assert.equal(base.lignes("eleves").length, 2300);
  assert.deepEqual(JSON.parse(base.lignes("eleves")[0].extra), { mensualites: { Oct: "Payé" } });
  assert.equal(base.aRecontroler().length, 2300);
  assert.equal(base.db.prepare("SELECT count(*) AS n FROM ps_crud").get().n, 0, "rien ne doit repartir au serveur");
  assert.equal(r.memoire.curseur, A(0));
});

test("ensuite, seuls les changements voyagent, et rien n'est écrit si rien n'a changé", { skip }, async () => {
  const base = miroir();
  const sb = serveur({ eleves: [eleve("e1"), eleve("e2"), eleve("e3", { updated_at: A(10) })] });
  let r = await rafraichir(base, sb, ELEVES, {}, 1);
  const ecritures = base.ecritures;
  sb.requetes.length = 0;
  r = await rafraichir(base, sb, ELEVES, r.memoire, 2);
  assert.deepEqual([r.ecrites, r.retirees, base.ecritures], [0, 0, ecritures]);
  assert.equal(sb.requetes.length, 1);
  // Marge de 2 minutes sur le dernier changement reçu.
  assert.equal(sb.requetes[0].depuis, new Date(Date.parse(A(8))).toISOString());

  sb.tables.eleves[0] = eleve("e1", { nom: "Corrigé", updated_at: A(20) });
  r = await rafraichir(base, sb, ELEVES, r.memoire, 3);
  assert.equal(r.ecrites, 1);
  assert.equal(base.lignes("eleves")[0].nom, "Corrigé");
  assert.equal(r.memoire.curseur, A(20));
});

test("correction de masse : la table n'est pas relue en entier à chaque passage", { skip }, async () => {
  const base = miroir();
  const masse = "2026-12-20T08:10:00.123456+00:00";
  const sb = serveur({ eleves: Array.from({ length: 50 }, (_, i) => eleve(`e${i}`, { updated_at: masse })) });
  let r = await rafraichir(base, sb, ELEVES, {}, 1000);
  // Une fois la marge passée, une dernière relecture en arrière…
  r = await rafraichir(base, sb, ELEVES, r.memoire, 1000 + MARGE_MS);
  assert.equal(r.memoire.sur, true);
  // … puis seulement ce qui suit, à la microseconde près.
  sb.requetes.length = 0;
  r = await rafraichir(base, sb, ELEVES, r.memoire, 2000 + MARGE_MS);
  assert.deepEqual(sb.requetes.map((q) => q.depuis), [masse]);
  sb.tables.eleves[3] = eleve("e3", { nom: "Corrigé", updated_at: A(30) });
  r = await rafraichir(base, sb, ELEVES, r.memoire, 3000 + MARGE_MS);
  assert.deepEqual([r.ecrites, r.memoire.curseur, r.memoire.sur], [1, A(30), false]);
});

test("une suppression faite ailleurs est vue au comptage suivant", { skip }, async () => {
  const base = miroir();
  const sb = serveur({ eleves: [eleve("e1"), eleve("e2")] });
  let r = await rafraichir(base, sb, ELEVES, {}, 1);
  sb.tables.eleves.pop();
  r = await rafraichir(base, sb, ELEVES, r.memoire, 2);
  assert.equal(base.lignes("eleves").length, 2);
  r = await rafraichir(base, sb, ELEVES, r.memoire, 1 + INTERVALLE_COMPTE_MS);
  assert.deepEqual(base.lignes("eleves").map((l) => l.id), ["e1"]);
  assert.equal(r.retirees, 1);
});

test("curseur gardé mais miroir vidé entre-temps : tout est relu", { skip }, async () => {
  const base = miroir();
  const sb = serveur({ eleves: [eleve("e1"), eleve("e2")] });
  const r = await rafraichir(base, sb, ELEVES, { curseur: A(30) }, 1);
  assert.equal(r.ok, true);
  assert.equal(base.lignes("eleves").length, 2);
});

test("une saisie en file d'envoi n'est ni écrasée ni retirée", { skip }, async () => {
  const base = miroir();
  base.poser("eleves", "e1", ligneMiroir("eleves", eleve("e1", { nom: "Saisi ici" })));
  base.poser("eleves", "neuf", ligneMiroir("eleves", eleve("neuf")));
  base.enFile("eleves", "e1");
  base.enFile("eleves", "neuf");
  const sb = serveur({ eleves: [eleve("e1"), eleve("e2")] });
  await rafraichir(base, sb, ELEVES, {}, 1);
  assert.deepEqual(base.lignes("eleves").map((l) => [l.id, l.nom]), [["e1", "Saisi ici"], ["e2", "Nom e2"], ["neuf", "Nom neuf"]]);
});

test("saisie faite et envoyée PENDANT la lecture : la lecture périmée est jetée, puis refaite", { skip }, async () => {
  const base = miroir();
  base.poser("eleves", "e1", ligneMiroir("eleves", eleve("e1")));
  let fois = 0;
  const sb = serveur({ eleves: [eleve("e1")] }, {
    pendant: () => {
      fois += 1;
      if (fois > 1) return;
      // Le serveur a déjà répondu ; l'utilisateur corrige, l'envoi part et la file se vide.
      base.poser("eleves", "e1", ligneMiroir("eleves", eleve("e1", { nom: "Corrigé ici" })));
      base.enFile("eleves", "e1");
      base.db.exec("DELETE FROM ps_crud");
      sb.tables.eleves[0] = eleve("e1", { nom: "Corrigé ici", updated_at: A(40) });
    },
  });
  const r = await rafraichir(base, sb, ELEVES, {}, 1);
  assert.equal(r.ok, true);
  assert.equal(fois, 2);
  assert.equal(base.lignes("eleves")[0].nom, "Corrigé ici");
});

test("PowerSync livre entre-temps : la lecture est refaite aussi", { skip }, async () => {
  const base = miroir();
  let fois = 0;
  const sb = serveur({ eleves: [eleve("e1")] }, {
    pendant: () => { fois += 1; if (fois === 1) base.db.exec("INSERT INTO ps_sync_state VALUES (2147483647, '2026-12-20 08:00:00')"); },
  });
  assert.equal((await rafraichir(base, sb, ELEVES, {}, 1)).ok, true);
  assert.equal(fois, 2);
});

test("saisies sans arrêt : on abandonne sans rien écrire, le prochain passage reprendra", { skip }, async () => {
  const base = miroir();
  const sb = serveur({ eleves: [eleve("e1")] }, { pendant: () => { base.enFile("notes", "n"); } });
  const r = await rafraichir(base, sb, ELEVES, {}, 1);
  assert.equal(r.ok, false);
  assert.equal(base.lignes("eleves").length, 0);
});

test("le serveur en montre beaucoup moins que le miroir : rien n'est retiré, et on ne recompte plus", { skip }, async () => {
  const base = miroir();
  for (let i = 0; i < 300; i += 1) base.poser("eleves", `l${i}`, ligneMiroir("eleves", eleve(`l${i}`)));
  const sb = serveur({ eleves: [eleve("l1"), eleve("l2")] });
  const r = await rafraichir(base, sb, ELEVES, {}, 1);
  assert.equal(base.lignes("eleves").length, 300);
  assert.equal(r.memoire.etroit, true);
  sb.requetes.length = 0;
  await rafraichir(base, sb, ELEVES, r.memoire, 1 + INTERVALLE_COMPTE_MS);
  assert.equal(sb.requetes.length, 1);
});

test("sans session, ou avec celle d'un autre compte : rien n'est lu, rien ne disparaît", { skip }, async () => {
  for (const uid of [null, "autre"]) {
    const base = miroir();
    base.poser("eleves", "e1", ligneMiroir("eleves", eleve("e1")));
    const sb = serveur({ eleves: [] }, { uid });
    await assert.rejects(rafraichir(base, sb, ELEVES, {}, 1), (e) => e.status === 401);
    assert.equal(sb.requetes.length, 0);
    assert.equal(base.lignes("eleves").length, 1);
  }
});

test("panne du serveur : l'erreur garde son statut, le miroir ne bouge pas", { skip }, async () => {
  const base = miroir();
  base.poser("eleves", "e1", ligneMiroir("eleves", eleve("e1")));
  const sb = serveur({ eleves: Object.assign(new Error("indisponible"), { status: 503 }) });
  await assert.rejects(rafraichir(base, sb, ELEVES, {}, 1), (e) => e.status === 503);
  assert.equal(base.lignes("eleves").length, 1);
});

test("notes : seulement l'année en cours et les sections de l'enseignant, école par sa clé", { skip }, async () => {
  const base = miroir();
  const note = (id, section, annee) => ({ id, ecole_id: ECOLE, section, annee, note: 12, updated_at: A(1) });
  base.poser("notes", "ailleurs", { ecole_id: ECOLE, section: "lycee", annee: "2026-2027" });
  const sb = serveur({
    notes: [note("n1", "college", "2026-2027"), note("n2", "college", "2025-2026"), note("n3", "primaire", "2026-2027")],
    ecoles: [{ id: ECOLE, code: "demo", extra: { anneeScolaire: "2026-2027" }, updated_at: A(1) }, { id: "ec2", code: "x" }],
  });
  await rafraichir(base, sb, { table: "notes", ecoleId: ECOLE, sections: ["college"], annee: "2026-2027" }, {}, 1);
  // « ailleurs » est hors de la tranche : pas une suppression.
  assert.deepEqual(base.lignes("notes").map((l) => l.id), ["ailleurs", "n1"]);
  await rafraichir(base, sb, { table: "ecoles", ecoleId: ECOLE }, {}, 1);
  assert.deepEqual(base.lignes("ecoles").map((l) => l.code), ["demo"]);
});

test("tables sans date de modification : connues, et toujours relues en entier", { skip }, async () => {
  const sql = readFileSync(new URL("../supabase/migrations/20261008175200_baseline.sql", import.meta.url), "utf8");
  for (const t of SANS_DATE) {
    const def = sql.match(new RegExp(`CREATE TABLE IF NOT EXISTS "public"\\."${t}" \\(([\\s\\S]*?)\\n\\);`))[1];
    assert.ok(!def.includes('"updated_at"'), t);
  }
  const base = miroir();
  const sb = serveur({ tarifs: [{ id: "t1", ecole_id: ECOLE, montant: 100 }] });
  const t = { table: "tarifs", ecoleId: ECOLE };
  const r = await rafraichir(base, sb, t, {}, 1);
  sb.tables.tarifs[0].montant = 200;
  await rafraichir(base, sb, t, r.memoire, 2);
  assert.equal(base.lignes("tarifs")[0].montant, 200);
});
