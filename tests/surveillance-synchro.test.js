// Surveillance de PowerSync par la base (supabase/functions/surveillance-synchro
// et migration surveillance_synchro) : quand prévenir, et à qui la porte est
// fermée. Les branchements réels sont joués par e2e/tests/surveillance-synchro.spec.js.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import {
  annonce, controler, courriel, diagnostiquer, heure, messageErreur, RAPPEL_MS, SEUIL_MO, sonder,
} from "../supabase/functions/surveillance-synchro/controle.ts";

const lire = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8").replace(/\r\n/g, "\n");
const SLOT = { nom: "powersync_1", actif: true, statut: "reserved", retard_mo: 0 };
const NEUF = { problemes: [], depuis: null, alertes: [], alerte_le: null, erreur_envoi: null };
const T = Date.UTC(2026, 11, 19, 11, 48);
const MIN = 60_000;

test("diagnostic : chaque panne a son code, le slot en service compte seul", () => {
  const codes = (repond, ...slots) => diagnostiquer({ repond, slots });
  assert.deepEqual(codes(true, SLOT), []);
  assert.deepEqual(codes(false, SLOT), ["service"]);
  assert.deepEqual(codes(true), ["aucun_slot"]);
  assert.deepEqual(codes(false, { ...SLOT, actif: false }), ["service", "deconnecte"]);
  assert.deepEqual(codes(true, { ...SLOT, actif: false, statut: "lost" }), ["slot_perdu"]);
  assert.deepEqual(codes(true, { ...SLOT, statut: "unreserved" }), ["slot_perdu"]);
  assert.deepEqual(codes(true, { ...SLOT, retard_mo: SEUIL_MO }), []);
  assert.deepEqual(codes(true, { ...SLOT, retard_mo: SEUIL_MO + 1 }), ["retard"]);
  // Ancien slot perdu qui traîne derrière celui en service : pas une panne.
  assert.deepEqual(codes(true, SLOT, { ...SLOT, actif: false, statut: "lost" }), []);
});

test("une panne entière : un e-mail au 2e contrôle, un rappel, un retour à la normale", async () => {
  const envois = [];
  const envoyer = async (c) => { envois.push(c.sujet); };
  let etat = NEUF;
  let maintenant = T;
  const passer = async (repond, slot = SLOT, minutes = 5) => {
    etat = await controler({ etat, repond, slots: [slot], envoyer, maintenant });
    maintenant += minutes * MIN;
    return envois.splice(0);
  };
  assert.deepEqual(await passer(true), []);
  // Micro-coupure, puis service qui clignote : jamais deux fois de suite.
  for (const repond of [false, true, false, true]) assert.deepEqual(await passer(repond), []);
  assert.equal(etat.depuis, null);

  const debut = maintenant;
  assert.deepEqual(await passer(false), []);
  assert.deepEqual(await passer(false), ["EduGest — synchro hors ligne en panne"]);
  assert.equal(Date.parse(etat.depuis), debut);
  for (let i = 0; i < 6; i += 1) assert.deepEqual(await passer(false), [], "une panne connue ne se répète pas");
  // Un autre problème s'y ajoute : il mérite son e-mail, une fois confirmé.
  const coupe = { ...SLOT, actif: false };
  assert.deepEqual(await passer(false, coupe), []);
  assert.deepEqual(await passer(false, coupe), ["EduGest — synchro hors ligne en panne"]);
  assert.deepEqual(etat.alertes, ["service", "deconnecte"]);
  maintenant += RAPPEL_MS;
  assert.deepEqual(await passer(false, coupe), ["EduGest — synchro hors ligne toujours en panne"]);
  assert.deepEqual(await passer(false, coupe), []);
  // Retour : confirmé lui aussi, annoncé une seule fois.
  assert.deepEqual(await passer(true), []);
  assert.deepEqual(await passer(true), ["EduGest — synchro hors ligne rétablie"]);
  assert.deepEqual(await passer(true), []);
  assert.deepEqual({ alertes: etat.alertes, depuis: etat.depuis, alerte_le: etat.alerte_le }, { alertes: [], depuis: null, alerte_le: null });
});

test("envoi raté : noté pour GitHub, et retenté au contrôle suivant", async () => {
  let panneSmtp = true;
  let envois = 0;
  const envoyer = async () => { if (panneSmtp) throw new Error("535 mot de passe refusé"); envois += 1; };
  const passer = (etat, repond) => controler({ etat, repond, slots: [SLOT], envoyer, maintenant: T });
  let etat = await passer(await passer(NEUF, false), false);
  assert.equal(etat.erreur_envoi, "535 mot de passe refusé");
  assert.deepEqual(etat.alertes, []);
  panneSmtp = false;
  etat = await passer(etat, false);
  assert.equal(envois, 1);
  assert.deepEqual([etat.erreur_envoi, etat.alertes], [null, ["service"]]);
  // Même chose pour l'annonce du retour.
  panneSmtp = true;
  etat = await passer(await passer(etat, true), true);
  assert.deepEqual([etat.erreur_envoi, etat.alertes], ["535 mot de passe refusé", ["service"]]);
  panneSmtp = false;
  etat = await passer(etat, true);
  assert.deepEqual([envois, etat.alertes], [2, []]);
});

test("erreur d'envoi : aucune adresse dans les journaux publics de GitHub", () => {
  assert.equal(messageErreur(new Error("550 <quelqu.un@example.com> refusé")), "550 <[adresse]> refusé");
});

test("annonce : rien à dire tant que rien n'a été annoncé", () => {
  assert.equal(annonce(NEUF, [], T), null);
  assert.equal(annonce({ ...NEUF, problemes: ["retard"] }, [], T), null);
});

test("e-mail : chaque problème dit quoi faire, sujet court", () => {
  for (const code of ["service", "aucun_slot", "deconnecte", "slot_perdu", "retard"]) {
    const { sujet, texte } = courriel("alerte", [code], new Date(T).toISOString());
    assert.ok(sujet.length <= 60);
    assert.match(texte, /Que faire : /);
    assert.match(texte, /Constaté depuis le 19\/12 à 11 h 48 \(heure de Conakry\)/);
    assert.match(texte, /docs\/surveillance-synchro\.md/);
  }
  assert.equal(heure("2026-01-05T07:03:00Z"), "05/01 à 7 h 03");
});

test("sonde : 401 = en marche ; sinon trois essais avant de conclure", async () => {
  const sonde = async (...reponses) => {
    let appels = 0;
    let attentes = 0;
    const repond = await sonder("https://x.test/", {
      appeler: async (url) => {
        assert.equal(url, "https://x.test/sync/stream");
        const r = reponses[Math.min(appels, reponses.length - 1)];
        appels += 1;
        if (!r) throw new Error("injoignable");
        return new Response("", { status: r });
      },
      attendre: async () => { attentes += 1; },
    });
    return [repond, appels, attentes];
  };
  assert.deepEqual(await sonde(401), [true, 1, 0]);
  assert.deepEqual(await sonde(null, 503, 401), [true, 3, 2]);
  assert.deepEqual(await sonde(503), [false, 3, 2]);
  // Une page « service suspendu » en 200 n'est pas un service en marche.
  assert.deepEqual(await sonde(200), [false, 3, 2]);
});

test("base : rien d'ouvert, rien d'actif hors production", () => {
  const fichier = readdirSync(new URL("../supabase/migrations/", import.meta.url)).find((f) => f.endsWith("_surveillance_synchro.sql"));
  const sql = lire(`supabase/migrations/${fichier}`);
  assert.match(sql, /alter table public\.surveillance_synchro enable row level security;/);
  assert.match(sql, /revoke all on table public\.surveillance_synchro from public, anon, authenticated;/);
  assert.doesNotMatch(sql, /create policy/);
  const fonctions = [...sql.matchAll(/create or replace function public\.(\w+)\(/g)].map((m) => m[1]);
  assert.equal(fonctions.length, 3);
  for (const f of fonctions) {
    assert.match(sql, new RegExp(`revoke all on function public\\.${f}\\([^)]*\\) from public, anon, authenticated;`));
  }
  assert.equal(sql.match(/security definer set search_path = ''/g).length, 3);
  // Aucune adresse de production dans la migration : seule la CI les pose.
  assert.doesNotMatch(sql, /https?:\/\//);
  assert.match(lire(".github/workflows/ci.yml"), /surveillance_synchro_activer\(:'fonction', :'powersync'\)/);
  assert.match(lire("supabase/config.toml"), /\[functions\.surveillance-synchro\]\nverify_jwt = false/);
});

test("GitHub, second filet : même seuil de retard", () => {
  assert.match(lire(".github/workflows/surveillance-synchro.yml"), new RegExp(`SEUIL_MO: "${SEUIL_MO}"`));
});
