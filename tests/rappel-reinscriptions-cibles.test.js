import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";

import {
  abonnementsComptables, anneeDuJour, ecritCompta, infoEcole, rappelerUneFois, reservationObtenue, secretValide,
} from "../supabase/functions/rappel-reinscriptions/cibles.ts";

const lire = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8").replace(/\r\n/g, "\n");
const ECOLE = "ecole-a";
const compte = (user_id, role, { ecole_id = ECOLE, statut = "Actif", poste = null, fusion = null } = {}) =>
  ({ user_id, role, ecole_id, statut, poste, fusion });
const poste = (cle, permissions = {}, actif = true) => ({ cle, actif, permissions });

test("le rappel va à qui écrit la comptabilité, et à personne d'autre", () => {
  assert.equal(ecritCompta(compte("u", "comptable")), true);
  assert.equal(ecritCompta(compte("u", "comptable", { poste: poste("comptable", { compta: "ecriture" }) })), true);
  // Poste maison qui tient la caisse.
  assert.equal(ecritCompta(compte("u", "staff", { poste: poste("caissier", { compta: "ecriture" }) })), true);
  // La Direction qui ne fait que lire la compta n'est pas réveillée chaque matin.
  assert.equal(ecritCompta(compte("u", "direction", { poste: poste("direction", { compta: "lecture" }) })), false);
  assert.equal(ecritCompta(compte("u", "direction")), false);
  assert.equal(ecritCompta(compte("u", "parent", { poste: poste("x", { compta: "ecriture" }) })), false);
  assert.equal(ecritCompta(compte("u", "enseignant")), false);
  assert.equal(ecritCompta(compte("u", "superadmin")), false);
});

test("abonnements retenus : école, compte joignable, comptabilité", () => {
  const abonnements = [
    { user_id: "c1", ecole_id: ECOLE }, { user_id: "c1", ecole_id: ECOLE },
    { user_id: "c2", ecole_id: ECOLE }, { user_id: "d", ecole_id: ECOLE },
    { user_id: "inactif", ecole_id: ECOLE }, { user_id: "fusionne", ecole_id: ECOLE },
    { user_id: "autre", ecole_id: ECOLE }, { user_id: "inconnu", ecole_id: ECOLE },
  ];
  const comptes = [
    compte("c1", "comptable"),
    compte("c2", "staff", { poste: poste("caissier", { compta: "ecriture" }) }),
    compte("d", "direction", { poste: poste("direction", { compta: "lecture" }) }),
    compte("inactif", "comptable", { statut: "Suspendu" }),
    compte("fusionne", "comptable", { fusion: "x" }),
    compte("autre", "comptable", { ecole_id: "ecole-b" }),
  ];
  assert.deepEqual(abonnementsComptables(abonnements, comptes, ECOLE).map((a) => a.user_id), ["c1", "c1", "c2"]);
  // Poste désactivé : plus rien.
  const posteCoupe = [compte("c2", "staff", { poste: poste("caissier", { compta: "ecriture" }, false) })];
  assert.deepEqual(abonnementsComptables([{ user_id: "c2", ecole_id: ECOLE }], posteCoupe, ECOLE), []);
});

test("réglages de l'école : mêmes replis que l'application", () => {
  const novembre = new Date(Date.UTC(2026, 10, 5));
  assert.equal(anneeDuJour(novembre), "2026-2027");
  assert.equal(anneeDuJour(new Date(Date.UTC(2027, 2, 1))), "2026-2027");
  assert.equal(anneeDuJour(new Date(Date.UTC(2026, 8, 1))), "2026-2027");
  assert.deepEqual(infoEcole(null, novembre), { anneeScolaire: "2026-2027", moisDebut: "Octobre", retraitNonReinscrits: undefined, statutEtablissement: undefined });
  assert.deepEqual(infoEcole({ anneeScolaire: "2025-2026", moisDebut: "Septembre", retraitNonReinscrits: 0 }, novembre),
    { anneeScolaire: "2025-2026", moisDebut: "Septembre", retraitNonReinscrits: 0, statutEtablissement: undefined });
});

test("un seul rappel par école et par jour, quel que soit l'appelant", async () => {
  const pris = new Set();
  const journal = [];
  const rappeler = (ecole, { essai = false, appareils = 2, panne = false } = {}) => rappelerUneFois({
    essai,
    appareils,
    reserver: async () => { journal.push(`réserve ${ecole}`); return !pris.has(ecole) && !!pris.add(ecole); },
    envoyer: async () => { journal.push(`envoie ${ecole}`); if (panne) throw new Error("coupure"); return appareils; },
  });
  // Un essai, ou une école sans appareil, ne consomme pas le rappel du jour.
  assert.deepEqual(await rappeler("a", { essai: true }), { envoyes: 0 });
  assert.deepEqual(await rappeler("a", { appareils: 0 }), { envoyes: 0 });
  assert.deepEqual(journal, []);
  // Deux appels au même moment (base et lancement à la main) : un seul envoi.
  assert.deepEqual(await Promise.all([rappeler("a"), rappeler("a")]), [{ envoyes: 2 }, { envoyes: 0, dejaPrevenue: true }]);
  assert.deepEqual(journal.filter((l) => l.startsWith("envoie")), ["envoie a"]);
  // Les autres écoles restent à prévenir.
  assert.deepEqual(await rappeler("b"), { envoyes: 2 });
  // Envoi interrompu : des appareils ont pu sonner, on ne recommence pas.
  await assert.rejects(rappeler("c", { panne: true }), /coupure/);
  assert.deepEqual(await rappeler("c"), { envoyes: 0, dejaPrevenue: true });
});

test("réservation : sans réponse claire de la base, rien ne part", () => {
  assert.equal(reservationObtenue({ data: true, error: null }), true);
  assert.equal(reservationObtenue({ data: false, error: null }), false);
  assert.equal(reservationObtenue({ data: null, error: null }), false);
  // Fonction Edge déployée avant la migration : on envoie comme avant.
  assert.equal(reservationObtenue({ data: null, error: { code: "PGRST202" } }), true);
  assert.throws(() => reservationObtenue({ data: null, error: Object.assign(new Error("permission denied"), { code: "42501" }) }), /permission denied/);
});

test("base : 8 h, rien d'ouvert, rien d'actif hors production", () => {
  const fichier = readdirSync(new URL("../supabase/migrations/", import.meta.url)).find((f) => f.endsWith("_rappel_reinscriptions_cron.sql"));
  const sql = lire(`supabase/migrations/${fichier}`);
  assert.match(sql, /cron\.schedule\('rappel-reinscriptions', '0 8 \* \* \*', 'select public\.rappel_reinscriptions_appeler\(\)'\)/);
  const tables = [...sql.matchAll(/create table if not exists public\.(\w+)/g)].map((m) => m[1]);
  assert.deepEqual(tables, ["rappel_reinscriptions", "rappel_reinscriptions_envois"]);
  for (const t of tables) {
    assert.match(sql, new RegExp(`alter table public\\.${t} enable row level security;`));
    assert.match(sql, new RegExp(`revoke all on table public\\.${t} from public, anon, authenticated;`));
  }
  assert.doesNotMatch(sql, /create policy/);
  const fonctions = [...sql.matchAll(/create or replace function public\.(\w+)\(/g)].map((m) => m[1]);
  assert.deepEqual(fonctions, ["rappel_reinscriptions_reserver", "rappel_reinscriptions_appeler", "rappel_reinscriptions_activer"]);
  for (const f of fonctions) {
    assert.match(sql, new RegExp(`revoke all on function public\\.${f}\\([^)]*\\) from public, anon, authenticated;`));
  }
  assert.equal(sql.match(/security definer set search_path = ''/g).length, fonctions.length);
  // Aucune adresse de production dans la migration : seule la CI la pose.
  assert.doesNotMatch(sql, /https?:\/\//);
  assert.match(lire(".github/workflows/ci.yml"), /rappel_reinscriptions_activer\(:'fonction'\)/);
  assert.match(lire("supabase/config.toml"), /\[functions\.rappel-reinscriptions\]\nverify_jwt = false/);
});

test("GitHub : plus d'horaire (il notifiait la nuit), lancement à la main gardé", () => {
  const workflow = lire(".github/workflows/rappel-reinscriptions.yml");
  assert.doesNotMatch(workflow, /^\s*(schedule:|- cron:)/m);
  assert.match(workflow, /^ {2}workflow_dispatch:$/m);
});

test("jeton de la base, secret de GitHub", () => {
  assert.equal(secretValide("abc123", "abc123"), true);
  assert.equal(secretValide("abc124", "abc123"), false);
  assert.equal(secretValide("abc", "abc123"), false);
  assert.equal(secretValide("", "abc"), false);
  assert.equal(secretValide("abc", undefined), false);
});
