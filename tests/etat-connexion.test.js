// Connexion d'un agent de l'État : code « etat », aucune école, aucune table
// lue en dehors de la fonction SQL de son accès.
import test, { mock } from "node:test";
import assert from "node:assert/strict";
import { CODE_ETAT, estAgentEtat, estCodeHorsEcole, sansEcole } from "../src/session-etat.js";

const stock = new Map();
globalThis.localStorage = {
  getItem: (k) => (stock.has(k) ? stock.get(k) : null), setItem: (k, v) => stock.set(k, String(v)), removeItem: (k) => stock.delete(k),
};

const AGENT = { id: "a1", login: "dpe.test", nom: "Agent Test", fonction: "Directeur", niveau: "dpe", territoire_id: "t1", territoire: "Boké", premiere_co: true };
const etat = { acces: { data: [AGENT], error: null }, compte: null, appels: [], email: "" };
const requete = (table) => {
  etat.appels.push(table);
  const q = { select: () => q, eq: () => q, update: () => q, maybeSingle: async () => ({ data: etat.compte, error: null }) };
  return q;
};
const faux = {
  from: requete,
  rpc: async (nom) => { etat.appels.push(`rpc:${nom}`); return nom === "etat_mon_acces" ? etat.acces : { data: null, error: null }; },
  auth: {
    signInWithPassword: async ({ email }) => { etat.email = email; return { data: { user: { id: "u1" } }, error: null }; },
    signOut: async () => { etat.appels.push("signOut"); return { error: null }; },
    updateUser: async () => ({ error: null }),
    getUser: async () => ({ data: { user: { id: "u1" } } }),
  },
};
const raz = (plus = {}) => Object.assign(etat, { acces: { data: [AGENT], error: null }, compte: null, appels: [], email: "" }, plus);

const ignore = typeof mock.module === "function" ? false : "nécessite --experimental-test-module-mocks (npm test)";

test("connexion d'un agent de l'État", { skip: ignore }, async (t) => {
  const url = (chemin) => new URL(chemin, import.meta.url).href;
  mock.module(url("../src/supabaseClient.js"), {
    namedExports: { getSupabase: () => faux, uidSessionEnregistree: () => null, creerClientEphemere: () => faux },
  });
  mock.module(url("../src/backend/powersync/tables.js"), { namedExports: { powerSyncConfigured: false, estCouvertHorsLigne: () => false } });
  const { etatLogin, superadminLogin } = await import("../src/backend/auth-supabase.js");

  await t.test("le compte porte son territoire et le code « etat », jamais une école", async () => {
    raz();
    const { ok, data } = await etatLogin({ login: " DPE.Test ", mdp: "x" });
    assert.equal(ok, true);
    assert.equal(etat.email, "dpe.test@etat.edugest.app");
    assert.equal(estAgentEtat(data.compte), true);
    assert.deepEqual(
      [data.compte.schoolId, data.compte.niveauEtat, data.compte.territoireId, data.compte.territoire, data.compte.premiereCo],
      [CODE_ETAT, "dpe", "t1", "Boké", true],
    );
    assert.deepEqual(etat.appels, ["comptes", "rpc:etat_mon_acces"], "ni élève, ni école lue");
  });

  await t.test("agent désactivé : aucune ligne, la session est refermée", async () => {
    raz({ acces: { data: [], error: null } });
    const { ok } = await etatLogin({ login: "dpe.test", mdp: "x" });
    assert.equal(ok, false);
    assert.ok(etat.appels.includes("signOut"));
  });

  await t.test("base pas encore migrée : compte introuvable, pas une panne", async () => {
    raz({ acces: { data: null, error: { code: "PGRST202", message: "absente" } } });
    const { ok, data } = await etatLogin({ login: "dpe.test", mdp: "x" });
    assert.equal(ok, false);
    assert.match(data.error, /introuvable|not found/i);
  });

  await t.test("serveur muet : connexion interrompue, pas « compte introuvable »", async () => {
    raz({ acces: { data: null, error: { code: "", message: "Failed to fetch" } } });
    const { data } = await etatLogin({ login: "dpe.test", mdp: "x" });
    assert.doesNotMatch(data.error, /introuvable/i);
  });

  await t.test("un compte d'école n'interroge jamais l'accès de l'État", async () => {
    raz({ compte: { id: "c1", login: "sa", role: "superadmin", nom: "SA" } });
    const { data } = await superadminLogin({ login: "sa", mdp: "x" });
    assert.equal(data.compte.role, "superadmin");
    assert.equal(etat.appels.includes("rpc:etat_mon_acces"), false);
  });

  await t.test("premier mot de passe : levé chez l'agent, pas dans les comptes d'école", async () => {
    const { changerMotDePassePerso } = await import("../src/backend/account-manage-supabase.js");
    raz();
    await changerMotDePassePerso("motdepasse-test", { agentEtat: true });
    assert.deepEqual(etat.appels, ["signOut", "rpc:etat_mot_de_passe_change"]);
    raz();
    await changerMotDePassePerso("motdepasse-test");
    assert.deepEqual(etat.appels, ["signOut", "comptes"]);
  });
});

test("codes sans école", () => {
  assert.deepEqual([null, "", "superadmin", "etat", "baobab"].map(sansEcole), [true, true, true, true, false]);
  assert.equal(estCodeHorsEcole(""), false);
});
