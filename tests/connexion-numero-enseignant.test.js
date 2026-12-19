// Connexion d'un enseignant par le numéro de téléphone de sa fiche
// (migration 20261130214548_connexion_numero_enseignant.sql). Les comptes
// créés avant les identifiants par numéro ont un identifiant inventé
// (« prenom.nom ») que l'enseignant oublie : il peut taper son numéro à la
// place. L'ancien identifiant marche toujours, rien ne change pour lui.
//
// Vérifie : la migration (normalisation SQL identique à numeroNational,
// recherche limitée au seul compte enseignant actif de l'école, droits), puis
// la connexion avec Supabase simulé (numéro écrit à sa façon, doublon
// désactivé au numéro, base pas encore migrée…).
//
// Les tests avec Supabase simulé demandent les mocks de modules :
//   node --import tsx --experimental-test-module-mocks --test tests/connexion-numero-enseignant.test.js
// `npm test` les passe. Sans ce drapeau, ils sont ignorés.
import test, { mock } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { numeroNational } from "../src/comptes-parents.js";
import { coordonneesEnseignant } from "../src/comptes-enseignants.js";

const ignore = typeof mock.module !== "function"
  && "mocks de modules absents : lancer avec --experimental-test-module-mocks";

// ── Migration ──────────────────────────────────────────────────────────

const dossier = new URL("../supabase/migrations/", import.meta.url);
const migrations = readdirSync(dossier).filter((f) => f.endsWith(".sql")).sort();
const lire = (f) => readFileSync(new URL(f, dossier), "utf8");
const MIGRATION = lire(migrations.find((f) => f.endsWith("_connexion_numero_enseignant.sql")));
// Dernière définition d'une fonction, toutes migrations confondues : c'est
// elle qui est en production après le déploiement. Sans les commentaires.
function derniereDefinition(nom) {
  const motif = new RegExp(`create (?:or replace )?function (?:"?public"?\\.)?"?${nom}"?\\([\\s\\S]*?\\$\\$;`, "gi");
  const toutes = migrations.flatMap((f) => lire(f).match(motif) || []);
  assert.ok(toutes.length, `${nom} introuvable`);
  return toutes.at(-1).replace(/--.*$/gm, "");
}

// Rejoue numero_national_guinee telle qu'écrite dans la migration : ses
// regexp_replace dans l'ordre où ils s'appliquent (appels imbriqués :
// l'intérieur s'écrit en premier), puis le test de validité. Comme
// PostgreSQL : sans « g », seule la 1re occurrence est remplacée ; « . »
// attrape aussi le retour à la ligne (d'où le drapeau « s »).
function normaliserCommeLaBase(brut) {
  const corps = derniereDefinition("numero_national_guinee");
  const etapes = [...corps.matchAll(/'([^']*)', '([^']*)'(?:, '([a-z]+)')?\)/g)];
  assert.equal(etapes.length, 5, "5 regexp_replace attendus");
  const [, valide] = corps.match(/when d ~ '([^']+)' then d end/) || [];
  assert.ok(valide, "test de validité introuvable");
  let d = brut ?? "";
  for (const [, motif, par, options = ""] of etapes) d = d.replace(new RegExp(motif, `s${options}`), par);
  return new RegExp(valide).test(d) ? d : null;
}

test("migration : la base lit un numéro exactement comme l'application", () => {
  const saisies = [
    "620000001", "620 00 00 01", "+224 620 00 00 01", "00224620000001", "224620000001", "620-00-00-01",
    "(+224) 620.00.00.01", " 620000001 ", "+00224620000001", "00 224 620 00 00 01", "tel: 620000001",
    // Plusieurs numéros : le premier.
    "620000001 / 660000002", "620000001 ou 660000002", "620000001 OU 660000002", "620000001;66",
    "620000001, 660000002", "620000001\n/660000002", "Ou 620000001",
    // Irrécupérables : null des deux côtés.
    "", null, "abc", "720000001", "62000000", "6200000011", "620+000001", "++224620000001",
    "620000001|660000002", "620000001ou660000002", "+ 620000001", "a\n620000001",
  ];
  for (const s of saisies) assert.equal(normaliserCommeLaBase(s), numeroNational(s) ?? null, JSON.stringify(s));
});

test("migration : un seul compte enseignant ACTIF de l'école, trouvé par le numéro de sa fiche", () => {
  const f = derniereDefinition("login_pour_telephone");
  assert.match(f, /language sql stable security definer/);
  assert.match(f, /set search_path to 'public'/);
  assert.match(f, /c\.ecole_id = public\.ecole_id_par_code\(p_code\)/, "école du code saisi (code court compris)");
  assert.match(f, /join enseignants e on e\.id = c\.enseignant_id and e\.ecole_id = c\.ecole_id/, "fiche de la même école");
  assert.match(f, /c\.role = 'enseignant'/, "ni parent, ni personnel");
  assert.match(f, /coalesce\(c\.statut, 'Actif'\) = 'Actif'/, "compte désactivé écarté");
  assert.match(f, /btrim\(coalesce\(p_numero, ''\)\) ~ '\^6\[0-9\]\{8\}\$'/, "seulement un numéro national");
  assert.match(f, /c\.login <> btrim\(p_numero\)/, "le compte AU numéro est déjà essayé par la connexion");
  assert.match(f, /having count\(\*\) = 1/, "deux fiches au même numéro : personne");
  // Le numéro de la fiche : téléphone, sinon contact — comme le reste de l'app.
  assert.match(f, /coalesce\(public\.numero_national_guinee\(e\.extra ->> 'telephone'\),\s*public\.numero_national_guinee\(e\.contact\)\)/);
  assert.equal(coordonneesEnseignant({ telephone: "", contact: "+224 620 00 00 01" }).telephone, "620000001");
  assert.equal(coordonneesEnseignant({ telephone: "620000002", contact: "620000001" }).telephone, "620000002");
});

test("migration : droits — la recherche publique, la normalisation interne", () => {
  assert.match(MIGRATION, /revoke all on function public\.login_pour_telephone\(text, text\) from public, anon, authenticated;/);
  assert.match(MIGRATION, /grant execute on function public\.login_pour_telephone\(text, text\) to anon, authenticated, service_role;/);
  assert.match(MIGRATION, /revoke all on function public\.numero_national_guinee\(text\) from public, anon, authenticated;/);
  assert.match(MIGRATION, /grant execute on function public\.numero_national_guinee\(text\) to service_role;/);
  assert.doesNotMatch(MIGRATION, /grant execute on function public\.numero_national_guinee\(text\) to [^;]*\b(?:anon|authenticated)\b/);
  // Appliquée après la migration qui crée ecole_id_par_code.
  const ici = migrations.findIndex((f) => f.endsWith("_connexion_numero_enseignant.sql"));
  assert.ok(ici > migrations.findIndex((f) => f.endsWith("_codes_ecole_courts.sql")));
});

// ── Navigateur, Supabase simulé ───────────────────────────────────────

const stock = new Map();
Object.defineProperty(globalThis, "localStorage", {
  configurable: true,
  value: {
    getItem: (k) => (stock.has(k) ? stock.get(k) : null),
    setItem: (k, v) => stock.set(k, String(v)),
    removeItem: (k) => stock.delete(k),
  },
});

// École fictive, comptes fictifs.
const ECOLE = { code: "ecole-du-fromager", codeCourt: "fromager", nom: "École du Fromager" };
const SUFFIXE = `.${ECOLE.code}@edugest.app`;
const COMPTES = {
  // Compte ancien : identifiant inventé, numéro 620000001 sur sa fiche.
  "ancien.prof": { mdp: "mdp-ancien" },
  // Compte récent : l'identifiant EST le numéro.
  "620000002": { mdp: "mdp-recent" },
  // Doublon désactivé par la Direction, au numéro de la même personne…
  "620000003": { mdp: "mdp-doublon", banni: true },
  // … dont le compte actif garde l'identifiant inventé.
  "doublon.prof": { mdp: "mdp-actif" },
  // Enseignant parti : compte désactivé.
  "parti.prof": { mdp: "mdp-parti", banni: true },
};
// Miroir de login_pour_telephone : numéro → identifiant du seul compte
// enseignant actif dont la fiche le porte (absent : aucun, ou deux fiches).
const FICHES = { "620000001": "ancien.prof", "620000003": "doublon.prof" };

const etat = {};
function raz() {
  stock.clear();
  Object.assign(etat, { rpc: [], connexions: [], baseNonMigree: false });
}
raz();

const appelsTelephone = () => etat.rpc.filter(([nom]) => nom === "login_pour_telephone").map(([, args]) => args);
const loginDe = (email) => (email.endsWith(SUFFIXE) ? email.slice(0, -SUFFIXE.length) : null);

const faux = {
  from: () => {
    let uid;
    const q = {
      select: () => q,
      eq: (col, v) => { if (col === "user_id") uid = v; return q; },
      maybeSingle: async () => {
        const login = uid?.replace(/^u-/, "");
        if (!COMPTES[login]) return { data: null, error: null };
        return {
          data: { id: `c-${login}`, user_id: uid, login, nom: "Enseignant fictif", role: "enseignant", ecole_id: "ec1", statut: "Actif", extra: {}, poste: null },
          error: null,
        };
      },
    };
    return q;
  },
  rpc: async (nom, args) => {
    etat.rpc.push([nom, args]);
    if (nom === "etat_ecole") {
      if (args.p_code !== ECOLE.code && args.p_code !== ECOLE.codeCourt) return { data: [], error: null };
      return {
        data: [{ id: "ec1", code: ECOLE.code, code_court: ECOLE.codeCourt, nom: ECOLE.nom, actif: true, supprime: false, type_espace: "ecole", rattache: false }],
        error: null,
      };
    }
    if (nom === "login_pour_telephone") {
      if (etat.baseNonMigree) return { data: null, error: { code: "PGRST202", message: "Could not find the function public.login_pour_telephone" } };
      return { data: args.p_code === ECOLE.code ? FICHES[args.p_numero] ?? null : null, error: null };
    }
    return { data: null, error: { message: `rpc ${nom} inattendue` } };
  },
  auth: {
    getSession: async () => ({ data: { session: null }, error: null }),
    onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
    signInWithPassword: async ({ email, password }) => {
      etat.connexions.push(loginDe(email) ?? email);
      const login = loginDe(email);
      const compte = COMPTES[login];
      // Le pire cas : un compte bloqué est refusé quel que soit le mot de passe.
      if (compte?.banni) return { data: {}, error: { code: "user_banned", message: "User is banned" } };
      if (!compte || compte.mdp !== password) return { data: {}, error: { code: "invalid_credentials", message: "Invalid login credentials" } };
      return { data: { user: { id: `u-${login}` } }, error: null };
    },
    signOut: async () => ({ error: null }),
  },
};

let auth;
async function monter() {
  if (auth) return auth;
  const url = (chemin) => new URL(chemin, import.meta.url).href;
  mock.module(url("../src/supabaseClient.js"), {
    namedExports: { getSupabase: () => faux, uidSessionEnregistree: () => null, creerClientEphemere: () => faux },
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
  auth = await import("../src/backend/auth-supabase.js");
  return auth;
}

// Refus « identifiant ou mot de passe incorrect » : ni connecté, ni bloqué.
function refusGenerique(r, a) {
  assert.equal(r.ok, false);
  assert.ok(r.data?.error);
  assert.equal(r.data.regroupe, undefined);
  assert.notEqual(r.data.error, a.msgCompteBloque());
}

test("connexion d'un enseignant par le numéro de sa fiche", { skip: ignore }, async (t) => {
  const a = await monter();
  const entrer = (login, mdp, schoolId = ECOLE.code) => a.ecoleLogin({ login, mdp, schoolId });

  await t.test("l'ancien identifiant marche toujours, sans recherche par numéro", async () => {
    raz();
    const r = await entrer("ancien.prof", "mdp-ancien");
    assert.equal(r.ok, true, r.data?.error);
    assert.equal(r.data.compte.login, "ancien.prof");
    assert.deepEqual(etat.connexions, ["ancien.prof"]);
    assert.deepEqual(appelsTelephone(), []);
  });

  await t.test("numéro de la fiche écrit à sa façon, code court de l'école → son compte", async () => {
    raz();
    const r = await entrer("+224 620 00 00 01", "mdp-ancien", "fromager");
    assert.equal(r.ok, true, r.data?.error);
    assert.equal(r.data.compte.login, "ancien.prof");
    assert.equal(r.data.compte.schoolId, ECOLE.code);
    assert.deepEqual(appelsTelephone(), [{ p_code: ECOLE.code, p_numero: "620000001" }], "code d'origine, numéro à 9 chiffres");
    assert.deepEqual(etat.connexions.slice(1), ["620000001", "ancien.prof"], "saisie, puis numéro, puis identifiant de la fiche");
  });

  await t.test("compte dont l'identifiant est le numéro : connexion directe, comme avant", async () => {
    raz();
    const r = await entrer("620000002", "mdp-recent");
    assert.equal(r.ok, true, r.data?.error);
    assert.equal(r.data.compte.login, "620000002");
    assert.deepEqual(etat.connexions, ["620000002"]);
    assert.deepEqual(appelsTelephone(), []);
  });

  await t.test("doublon désactivé au numéro : le compte actif de la fiche prend le relais", async () => {
    raz();
    const r = await entrer("620000003", "mdp-actif");
    assert.equal(r.ok, true, r.data?.error);
    assert.equal(r.data.compte.login, "doublon.prof");
    assert.deepEqual(etat.connexions, ["620000003", "doublon.prof"]);
  });

  await t.test("doublon désactivé et mauvais mot de passe : le message du compte bloqué", async () => {
    raz();
    const r = await entrer("620000003", "faux");
    assert.equal(r.ok, false);
    assert.equal(r.data.regroupe, true);
    assert.equal(r.data.error, a.msgCompteBloque());
  });

  await t.test("bon numéro, mauvais mot de passe : refus générique", async () => {
    raz();
    refusGenerique(await entrer("620000001", "faux"), a);
    assert.deepEqual(etat.connexions, ["620000001", "ancien.prof"]);
  });

  await t.test("numéro inconnu, ou porté par deux fiches : refus générique, un seul essai", async () => {
    raz();
    refusGenerique(await entrer("620000009", "mdp-ancien"), a);
    assert.deepEqual(appelsTelephone(), [{ p_code: ECOLE.code, p_numero: "620000009" }]);
    assert.deepEqual(etat.connexions, ["620000009"]);
  });

  await t.test("base pas encore migrée : refus générique, comme avant, sans plantage", async () => {
    raz();
    etat.baseNonMigree = true;
    refusGenerique(await entrer("620000001", "mdp-ancien"), a);
    assert.deepEqual(etat.connexions, ["620000001"]);
  });

  await t.test("ce qui n'est pas un numéro guinéen ne déclenche aucune recherche", async () => {
    for (const saisie of ["inconnu.prof", "12345678", "720000001"]) {
      raz();
      refusGenerique(await entrer(saisie, "mdp-ancien"), a);
      assert.deepEqual(appelsTelephone(), [], saisie);
    }
  });

  await t.test("compte désactivé sous un identifiant-nom : bloqué, sans autre essai", async () => {
    raz();
    const r = await entrer("parti.prof", "mdp-parti");
    assert.equal(r.data.regroupe, true);
    assert.equal(r.data.error, a.msgCompteBloque());
    assert.deepEqual(etat.connexions, ["parti.prof"]);
    assert.deepEqual(appelsTelephone(), []);
  });

  await t.test("e-mail réel : chemin inchangé, pas de recherche par numéro", async () => {
    raz();
    await entrer("prof@exemple.org", "mdp-ancien");
    assert.deepEqual(appelsTelephone(), []);
    assert.ok(etat.rpc.some(([nom]) => nom === "login_pour_email"));
  });
});
