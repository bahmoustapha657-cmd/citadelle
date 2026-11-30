// Envoi d'une transaction de la file hors ligne (envoi-transaction.js) et
// remise à jour du périmètre enseignant côté serveur (perimetre-supabase.js).
//
// Le second groupe a besoin des mocks de modules du test runner :
//   node --import tsx --experimental-test-module-mocks --test tests/envoi-transaction.test.js
// `npm test` le passe. Sans ce drapeau, seuls les tests sans mock s'exécutent.
import test, { mock } from "node:test";
import assert from "node:assert/strict";
import { envoyerTransaction } from "../src/backend/powersync/envoi-transaction.js";

const op = (id, table = "notes", type = "PUT") => ({ id, table, op: type });
const refus = (message = "new row violates row-level security policy") => Object.assign(new Error(message), { status: 403 });
const passagere = () => Object.assign(new Error("Failed to fetch"), { status: 0 });

// `reponses` : id → suite d'issues (null = accepté, Error = refusé), une par envoi.
function scenario(reponses = {}, { reparer = null } = {}) {
  const envoyes = [];
  const refuses = [];
  const reparations = [];
  const options = {
    envoyer: async (o) => {
      envoyes.push(o.id);
      const issue = (reponses[o.id] || []).shift();
      if (issue) throw issue;
    },
    estPassagere: (err) => err?.status === 0,
    surRefus: async (o, err) => { refuses.push([o.id, err.message]); },
    reparer: reparer && (async (o, err) => { reparations.push(o.id); return reparer(o, err); }),
  };
  return { envoyes, refuses, reparations, options };
}

test("transaction : une note refusée n'emporte plus les autres notes", async () => {
  const s = scenario({ n2: [refus()] });
  const n = await envoyerTransaction([op("n1"), op("n2"), op("n3"), op("a1", "absences")], s.options);
  assert.equal(n, 1);
  assert.deepEqual(s.envoyes, ["n1", "n2", "n3", "a1"]);
  assert.deepEqual(s.refuses.map(([id]) => id), ["n2"]);
});

test("transaction : ailleurs, une écriture refusée arrête la transaction, comme avant", async () => {
  // Fiche puis encaissement : le second dépend du premier.
  const s = scenario({ e1: [refus("inscription refusée")] });
  const n = await envoyerTransaction([op("e1", "eleves"), op("p1", "paiements")], s.options);
  assert.equal(n, 1);
  assert.deepEqual(s.envoyes, ["e1"]);
  assert.deepEqual(s.refuses, [["e1", "inscription refusée"]]);
});

test("transaction : un incident passager lève (PowerSync rejouera), rien n'est abandonné", async () => {
  const s = scenario({ n2: [passagere()] });
  await assert.rejects(envoyerTransaction([op("n1"), op("n2"), op("n3")], s.options), /Failed to fetch/);
  assert.deepEqual(s.envoyes, ["n1", "n2"]);
  assert.deepEqual(s.refuses, []);
});

test("transaction : périmètre remis à jour → la note refusée est renvoyée une fois, et passe", async () => {
  const s = scenario({ n1: [refus()] }, { reparer: () => true });
  assert.equal(await envoyerTransaction([op("n1"), op("n2")], s.options), 0);
  assert.deepEqual(s.envoyes, ["n1", "n1", "n2"]);
  assert.deepEqual(s.reparations, ["n1"]);
  assert.deepEqual(s.refuses, []);
});

test("transaction : refusée encore après la remise à jour → gardée et signalée, une seule fois", async () => {
  const s = scenario({ n1: [refus(), refus("toujours refusée")] }, { reparer: () => true });
  assert.equal(await envoyerTransaction([op("n1"), op("n2")], s.options), 1);
  assert.deepEqual(s.envoyes, ["n1", "n1", "n2"]);
  assert.deepEqual(s.refuses, [["n1", "toujours refusée"]]);
});

test("transaction : rien à remettre à jour, ou échec de la remise à jour → pas de second envoi", async () => {
  for (const reparer of [() => false, () => { throw new Error("hors ligne"); }]) {
    const s = scenario({ n1: [refus()] }, { reparer });
    assert.equal(await envoyerTransaction([op("n1")], s.options), 1);
    assert.deepEqual(s.envoyes, ["n1"]);
  }
});

test("transaction : la remise à jour du périmètre ne vise que les notes et les absences", async () => {
  const s = scenario({ p1: [refus()] }, { reparer: () => true });
  await envoyerTransaction([op("p1", "paiements")], s.options);
  assert.deepEqual(s.reparations, []);
  assert.deepEqual(s.envoyes, ["p1"]);
});

// ── Appel de l'Edge Function (perimetre-supabase.js) ────────────────────────

const ignore = typeof mock.module !== "function"
  && "mocks de modules absents : lancer avec --experimental-test-module-mocks";

test("périmètre serveur : au plus un appel par quart d'heure, forcé au plus toutes les 30 s", { skip: ignore }, async () => {
  const appels = [];
  let reponse = { data: { ok: true, enseignant: true, ajouts: 2 }, error: null };
  const module = mock.module(new URL("../src/supabaseClient.js", import.meta.url).href, {
    namedExports: {
      getSupabase: () => ({
        functions: { invoke: async (nom, { body }) => { appels.push([nom, body.action]); return reponse; } },
      }),
    },
  });
  const maintenant = mock.method(Date, "now", () => 1_000_000);
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: { onLine: true } });
  try {
    const { rafraichirPerimetre, _reinitialiserPerimetre } = await import("../src/backend/perimetre-supabase.js");
    _reinitialiserPerimetre();

    // Deux appels simultanés : une seule requête.
    const [a, b] = await Promise.all([rafraichirPerimetre(), rafraichirPerimetre()]);
    assert.deepEqual(appels, [["account-manage", "perimetre"]]);
    assert.equal(a.ajouts, 2);
    assert.equal(b, a);

    // Ouverture du portail peu après : rien.
    assert.equal(await rafraichirPerimetre(), null);
    // Note refusée dans les 30 s : le dernier résultat, sans appel.
    assert.equal((await rafraichirPerimetre({ force: true })).ajouts, 2);
    assert.equal(appels.length, 1);

    // 31 s plus tard, forcé : nouvel appel.
    maintenant.mock.mockImplementation(() => 1_031_000);
    reponse = { data: { ok: true, enseignant: true, ajouts: 0 }, error: null };
    assert.equal((await rafraichirPerimetre({ force: true })).ajouts, 0);
    assert.equal(appels.length, 2);

    // Hors ligne, ou réponse en erreur : null, sans lever.
    maintenant.mock.mockImplementation(() => 9_000_000);
    Object.defineProperty(globalThis, "navigator", { configurable: true, value: { onLine: false } });
    assert.equal(await rafraichirPerimetre({ force: true }), null);
    assert.equal(appels.length, 2);
    Object.defineProperty(globalThis, "navigator", { configurable: true, value: { onLine: true } });
    reponse = { data: null, error: new Error("Function not found") };
    assert.equal(await rafraichirPerimetre({ force: true }), null);
    assert.equal(appels.length, 3);
  } finally {
    maintenant.mock.restore();
    module.restore();
  }
});
