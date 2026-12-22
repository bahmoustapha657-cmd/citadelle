// « Mes écoles » : un enseignant qui travaille dans plusieurs écoles
// utilisant EduGest garde la session de ses autres écoles sur son téléphone
// (src/backend/ecoles-appareil.js) et passe de l'une à l'autre d'un appui
// (src/backend/ecoles-appareil-supabase.js). Aucun lien en base entre deux
// écoles : la direction de l'une ne peut pas entrer dans l'autre.
//
// Vérifie la liste (pure), puis l'ajout, le changement d'école et la
// déconnexion avec Supabase simulé : un refus laisse l'enseignant dans son
// école, un jeton de renouvellement n'est jamais gardé en double.
//
// Les tests avec Supabase simulé demandent les mocks de modules :
//   node --import tsx --experimental-test-module-mocks --test tests/ecoles-appareil.test.js
// `npm test` les passe. Sans ce drapeau, ils sont ignorés.
import test, { mock } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { AuthApiError, AuthRetryableFetchError } from "@supabase/supabase-js";
import {
  MAX_ECOLES_APPAREIL, autresEcoles, ecoleGardee, enregistrerEcole, ficheCompte, jetonsSession,
  noterChangement, oublierEcoles, remplacerSession, retirerEcole,
} from "../src/backend/ecoles-appareil.js";

const ignore = typeof mock.module !== "function"
  && "mocks de modules absents : lancer avec --experimental-test-module-mocks";

const CLE = "LC_ecoles_appareil";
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

const brut = () => JSON.parse(stock.get(CLE) || "null")?.comptes || [];
const jetons = (n) => ({ access_token: `acc-${n}`, refresh_token: `ref-${n}` });
const fiche = (uid, ecole) => ({ uid, compteId: `c-${uid}`, nom: "Enseignant fictif", login: "620000001", role: "enseignant", ecoleCode: ecole, ecoleNom: ecole });

// ── La liste (module pur) ─────────────────────────────────────────────

test("jetonsSession : les deux jetons, rien d'autre", () => {
  const s = { access_token: "a", refresh_token: "r", user: { id: "u", email: "x@y" }, expires_at: 1 };
  assert.deepEqual(jetonsSession(s), { access_token: "a", refresh_token: "r" });
  assert.equal(jetonsSession(null), null);
  assert.equal(jetonsSession({ access_token: "a" }), null);
  assert.equal(jetonsSession({ access_token: "", refresh_token: "r" }), null);
});

test("ficheCompte : ce que la liste affiche, sans jeton", () => {
  const f = ficheCompte({ uid: "u1", compteDocId: "c1", nom: "Prof", login: "620000001", role: "enseignant", schoolId: "ecole-a" }, { nom: "École A" });
  assert.deepEqual(f, { uid: "u1", compteId: "c1", nom: "Prof", login: "620000001", role: "enseignant", ecoleCode: "ecole-a", ecoleNom: "École A" });
  assert.equal(ficheCompte({ uid: "u1", schoolId: "ecole-a" }).ecoleNom, "ecole-a", "nom inconnu : le code");
});

test("ajout : le compte ouvert sans session, l'école ajoutée avec la sienne", () => {
  stock.clear();
  assert.deepEqual(autresEcoles("a"), []);
  assert.deepEqual(enregistrerEcole(fiche("a", "ecole-a"), fiche("b", "ecole-b"), { ...jetons("b"), user: { id: "b" } }), { ok: true });
  assert.deepEqual(brut().map((c) => [c.uid, c.session]), [["a", null], ["b", jetons("b")]]);
  assert.deepEqual(autresEcoles("a").map((c) => c.uid), ["b"]);
  assert.equal(autresEcoles("a")[0].session, undefined, "l'écran ne voit jamais de jeton");
  assert.deepEqual(ecoleGardee("a", "b").session, jetons("b"));
  assert.equal(ecoleGardee("a", "a"), null, "le compte ouvert n'est pas « gardé »");
});

test("une autre personne sur l'appareil ne voit rien, et sa liste repart d'elle", () => {
  stock.clear();
  enregistrerEcole(fiche("a", "ecole-a"), fiche("b", "ecole-b"), jetons("b"));
  assert.deepEqual(autresEcoles("x"), [], "un autre compte n'en voit aucune");
  assert.equal(ecoleGardee("x", "b"), null, "ni ne peut l'ouvrir");
  assert.equal(retirerEcole("x", "b"), null, "ni la retirer");
  assert.deepEqual(autresEcoles(null), []);
  enregistrerEcole(fiche("x", "ecole-x"), fiche("y", "ecole-y"), jetons("y"));
  assert.deepEqual(brut().map((c) => c.uid), ["x", "y"], "les écoles de A ne restent pas sous les yeux de X");
});

test("ajout : école déjà gardée remplacée, même compte refusé, plafond", () => {
  stock.clear();
  enregistrerEcole(fiche("a", "ecole-a"), fiche("b", "ecole-b"), jetons("b"));
  enregistrerEcole(fiche("a", "ecole-a"), fiche("b", "ecole-b"), jetons("b2"));
  assert.deepEqual(brut().map((c) => [c.uid, c.session]), [["a", null], ["b", jetons("b2")]]);
  assert.deepEqual(enregistrerEcole(fiche("a", "ecole-a"), fiche("a", "ecole-a"), jetons("a")), { erreur: "meme" });
  assert.deepEqual(enregistrerEcole(fiche("a", "ecole-a"), fiche("c", "ecole-c"), null), { erreur: "invalide" });
  for (let i = 3; i <= MAX_ECOLES_APPAREIL; i++) {
    assert.deepEqual(enregistrerEcole(fiche("a", "ecole-a"), fiche(`e${i}`, `ecole-${i}`), jetons(i)), { ok: true });
  }
  assert.equal(brut().length, MAX_ECOLES_APPAREIL);
  assert.deepEqual(enregistrerEcole(fiche("a", "ecole-a"), fiche("z", "ecole-z"), jetons("z")), { erreur: "max" });
  assert.deepEqual(enregistrerEcole(fiche("a", "ecole-a"), fiche("b", "ecole-b"), jetons("b3")), { ok: true }, "remplacer reste permis au plafond");
});

test("changement d'école : la session quittée est gardée, celle de l'école ouverte ne l'est plus", () => {
  stock.clear();
  enregistrerEcole(fiche("a", "ecole-a"), fiche("b", "ecole-b"), jetons("b"));
  assert.equal(remplacerSession("b", jetons("b-neuf")), true);
  assert.equal(remplacerSession("a", jetons("a-x")), false, "jamais une session pour le compte ouvert");
  assert.equal(noterChangement("a", { ...jetons("a"), user: {} }, "b", { ...fiche("b", "ecole-b"), nom: "Nom mis à jour" }), true);
  assert.deepEqual(brut().map((c) => [c.uid, c.session]), [["a", jetons("a")], ["b", null]]);
  assert.equal(brut()[1].nom, "Nom mis à jour");
  assert.deepEqual(autresEcoles("b").map((c) => c.uid), ["a"], "depuis B, A est l'autre école");
  assert.equal(noterChangement("b", null, "a"), false, "sans session quittée : rien ne change");
  assert.equal(noterChangement("b", jetons("b"), "inconnu"), false);
});

test("retrait et oubli", () => {
  stock.clear();
  enregistrerEcole(fiche("a", "ecole-a"), fiche("b", "ecole-b"), jetons("b"));
  enregistrerEcole(fiche("a", "ecole-a"), fiche("c", "ecole-c"), jetons("c"));
  assert.equal(retirerEcole("a", "a"), null, "le compte ouvert ne se retire pas");
  assert.deepEqual(retirerEcole("a", "b"), jetons("b"), "la session retirée est rendue, à fermer");
  assert.deepEqual(brut().map((c) => c.uid), ["a", "c"]);
  assert.deepEqual(retirerEcole("a", "c"), jetons("c"));
  assert.equal(stock.has(CLE), false, "plus d'autre école : plus rien de gardé");
  enregistrerEcole(fiche("a", "ecole-a"), fiche("b", "ecole-b"), jetons("b"));
  assert.deepEqual(oublierEcoles(), [jetons("b")]);
  assert.equal(stock.has(CLE), false);
  assert.deepEqual(oublierEcoles(), []);
});

test("stockage abîmé ou refusé : rien ne casse", () => {
  stock.clear();
  stock.set(CLE, "{pas du json");
  assert.deepEqual(autresEcoles("a"), []);
  stock.set(CLE, JSON.stringify({ comptes: [null, { uid: "" }, { uid: "a", session: null }] }));
  assert.deepEqual(autresEcoles("a"), []);
  stockageEnPanne = true;
  try {
    assert.deepEqual(autresEcoles("a"), []);
    assert.deepEqual(enregistrerEcole(fiche("a", "ecole-a"), fiche("b", "ecole-b"), jetons("b")), { ok: true });
    assert.deepEqual(oublierEcoles(), []);
  } finally {
    stockageEnPanne = false;
  }
});

// ── Avec Supabase simulé ──────────────────────────────────────────────

// Deux écoles fictives ; l'enseignant a un compte dans chacune (son numéro),
// un comptable de l'école B a un compte aussi.
const ECOLES = {
  "ecole-a": { nom: "École A", type_espace: "ecole" },
  "ecole-b": { nom: "École B", type_espace: "ecole", code_court: "baobab" },
  "620000001": { nom: "Espace perso", type_espace: "enseignant" },
};
const COMPTES = {
  "620000001.ecole-a": { uid: "u-a", mdp: "mdp-a", role: "enseignant", ecole: "ecole-a" },
  "620000001.ecole-b": { uid: "u-b", mdp: "mdp-b", role: "enseignant", ecole: "ecole-b" },
  "compta.ecole-b": { uid: "u-compta", mdp: "mdp-c", role: "comptable", ecole: "ecole-b" },
};
const parUid = (uid) => Object.entries(COMPTES).find(([, c]) => c.uid === uid);

// Serveur : sessions ouvertes, par jeton de renouvellement. Un jeton
// renouvelé est consommé (rotation, comme Supabase).
const serveur = { sessions: new Map(), n: 0, panneReseau: false, refusSetSessionPrincipal: false, desactives: new Set() };
function ouvrirSessionServeur(uid) {
  const n = ++serveur.n;
  const s = { access_token: `acc-${uid}-${n}`, refresh_token: `ref-${uid}-${n}` };
  serveur.sessions.set(s.refresh_token, uid);
  return s;
}
const erreurReseau = () => new AuthRetryableFetchError("Failed to fetch", 0);

function fauxClient({ principal = false } = {}) {
  const c = {
    session: null, autoRefresh: principal, appels: [],
    from: () => {
      let uid;
      const q = {
        select: () => q,
        eq: (col, v) => { if (col === "user_id") uid = v; return q; },
        maybeSingle: async () => {
          if (serveur.panneReseau) return { data: null, error: { message: "Failed to fetch" } };
          const [login, compte] = parUid(uid) || [];
          if (!compte) return { data: null, error: null };
          return {
            data: {
              id: `c-${uid}`, user_id: uid, login: login.split(".")[0], nom: "Enseignant fictif", role: compte.role,
              ecole_id: compte.ecole, statut: serveur.desactives.has(uid) ? "Inactif" : "Actif",
              extra: serveur.desactives.has(uid) ? { desactiveLe: "2026-12-18" } : {}, poste: null,
            },
            error: null,
          };
        },
      };
      return q;
    },
    rpc: async (nom, args) => {
      c.appels.push(nom);
      if (nom === "etat_ecole") {
        const code = Object.keys(ECOLES).find((k) => k === args.p_code || ECOLES[k].code_court === args.p_code);
        if (!code) return { data: [], error: null };
        const e = ECOLES[code];
        return { data: [{ code, nom: e.nom, code_court: e.code_court || null, type_espace: e.type_espace, actif: true, supprime: false, rattache: false }], error: null };
      }
      if (nom === "login_pour_telephone") return { data: null, error: null };
      if (nom === "login_pour_email") return { data: null, error: null };
      return { data: null, error: { message: `rpc ${nom} inattendue` } };
    },
    auth: {
      signInWithPassword: async ({ email, password }) => {
        if (serveur.panneReseau) return { data: {}, error: erreurReseau() };
        const compte = COMPTES[email.replace(/@edugest\.app$/, "")];
        if (!compte || compte.mdp !== password) return { data: {}, error: new AuthApiError("Invalid login credentials", 400, "invalid_credentials") };
        c.session = { ...ouvrirSessionServeur(compte.uid), user: { id: compte.uid } };
        return { data: { user: c.session.user, session: c.session }, error: null };
      },
      setSession: async (j) => {
        if (principal && serveur.refusSetSessionPrincipal) return { data: { user: null, session: null }, error: erreurReseau() };
        if (serveur.panneReseau) return { data: { user: null, session: null }, error: erreurReseau() };
        const uid = serveur.sessions.get(j.refresh_token);
        if (!uid) return { data: { user: null, session: null }, error: new AuthApiError("Invalid Refresh Token", 400, "refresh_token_not_found") };
        // Jeton d'accès « expiré » : renouvellement, l'ancien jeton est consommé.
        serveur.sessions.delete(j.refresh_token);
        c.session = { ...ouvrirSessionServeur(uid), user: { id: uid } };
        return { data: { user: c.session.user, session: c.session }, error: null };
      },
      getSession: async () => ({ data: { session: c.session }, error: null }),
      signOut: async () => {
        if (c.session) serveur.sessions.delete(c.session.refresh_token);
        c.session = null;
        return { error: null };
      },
      stopAutoRefresh: async () => { c.autoRefresh = false; },
      startAutoRefresh: async () => { c.autoRefresh = true; },
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
    },
  };
  return c;
}

let principal = fauxClient({ principal: true });
let mods;
async function monter() {
  if (mods) return mods;
  const url = (chemin) => new URL(chemin, import.meta.url).href;
  mock.module(url("../src/supabaseClient.js"), {
    namedExports: { getSupabase: () => principal, uidSessionEnregistree: () => principal.session?.user?.id || null, creerClientEphemere: () => fauxClient() },
  });
  mock.module(url("../src/backend.js"), {
    namedExports: {
      isSupabase: true,
      emailFor: (login, code) => `${login}.${code}@edugest.app`,
      superadminEmailFor: (login) => `${login}@superadmin.edugest.app`,
      etatEmailFor: (login) => `${login}@etat.edugest.app`,
    },
  });
  mock.module(url("../src/backend/powersync/tables.js"), { namedExports: { powerSyncConfigured: false } });
  mock.module(url("../src/backend/account-manage-supabase.js"), { namedExports: { invoke: async () => ({ ok: true }) } });
  mock.module(url("../src/backend/push-supabase.js"), { namedExports: { seDesabonnerDesPush: async () => {} } });
  const ecoles = await import("../src/backend/ecoles-appareil-supabase.js");
  const auth = await import("../src/backend/auth-supabase.js");
  const { default: i18n } = await import("../src/i18n/index.js");
  mods = { ecoles, auth, i18n };
  return mods;
}

// L'enseignant est connecté à l'école A (session de l'application).
const COMPTE_A = { uid: "u-a", compteDocId: "c-u-a", nom: "Enseignant fictif", login: "620000001", role: "enseignant", schoolId: "ecole-a" };
function connecterA() {
  stock.clear();
  serveur.sessions.clear();
  Object.assign(serveur, { panneReseau: false, refusSetSessionPrincipal: false, desactives: new Set() });
  principal = fauxClient({ principal: true });
  principal.session = { ...ouvrirSessionServeur("u-a"), user: { id: "u-a" } };
  stock.set("LC_compte_session", JSON.stringify(COMPTE_A));
}
const msg = (i18n, cle, params) => ({ message: i18n.t(`shell.schools.${cle}`, params) });

test("ajouter une école : code court, numéro écrit à sa façon, une fois pour toutes", { skip: ignore }, async () => {
  const { ecoles } = await monter();
  connecterA();
  const sessionA = principal.session;
  const f = await ecoles.ajouterEcole({ codeEcole: "baobab", identifiant: "+224 620 00 00 01", mdp: "mdp-b" }, COMPTE_A, { code: "ecole-a", nom: "École A" });
  assert.equal(f.ecoleNom, "École B");
  assert.equal(f.ecoleCode, "ecole-b", "le code d'origine, pas le code court");
  assert.equal(principal.session, sessionA, "l'enseignant reste dans l'école A");
  const [a, b] = brut();
  assert.deepEqual([a.uid, a.ecoleNom, a.session], ["u-a", "École A", null]);
  assert.equal(b.uid, "u-b");
  assert.equal(serveur.sessions.get(b.session.refresh_token), "u-b", "la session gardée reste ouverte côté serveur");
});

test("ajouter une école : refus qui ne gardent rien", { skip: ignore }, async () => {
  const { ecoles, i18n } = await monter();
  connecterA();
  const ajouter = (saisie, actuel = COMPTE_A) => ecoles.ajouterEcole(saisie, actuel, { code: "ecole-a", nom: "École A" });
  await assert.rejects(ajouter({ codeEcole: "ecole-b", identifiant: "620000001", mdp: "faux" }), { message: i18n.t("auth.wrongCredentials") });
  await assert.rejects(ajouter({ codeEcole: "ecole-inconnue", identifiant: "620000001", mdp: "mdp-b" }), msg(i18n, "errUnknownSchool"));
  await assert.rejects(ajouter({ codeEcole: "ecole-a", identifiant: "620000001", mdp: "mdp-a" }), msg(i18n, "errSameSchool"));
  await assert.rejects(ajouter({ codeEcole: "620000001", identifiant: "620000001", mdp: "x" }), msg(i18n, "errPersonalSpace"));
  await assert.rejects(ajouter({ codeEcole: "ecole-b", identifiant: "", mdp: "mdp-b" }), msg(i18n, "errMissing"));
  await assert.rejects(ajouter({ codeEcole: "ecole-b", identifiant: "620000001", mdp: "mdp-b" }, { ...COMPTE_A, role: "comptable" }), msg(i18n, "errNotTeacherHere"));
  const avant = serveur.sessions.size;
  await assert.rejects(ajouter({ codeEcole: "ecole-b", identifiant: "compta", mdp: "mdp-c" }), msg(i18n, "errNotTeacher"));
  assert.equal(serveur.sessions.size, avant, "la session du compte refusé est refermée");
  serveur.desactives.add("u-b");
  await assert.rejects(ajouter({ codeEcole: "ecole-b", identifiant: "620000001", mdp: "mdp-b" }), msg(i18n, "errDisabled"));
  serveur.desactives.clear();
  serveur.panneReseau = true;
  await assert.rejects(ajouter({ codeEcole: "ecole-b", identifiant: "620000001", mdp: "mdp-b" }), msg(i18n, "errNetwork"));
  assert.equal(stock.has(CLE), false, "rien n'est gardé");
});

test("changer d'école : un appui, puis retour, sans mot de passe", { skip: ignore }, async () => {
  const { ecoles } = await monter();
  connecterA();
  await ecoles.ajouterEcole({ codeEcole: "ecole-b", identifiant: "620000001", mdp: "mdp-b" }, COMPTE_A, { code: "ecole-a", nom: "École A" });
  const refA = principal.session.refresh_token;

  const compteB = await ecoles.ouvrirEcole("u-b", "u-a");
  assert.equal(compteB.uid, "u-b");
  assert.equal(principal.session.user.id, "u-b", "l'application est dans l'école B");
  assert.equal(principal.autoRefresh, true, "renouvellement automatique relancé");
  assert.equal(stock.get("LC_schoolId"), "ecole-b");
  assert.equal(JSON.parse(stock.get("LC_compte_session")).uid, "u-b", "compte mémorisé : B");
  const [a, b] = brut();
  assert.equal(a.session.refresh_token, refA, "la session de A est gardée telle quelle");
  assert.equal(b.session, null, "celle de B n'est plus gardée qu'une fois : dans l'application");
  assert.equal(serveur.sessions.get(principal.session.refresh_token), "u-b");

  await ecoles.ouvrirEcole("u-a", "u-b");
  assert.equal(principal.session.user.id, "u-a", "retour à l'école A");
  assert.equal(stock.get("LC_schoolId"), "ecole-a");
  assert.equal(brut()[0].session, null);
  assert.equal(serveur.sessions.get(brut()[1].session.refresh_token), "u-b");
});

test("changer d'école : session expirée ou compte désactivé, l'enseignant reste où il est", { skip: ignore }, async () => {
  const { ecoles, i18n } = await monter();
  connecterA();
  await ecoles.ajouterEcole({ codeEcole: "ecole-b", identifiant: "620000001", mdp: "mdp-b" }, COMPTE_A, { code: "ecole-a", nom: "École A" });
  const sessionA = principal.session;

  // Mot de passe changé ailleurs : la session gardée est fermée côté serveur.
  serveur.sessions.delete(brut()[1].session.refresh_token);
  await assert.rejects(ecoles.ouvrirEcole("u-b", "u-a"), msg(i18n, "errExpired"));
  assert.equal(principal.session, sessionA, "session de l'application intacte");
  assert.equal(stock.has(CLE), false, "l'école expirée est retirée : à ajouter de nouveau");

  await ecoles.ajouterEcole({ codeEcole: "ecole-b", identifiant: "620000001", mdp: "mdp-b" }, COMPTE_A, { code: "ecole-a", nom: "École A" });
  serveur.desactives.add("u-b");
  await assert.rejects(ecoles.ouvrirEcole("u-b", "u-a"), msg(i18n, "errDisabled"));
  assert.equal(principal.session, sessionA);
  assert.deepEqual(autresEcoles("u-a"), [], "compte désactivé : école retirée");

  await assert.rejects(ecoles.ouvrirEcole("u-inconnu", "u-a"), msg(i18n, "errExpired"));
  await assert.rejects(ecoles.ouvrirEcole("u-b", "u-x"), msg(i18n, "errExpired"), "un autre compte n'ouvre pas les écoles de A");
});

test("changer d'école : réseau perdu au dernier moment, rien n'est perdu", { skip: ignore }, async () => {
  const { ecoles, i18n } = await monter();
  connecterA();
  await ecoles.ajouterEcole({ codeEcole: "ecole-b", identifiant: "620000001", mdp: "mdp-b" }, COMPTE_A, { code: "ecole-a", nom: "École A" });
  const sessionA = principal.session;

  serveur.refusSetSessionPrincipal = true;
  await assert.rejects(ecoles.ouvrirEcole("u-b", "u-a"), msg(i18n, "errNetwork"));
  assert.equal(principal.session, sessionA, "toujours dans l'école A");
  assert.equal(principal.autoRefresh, true, "renouvellement automatique relancé");
  assert.equal(JSON.parse(stock.get("LC_compte_session")).uid, "u-a", "compte mémorisé remis");
  const b = brut()[1];
  assert.equal(serveur.sessions.get(b.session.refresh_token), "u-b", "la session renouvelée de B est celle gardée");
  assert.equal(brut()[0].session, null);

  serveur.refusSetSessionPrincipal = false;
  serveur.panneReseau = true;
  await assert.rejects(ecoles.ouvrirEcole("u-b", "u-a"), msg(i18n, "errNetwork"));
  assert.equal(autresEcoles("u-a").length, 1, "une panne de réseau ne retire pas l'école");
  serveur.panneReseau = false;
  await ecoles.ouvrirEcole("u-b", "u-a");
  assert.equal(principal.session.user.id, "u-b");
});

test("retirer une école ou se déconnecter : l'appareil oublie, les sessions sont fermées", { skip: ignore }, async () => {
  const { ecoles, auth } = await monter();
  connecterA();
  await ecoles.ajouterEcole({ codeEcole: "ecole-b", identifiant: "620000001", mdp: "mdp-b" }, COMPTE_A, { code: "ecole-a", nom: "École A" });
  const refB = brut()[1].session.refresh_token;
  await ecoles.retirerEcoleAppareil("u-b", "u-a");
  assert.equal(stock.has(CLE), false);
  assert.equal([...serveur.sessions.values()].includes("u-b"), false, "session de B fermée");
  assert.equal(serveur.sessions.has(refB), false);

  await ecoles.ajouterEcole({ codeEcole: "ecole-b", identifiant: "620000001", mdp: "mdp-b" }, COMPTE_A, { code: "ecole-a", nom: "École A" });
  await auth.signOut();
  assert.equal(stock.has(CLE), false, "« Se déconnecter » oublie toutes les écoles");
  assert.equal([...serveur.sessions.values()].includes("u-b"), false, "et ferme leurs sessions");
  assert.equal(principal.session, null);
});

// ── L'écran ───────────────────────────────────────────────────────────

const source = (chemin) => readFileSync(new URL(chemin, import.meta.url), "utf8");

test("écran : « Mes écoles » dans le menu du portail enseignant, ouvert dans la fenêtre des espaces", () => {
  const menu = source("../src/components/portail-enseignant/PortailMenu.jsx");
  assert.match(menu, /id: "ecoles", icon: "🏫", libelle: t\("teacher\.tabs\.mySchools"\)/);
  assert.match(menu, /id === "ecoles"\) ouvrirMesEcoles\(\)/);
  const espaces = source("../src/components/app/EspacesUtilisateur.jsx");
  assert.match(espaces, /addEventListener\(EVENEMENT_MES_ECOLES/);
  assert.match(espaces, /<MesEcoles/);
  assert.match(source("../src/App.jsx"), /<EspacesUtilisateur utilisateur=\{utilisateur\} schoolInfo=\{schoolInfo\} \/>/);
});

test("traductions : les textes de « Mes écoles » existent dans les trois langues", () => {
  const fr = JSON.parse(source("../src/i18n/locales/fr.json"));
  for (const langue of ["fr", "en", "ar"]) {
    const l = JSON.parse(source(`../src/i18n/locales/${langue}.json`));
    assert.ok(l.teacher.tabs.mySchools, `${langue} : teacher.tabs.mySchools`);
    assert.deepEqual(Object.keys(l.shell.schools).sort(), Object.keys(fr.shell.schools).sort(), `${langue} : shell.schools`);
    for (const [cle, texte] of Object.entries(l.shell.schools)) {
      const attendus = (fr.shell.schools[cle].match(/\{\{\w+\}\}/g) || []).sort();
      assert.deepEqual((texte.match(/\{\{\w+\}\}/g) || []).sort(), attendus, `${langue} : variables de shell.schools.${cle}`);
    }
  }
});
