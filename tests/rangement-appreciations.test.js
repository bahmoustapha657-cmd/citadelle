// Rangement des appréciations de bout en bout : le VRAI rangement
// (migration-periodes-data.js), le VRAI adaptateur (data-supabase.js), la VRAIE
// écriture locale (local-data.js) sur un SQLite réel, et le VRAI envoi de la
// file (envoi-transaction.js, envoi-operation.js). Seul le serveur est simulé :
// il tient l'unicité (élève + période + année) de la base, et tombe en panne à
// l'écriture qu'on lui désigne.
//
// Ce qui est vérifié : où que tombe la panne, aucun texte d'appréciation n'est
// perdu, et le rangement repris donne le résultat attendu sans rien répéter.
//
// Il faut les mocks de modules du test runner :
//   node --import tsx --experimental-test-module-mocks --test tests/rangement-appreciations.test.js
// `npm test` le passe. Sans ce drapeau, le test est ignoré ;
// migration-periodes.test.js couvre la décision (planifierAppreciations).
import test, { mock } from "node:test";
import assert from "node:assert/strict";
import { AppSchema } from "../src/backend/powersync/schema.js";
import { envoyerTransaction, TABLES_LIGNES_INDEPENDANTES } from "../src/backend/powersync/envoi-transaction.js";
import { envoyerOperation, estErreurPassagere } from "../src/backend/powersync/envoi-operation.js";
import { periodesParGroupe, proposerRangement } from "../src/components/migration-periodes/migration-periodes-utils.js";

const sqlite = await import("node:sqlite").catch(() => null);
const ignore = typeof mock.module !== "function"
  ? "mocks de modules absents : lancer avec --experimental-test-module-mocks"
  : !sqlite && "node:sqlite indisponible sur cette version de Node";

const ECOLE = { code: "ecole-test", id: "ec1" };
const ANNEE = "2025-2026";
const PERIODES = periodesParGroupe({ periodicitePrimaire: "trimestre", periodiciteSecondaire: "semestre" });
const CHOIX = { "secondaire/T1": "S1", "secondaire/T2": "S1", "secondaire/T3": "S2" };
const LIBELLES = { T1: "1er trimestre", T2: "2e trimestre", T3: "3e trimestre", S1: "1er semestre", S2: "2e semestre" };
const formater = (periode, texte) => `${LIBELLES[periode]} : ${texte}`;

const DEPART = [
  // Deux trimestres dans le même semestre.
  ["a1", "college", "e1", "T1", "Bon début", ANNEE],
  ["a2", "college", "e1", "T2", "Doit se reprendre.", ANNEE],
  // Sans conflit.
  ["a3", "college", "e2", "T2", "Correct.", ANNEE],
  ["a4", "college", "e4", "T3", "Progrès.", ANNEE],
  // Déjà une appréciation au semestre.
  ["a5", "lycee", "e3", "T1", "Calme.", ANNEE],
  ["a6", "lycee", "e3", "S1", "Sérieux.", ANNEE],
  // Un texte et une appréciation effacée.
  ["a7", "lycee", "e6", "T1", "", ANNEE],
  ["a8", "lycee", "e6", "T2", "Assidu.", ANNEE],
  // Hors champ : primaire resté au trimestre, année passée.
  ["a9", "primaire", "e5", "T1", "Bien.", ANNEE],
  ["b1", "college", "e1", "T1", "Année passée.", "2024-2025"],
];
const ARRIVEE = [
  "e1 2024-2025 T1 Année passée.",
  "e1 2025-2026 S1 1er trimestre : Bon début. 2e trimestre : Doit se reprendre.",
  "e2 2025-2026 S1 Correct.",
  "e3 2025-2026 S1 1er trimestre : Calme. 1er semestre : Sérieux.",
  "e4 2025-2026 S2 Progrès.",
  "e5 2025-2026 T1 Bien.",
  "e6 2025-2026 S1 Assidu.",
];

// ── Serveur simulé ──────────────────────────────────────────────────────────
const etat = { horsLigne: false, panneA: 0, genre: "", ecritures: 0 };
const serveur = { notes: new Map(), appreciations: new Map() };
const UNICITE = { data: null, count: null, status: 409, error: { code: "23505", message: "duplicate key value violates unique constraint" } };
const COUPURE = { data: null, count: null, status: 0, error: { message: "Failed to fetch" } };

function ecrire({ verbe, table, garde, row }) {
  etat.ecritures += 1;
  const panne = etat.ecritures === etat.panneA ? etat.genre : "";
  if (panne === "coupure") return COUPURE; // rien n'est arrivé au serveur
  const lignes = serveur[table];
  // RLS : la ligne refusée est ignorée, sans erreur.
  const visees = panne === "refus" ? [] : [...lignes.values()].filter(garde);
  if (verbe === "delete") for (const l of visees) lignes.delete(l.id);
  else {
    const apres = new Map(lignes);
    for (const l of visees) apres.set(l.id, { ...l, ...row });
    const cles = [...apres.values()].map((l) => `${l.eleve_id}|${l.periode}|${l.annee}`);
    if (table === "appreciations" && new Set(cles).size !== cles.length) return UNICITE;
    serveur[table] = apres;
  }
  return panne === "reponse-perdue" ? COUPURE : { data: null, error: null, count: visees.length, status: 204 };
}

const fauxClient = {
  from: (table) => {
    const q = { verbe: "select", table, row: null, conditions: [] };
    const garde = (l) => q.conditions.every((c) => c(l));
    const ajouter = (c) => { q.conditions.push(c); return b; };
    const b = {
      select: () => b,
      order: () => b,
      range: () => b,
      update: (row) => { q.verbe = "update"; q.row = row; return b; },
      delete: () => { q.verbe = "delete"; return b; },
      eq: (col, v) => ajouter((l) => l[col] === v),
      in: (col, vs) => ajouter((l) => vs.includes(l[col])),
      notIn: (col, vs) => ajouter((l) => !vs.includes(l[col])),
      maybeSingle: async () => ({ data: table === "ecoles" ? { id: ECOLE.id } : null }),
      then: (ok, ko) => Promise.resolve().then(() => {
        if (q.verbe !== "select") return ecrire({ ...q, garde });
        const data = [...serveur[table].values()].filter(garde).map((l) => ({ ...l }));
        return { data, count: data.length, error: null };
      }).then(ok, ko),
    };
    return b;
  },
};

// ── Appareil : miroir SQLite et file d'envoi ────────────────────────────────
const TABLES = ["notes", "appreciations"];
let db;
let file = []; // transactions en attente d'envoi : [[{ op, table, id, opData }]]
let refuses = [];

const contenu = (table) => new Map(db.prepare(`SELECT * FROM ${table}`).all().map((l) => [l.id, l]));

// Comme les vues à triggers de PowerSync : chaque ligne touchée devient une
// opération de la file, dans l'ordre des instructions.
function executer(sql, params, ops) {
  const table = TABLES.find((t) => new RegExp(`^(UPDATE|DELETE FROM) ${t}\\b`).test(sql));
  const avant = table && contenu(table);
  db.prepare(sql).run(...params);
  if (!table) return;
  const apres = contenu(table);
  for (const [id, l] of avant) {
    const nouvelle = apres.get(id);
    if (!nouvelle) { ops.push({ op: "DELETE", table, id }); continue; }
    const opData = Object.fromEntries(Object.entries(nouvelle).filter(([c, v]) => v !== l[c]));
    if (Object.keys(opData).length) ops.push({ op: "PATCH", table, id, opData });
  }
}

let verrou = Promise.resolve();
const acces = {
  get: async (sql, params = []) => db.prepare(sql).get(...params),
  getOptional: async (sql, params = []) => db.prepare(sql).get(...params) ?? null,
  getAll: async (sql, params = []) => db.prepare(sql).all(...params),
};
const powerSync = {
  ...acces,
  execute: (sql, params = []) => powerSync.writeTransaction((tx) => tx.execute(sql, params)),
  // Une transaction à la fois ; elle entre dans la file entière, ou pas du tout.
  writeTransaction: (fn) => {
    const passage = verrou.then(async () => {
      const ops = [];
      db.exec("BEGIN");
      try {
        const r = await fn({ ...acces, execute: async (sql, params = []) => executer(sql, params, ops) });
        db.exec("COMMIT");
        if (ops.length) file.push(ops);
        return r;
      } catch (e) { db.exec("ROLLBACK"); throw e; }
    });
    verrou = passage.catch(() => {});
    return passage;
  },
};

// Envoi de la file, comme connector.js : un incident passager laisse la
// transaction en tête (rejouée en entier), un refus la fait abandonner.
async function envoyerFile() {
  for (let essais = 0; file.length && essais < 20; essais += 1) {
    try {
      await envoyerTransaction(file[0], {
        envoyer: (op) => envoyerOperation(fauxClient, op, { patch: op.opData }),
        estPassagere: (e) => estErreurPassagere(e, { enLigne: true }),
        surRefus: async (op) => { refuses.push(op); },
      });
      file.shift();
    } catch { /* réseau revenu : on rejoue */ }
  }
  assert.equal(file.length, 0, "file d'envoi vidée");
}

function descendre() {
  for (const table of TABLES) {
    db.exec(`DELETE FROM ${table}`);
    for (const l of serveur[table].values()) {
      const cols = Object.keys(l);
      db.prepare(`INSERT INTO ${table} (${cols.join(", ")}) VALUES (${cols.map(() => "?").join(", ")})`).run(...Object.values(l));
    }
  }
}

function remettreAuDepart({ horsLigne, panneA = 0, genre = "" }) {
  Object.assign(etat, { horsLigne, panneA, genre, ecritures: 0 });
  serveur.notes = new Map([["n1", { id: "n1", ecole_id: ECOLE.id, section: "college", eleve_id: "e1", matiere: "Français", periode: "T1", annee: ANNEE, note: 12 }]]);
  serveur.appreciations = new Map(DEPART.map(([id, section, eleve_id, periode, texte, annee]) => (
    [id, { id, ecole_id: ECOLE.id, section, eleve_id, periode, texte, annee }]
  )));
  file = [];
  refuses = [];
  descendre();
}

// Les appréciations ÉCRITES : après une panne, une ligne vide (appréciation
// effacée) peut rester dans une période abandonnée, où elle n'a rien à montrer
// et n'est pas proposée au rangement.
const surLeServeur = () => [...serveur.appreciations.values()].filter((l) => l.texte)
  .map((l) => `${l.eleve_id} ${l.annee} ${l.periode} ${l.texte}`).sort();

function aucunTextePerdu(contexte) {
  for (const [, , eleve, , texte, annee] of DEPART) {
    const restes = [...serveur.appreciations.values()].filter((l) => l.eleve_id === eleve && l.annee === annee);
    assert.ok(restes.some((l) => String(l.texte).includes(texte)), `${contexte} : « ${texte} » perdu`);
  }
}

async function monter() {
  db = new sqlite.DatabaseSync(":memory:");
  for (const t of AppSchema.toJSON().tables) {
    db.exec(`CREATE TABLE ${t.name} (id TEXT PRIMARY KEY, ${t.columns.map((c) => c.name).join(", ")})`);
  }
  db.prepare("INSERT INTO ecoles (id, code, extra) VALUES (?, ?, ?)")
    .run(ECOLE.id, ECOLE.code, JSON.stringify({ anneeScolaire: ANNEE }));
  const url = (chemin) => new URL(chemin, import.meta.url).href;
  mock.module(url("../src/backend/powersync/client.js"), { namedExports: { getPowerSync: () => powerSync } });
  mock.module(url("../src/backend/powersync/tables.js"), {
    namedExports: {
      powerSyncConfigured: true,
      estCouvertHorsLigne: (table) => etat.horsLigne && TABLES.includes(table),
      // Ni notes ni appreciations n'ont de colonne jsonb : identité.
      parseJsonCols: (_table, ligne) => ligne,
      stringifyJsonCols: (_table, ligne) => ligne,
    },
  });
  mock.module(url("../src/supabaseClient.js"), { namedExports: { getSupabase: () => fauxClient } });
  // ecoleIdFromCode met l'uuid en cache dans localStorage.
  const stock = new Map();
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: { getItem: (k) => stock.get(k) ?? null, setItem: (k, v) => stock.set(k, String(v)) },
  });
  const { analyserRangement, appliquerMapping } = await import("../src/components/migration-periodes/migration-periodes-data.js");

  // Un rangement complet, tel que l'écran le fait, jusqu'au serveur et retour.
  return async function ranger() {
    const { orphelines } = await analyserRangement(ECOLE.code, {
      groupes: ["prescolaire", "primaire", "secondaire"], periodes: PERIODES, anneeCourante: ANNEE,
    });
    if (!orphelines.length) return null;
    const bilan = await appliquerMapping(ECOLE.code, proposerRangement(orphelines, PERIODES), CHOIX, PERIODES, ANNEE, formater);
    if (etat.horsLigne) { await envoyerFile(); descendre(); }
    return bilan;
  };
}

test("rangement des appréciations : rien n'est perdu ni répété, où que tombe la panne", { skip: ignore }, async (t) => {
  // Journal des refus (Sentry inactif) : attendu ici, inutile à l'écran.
  t.mock.method(console, "warn", () => {});
  t.mock.method(console, "error", () => {});
  const ranger = await monter();

  await t.test("les appréciations partent dans une table dont l'envoi s'arrête au premier refus", () => {
    // fusionnerDocs en dépend : sinon, fusion refusée = suppressions envoyées.
    assert.equal(TABLES_LIGNES_INDEPENDANTES.has("appreciations"), false);
  });

  for (const horsLigne of [false, true]) {
    const mode = horsLigne ? "hors ligne (file PowerSync)" : "en ligne";

    let ecritures = 0;
    await t.test(`${mode} : sans panne, une appréciation par élève et par période`, async () => {
      remettreAuDepart({ horsLigne });
      const bilan = await ranger();
      // e1 : 2, e2 : 1, e3 : 1, e4 : 1, e6 : 1 (la vide n'est pas annoncée).
      assert.deepEqual(bilan, { totalMaj: 1, appreciationsMaj: 6, nonTraitees: 0, erreurs: [] });
      assert.deepEqual(surLeServeur(), ARRIVEE);
      assert.equal(serveur.appreciations.size, ARRIVEE.length, "aucune ligne en trop, même vide");
      assert.deepEqual(refuses, []);
      ecritures = etat.ecritures;
      assert.ok(ecritures > 5, "le scénario passe bien par le serveur");
      assert.equal(await ranger(), null, "relancé : plus rien à ranger");
      assert.deepEqual(surLeServeur(), ARRIVEE);
    });

    for (const genre of ["refus", "coupure", "reponse-perdue"]) {
      await t.test(`${mode} : ${genre} à chacune des écritures, puis rangement repris`, async () => {
        for (let panneA = 1; panneA <= ecritures; panneA += 1) {
          const contexte = `${genre} à l'écriture ${panneA}/${ecritures}`;
          remettreAuDepart({ horsLigne, panneA, genre });
          await ranger();
          assert.ok(etat.ecritures >= panneA, `${contexte} : la panne a bien eu lieu`);
          aucunTextePerdu(contexte);
          // « Vérifier les notes de cette année », la panne réglée.
          for (let reprise = 0; reprise < 3 && await ranger(); reprise += 1) aucunTextePerdu(`${contexte}, reprise`);
          assert.deepEqual(surLeServeur(), ARRIVEE, contexte);
        }
      });
    }
  }

  await t.test("en ligne : la fusion refusée n'efface rien, et l'écran l'apprend", async () => {
    remettreAuDepart({ horsLigne: false });
    const avant = surLeServeur();
    // La RLS ignore les fusions (seules écritures à porter un texte).
    const vraiFrom = fauxClient.from;
    fauxClient.from = (table) => {
      const b = vraiFrom(table);
      if (table !== "appreciations") return b;
      const update = b.update;
      b.update = (row) => (row.texte ? { eq: async () => ({ error: null, count: 0, status: 204 }) } : update(row));
      return b;
    };
    try {
      const bilan = await ranger();
      assert.equal(bilan.erreurs.length, 3, "e1, e3 et e6");
      assert.match(bilan.erreurs[0], /Modification non enregistrée/);
      // Les lots de leurs anciennes périodes attendent la reprise ; T3 est passé.
      const sansT3 = (l) => !l.startsWith("e4 ");
      assert.deepEqual(surLeServeur().filter(sansT3), avant.filter(sansT3));
      assert.ok(surLeServeur().includes("e4 2025-2026 S2 Progrès."));
    } finally {
      fauxClient.from = vraiFrom;
    }
    await ranger();
    assert.deepEqual(surLeServeur(), ARRIVEE);
  });

  await t.test("hors ligne : appréciation du semestre écrite sur un autre poste, pas encore descendue", async () => {
    remettreAuDepart({ horsLigne: true });
    // Le serveur a déjà un S1 pour e1 ; le miroir de cet appareil l'ignore.
    serveur.appreciations.set("z1", { id: "z1", ecole_id: ECOLE.id, section: "college", eleve_id: "e1", periode: "S1", texte: "Avis du semestre.", annee: ANNEE });
    await ranger();
    assert.equal(refuses[0]?.op, "PATCH", "la fusion est refusée (unicité)");
    aucunTextePerdu("S1 inconnu de l'appareil");
    assert.equal(refuses.length, 1, "les suppressions ne sont pas parties");
    await ranger();
    assert.deepEqual(surLeServeur().filter((l) => l.startsWith("e1 2025")), [
      "e1 2025-2026 S1 1er trimestre : Bon début. 2e trimestre : Doit se reprendre. 1er semestre : Avis du semestre.",
    ]);
  });

  await t.test("hors ligne : ligne gardée disparue du miroir, rien n'est supprimé", async () => {
    remettreAuDepart({ horsLigne: true });
    const { fusionnerDocs } = await import("../src/backend/data-supabase.js");
    await assert.rejects(
      fusionnerDocs(ECOLE.code, "appreciationsCollege", { id: "absente", champs: { periode: "S1", texte: "x" }, supprimer: ["a1"] }),
      /Modification non enregistrée/,
    );
    assert.equal(file.length, 0);
    assert.ok(contenu("appreciations").has("a1"));
  });
});
