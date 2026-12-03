// Miroir hors ligne : une base locale PAR COMPTE (powersync/proprietaire.js,
// powersync/client.js). Le même compte qui revient ne re-télécharge rien ; un
// autre compte ouvre SA base, sans vider celle du précédent (poste partagé,
// changement d'espace) ; le compte du miroir d'avant la mise à jour le garde.
// @powersync/web, le schéma et le connecteur sont simulés ; proprietaire.js
// est le vrai.
//
// Les tests du client exigent les mocks de modules du test runner :
//   node --import tsx --experimental-test-module-mocks --test tests/miroir-proprietaire.test.js
// `npm test` le passe. Sans ce drapeau, ils sont ignorés.
import test, { mock } from "node:test";
import assert from "node:assert/strict";
import { FICHIER_HISTORIQUE, fichierMiroir } from "../src/backend/powersync/proprietaire.js";

const ignore = typeof mock.module !== "function"
  && "mocks de modules absents : lancer avec --experimental-test-module-mocks";

const stock = new Map();
let stockageEnPanne = false;
Object.defineProperty(globalThis, "localStorage", {
  configurable: true,
  value: {
    getItem: (k) => {
      if (stockageEnPanne) throw new Error("SecurityError");
      return stock.has(k) ? stock.get(k) : null;
    },
    setItem: (k, v) => {
      if (stockageEnPanne) throw new Error("SecurityError");
      stock.set(k, String(v));
    },
    removeItem: (k) => stock.delete(k),
  },
});

test("fichierMiroir : appareil neuf, une base par compte", () => {
  stock.clear();
  assert.equal(fichierMiroir("a"), "edugest-a.sqlite");
  assert.equal(fichierMiroir("b"), "edugest-b.sqlite");
  assert.equal(fichierMiroir(null), FICHIER_HISTORIQUE, "sans compte : la base historique, vide");
});

test("fichierMiroir : appareil mis à jour, la base historique reste à son compte", () => {
  stock.clear();
  stock.set("LC_powersync_proprietaire", "a");
  assert.equal(fichierMiroir("b"), "edugest-b.sqlite");
  stock.set("LC_powersync_proprietaire", "b");
  assert.equal(fichierMiroir("a"), FICHIER_HISTORIQUE, "le compte d'avant la mise à jour garde ses données");
  assert.equal(fichierMiroir("b"), "edugest-b.sqlite", "fixé une fois pour toutes");
});

test("fichierMiroir : stockage indisponible, jamais deux comptes sur la même base", () => {
  stock.clear();
  stockageEnPanne = true;
  try {
    assert.equal(fichierMiroir("a"), "edugest-a.sqlite");
    assert.equal(fichierMiroir("b"), "edugest-b.sqlite");
  } finally {
    stockageEnPanne = false;
  }
});

const appels = [];
class FausseBase {
  constructor(options) {
    this.fichier = options.database.dbFilename;
    appels.push(["ouvre", this.fichier]);
  }
  async connect() { appels.push(["connect", this.fichier]); }
  async disconnect() { appels.push(["disconnect", this.fichier]); }
  async close() { appels.push(["ferme", this.fichier]); }
  async disconnectAndClear() { appels.push(["VIDE", this.fichier]); }
  onChange(gestion, options) {
    appels.push(["onChange", this.fichier, options.tables]);
    this.gestion = gestion;
    return () => appels.push(["stop", this.fichier]);
  }
}

async function monter() {
  const url = (chemin) => new URL(chemin, import.meta.url).href;
  mock.module("@powersync/web", { namedExports: { PowerSyncDatabase: FausseBase } });
  mock.module(url("../src/backend/powersync/schema.js"), { namedExports: { AppSchema: {} } });
  mock.module(url("../src/backend/powersync/connector.js"), {
    namedExports: {
      SupabaseConnector: class {},
      // Renvoi des saisies de côté : noté, et réputé réussi.
      envoyerSaisiesDeCote: async (uid) => { appels.push(["renvoi", uid]); stock.delete("LC_saisies_de_cote"); return 0; },
      // Notes et absences refusées gardées (a-renvoyer.js) : aucune ici.
      renvoyerSaisiesRefusees: async () => null,
      retirerSaisieRefusee: async () => false,
    },
  });
  mock.module(url("../src/backend/powersync/tables.js"), { namedExports: { powerSyncConfigured: true } });
  return import("../src/backend/powersync/client.js");
}

const proprietaire = () => stock.get("LC_powersync_proprietaire") ?? null;
const raz = () => { appels.length = 0; };
const HIST = FICHIER_HISTORIQUE;

test("une base locale par compte sur l'appareil", { skip: ignore }, async (t) => {
  // Appareil mis à jour : son unique miroir d'avant appartient à u1.
  stock.clear();
  stock.set("LC_powersync_proprietaire", "u1");
  const client = await monter();

  await t.test("avant toute connexion : la base du dernier compte, gardée à sa connexion", async () => {
    raz();
    client.getPowerSync();
    await client.connectPowerSync("u1");
    assert.deepEqual(appels, [["ouvre", HIST], ["connect", HIST]]);
    assert.equal(proprietaire(), "u1");
  });

  await t.test("appels répétés pour le même compte : une seule connexion", async () => {
    raz();
    await client.connectPowerSync("u1");
    assert.deepEqual(appels, []);
  });

  await t.test("déconnexion puis retour du même compte : même base, rien de vidé", async () => {
    raz();
    await client.disconnectPowerSync();
    await client.connectPowerSync("u1");
    assert.deepEqual(appels, [["disconnect", HIST], ["connect", HIST]]);
  });

  await t.test("un autre compte : il ouvre SA base, celle du précédent est fermée sans être vidée", async () => {
    raz();
    await client.disconnectPowerSync();
    await client.connectPowerSync("u2");
    assert.deepEqual(appels, [
      ["disconnect", HIST], ["disconnect", HIST], ["ferme", HIST],
      ["ouvre", "edugest-u2.sqlite"], ["connect", "edugest-u2.sqlite"],
    ]);
    assert.equal(proprietaire(), "u2");
  });

  await t.test("le premier compte revient : il retrouve sa base, rien à re-télécharger", async () => {
    raz();
    await client.disconnectPowerSync();
    await client.connectPowerSync("u1");
    assert.deepEqual(appels, [
      ["disconnect", "edugest-u2.sqlite"], ["disconnect", "edugest-u2.sqlite"], ["ferme", "edugest-u2.sqlite"],
      ["ouvre", HIST], ["connect", HIST],
    ]);
    assert.equal(appels.some(([quoi]) => quoi === "VIDE"), false);
  });

  await t.test("déconnexion et connexion lancées sans attendre : l'ordre est tenu", async () => {
    raz();
    const a = client.disconnectPowerSync();
    const b = client.connectPowerSync("u3");
    await Promise.all([a, b]);
    assert.deepEqual(appels, [
      ["disconnect", HIST], ["disconnect", HIST], ["ferme", HIST],
      ["ouvre", "edugest-u3.sqlite"], ["connect", "edugest-u3.sqlite"],
    ]);
  });

  await t.test("saisies mises de côté par l'ancienne version : renvoyées au retour de leur auteur", async () => {
    stock.set("LC_saisies_de_cote", JSON.stringify({ comptable: [{ op: "PUT", table: "paiements", id: "p1", opData: {} }] }));
    raz();
    await client.disconnectPowerSync();
    await client.connectPowerSync("comptable");
    await new Promise((fin) => setTimeout(fin, 0));
    assert.deepEqual(appels.at(-1), ["renvoi", "comptable"]);
    assert.equal(stock.has("LC_saisies_de_cote"), false);
  });

  await t.test("ecouterTables : suit la base du compte connecté, puis s'arrête", async () => {
    let recus = 0;
    raz();
    const arreter = client.ecouterTables(["notes"], () => { recus += 1; });
    assert.deepEqual(appels, [["onChange", "edugest-comptable.sqlite", ["notes"]]]);
    await client.disconnectPowerSync();
    await client.connectPowerSync("u1");
    assert.deepEqual(appels.slice(-3), [["stop", "edugest-comptable.sqlite"], ["onChange", HIST, ["notes"]], ["connect", HIST]]);
    client.getPowerSync().gestion.onChange({ changedTables: ["notes"] });
    arreter();
    assert.equal(recus, 1);
    assert.deepEqual(appels.at(-1), ["stop", HIST]);
  });
});
