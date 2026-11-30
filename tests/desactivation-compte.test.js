// Départ d'un enseignant : la Direction désactive son compte (connexion
// bloquée, statut Inactif, classes retirées, rien d'effacé) ou le réactive.
//   - règles de l'Edge Function : supabase/functions/account-manage/desactivation.ts
//   - bouton de Comptes & Postes : src/components/admin/admin-panel/activation-compte.js
//   - un compte inactif ne reçoit aucune classe : src/backend/perimetre-enseignant.js
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  DUREE_BLOCAGE, compteActif, extraApres, peutDesactiverCompte, refusDesactivation,
} from "../supabase/functions/account-manage/desactivation.ts";
import { refusChangement } from "../supabase/functions/account-manage/espaces.ts";
import {
  actionAcces, compteActif as compteActifClient, peutDesactiverComptes,
} from "../src/components/admin/admin-panel/activation-compte.js";
import { perimetrePourCompte } from "../src/backend/perimetre-enseignant.js";

const lire = (chemin) => readFileSync(new URL(chemin, import.meta.url), "utf8");
const E = "ecole-1";
const DG = { id: "dg", role: "direction" };
const ens = (extra = {}) => ({ id: "e1", ecole_id: E, user_id: "u-e1", role: "enseignant", statut: "Actif", extra: {}, ...extra });

test("Edge : désactiver ou réactiver est réservé à la Direction (et au superadmin)", () => {
  assert.equal(peutDesactiverCompte("direction"), true);
  assert.equal(peutDesactiverCompte("superadmin"), true);
  for (const r of ["admin", "comptable", "primaire", "college", "staff", "enseignant", "parent", "surveillant"]) {
    assert.equal(peutDesactiverCompte(r), false, r);
  }
});

test("Edge : seulement un compte enseignant de l'école, doté d'un accès de connexion", () => {
  assert.equal(refusDesactivation(DG, null, E, true).status, 404);
  assert.equal(refusDesactivation(DG, ens({ ecole_id: "autre" }), E, true).status, 404);
  assert.equal(refusDesactivation(DG, ens(), null, true).status, 404);
  assert.equal(refusDesactivation(DG, ens({ role: "comptable" }), E, true).status, 400);
  assert.equal(refusDesactivation(DG, ens({ role: "parent" }), E, true).status, 400);
  assert.equal(refusDesactivation({ id: "e1" }, ens(), E, true).status, 400);
  assert.equal(refusDesactivation(DG, ens({ user_id: null }), E, true).status, 409);
  assert.equal(refusDesactivation(DG, ens(), E, true), null);
});

test("Edge : on ne désactive pas deux fois, on ne réactive qu'un compte inactif", () => {
  assert.equal(refusDesactivation(DG, ens({ statut: "Inactif" }), E, true).status, 409);
  assert.equal(refusDesactivation(DG, ens({ statut: null }), E, false).status, 409);
  assert.equal(refusDesactivation(DG, ens({ statut: "Actif" }), E, false).status, 409);
  assert.equal(refusDesactivation(DG, ens({ statut: "Inactif" }), E, false), null);
});

test("Edge : la trace de désactivation s'ajoute à extra, puis s'en retire au retour", () => {
  const avant = { classe: "CM1", nomSignature: "M. X" };
  const ferme = extraApres(avant, true, "2026-11-30T20:00:00Z", "dg");
  assert.deepEqual(ferme, { ...avant, desactiveLe: "2026-11-30T20:00:00Z", desactivePar: "dg" });
  assert.deepEqual(avant, { classe: "CM1", nomSignature: "M. X" }, "extra d'origine intact");
  assert.deepEqual(extraApres(ferme, false, "2026-12-01T08:00:00Z", "dg"), avant);
  assert.deepEqual(extraApres(null, false, "x", "dg"), {});
  assert.equal(DUREE_BLOCAGE, "876000h");
});

test("écran : le bouton n'apparaît que pour la Direction, sur les comptes enseignants", () => {
  assert.equal(peutDesactiverComptes("direction"), true);
  assert.equal(peutDesactiverComptes("superadmin"), true);
  assert.equal(peutDesactiverComptes("admin"), false);
  assert.equal(actionAcces({ _id: "a", role: "enseignant", statut: "Actif" }, "admin"), null);
  assert.equal(actionAcces({ _id: "a", role: "comptable", statut: "Actif" }, "direction"), null);
  assert.equal(actionAcces({ _id: "a", role: "parent", statut: "Actif" }, "direction"), null);
  assert.equal(actionAcces({ role: "enseignant", statut: "Actif" }, "direction"), null);
  assert.equal(actionAcces({ _id: "a", role: "enseignant", statut: "Actif" }, "direction"), "desactiver");
  assert.equal(actionAcces({ _id: "a", role: "enseignant" }, "direction"), "desactiver");
  assert.equal(actionAcces({ _id: "a", role: "enseignant", statut: "Inactif" }, "superadmin"), "reactiver");
});

test("écran et Edge lisent le statut de la même façon", () => {
  for (const statut of [undefined, null, "", "Actif", "Inactif", "actif"]) {
    assert.equal(compteActifClient({ statut }), compteActif({ statut }), String(statut));
  }
});

test("un compte inactif ne reçoit aucune classe, sans même lire la base", async () => {
  const sbInterdit = { from() { throw new Error("aucune lecture attendue"); } };
  const compte = { id: "e1", user_id: "u-e1", role: "enseignant", section: "primaire", statut: "Inactif", extra: { classe: "CM1" } };
  assert.deepEqual(await perimetrePourCompte(sbInterdit, E, compte), { section: "primaire", classes: [] });
});

test("changer d'espace vers un compte désactivé est refusé clairement", () => {
  const moi = { id: "a", ecole_id: E, user_id: "u-a", role: "comptable", personne_id: "p" };
  const cible = { id: "b", ecole_id: E, user_id: "u-b", role: "enseignant", personne_id: "p", statut: "Inactif", extra: {} };
  assert.deepEqual(refusChangement(moi, cible), { error: "Cet espace est désactivé par la direction.", status: 409 });
  assert.equal(refusChangement(moi, { ...cible, statut: "Actif" }), null);
});

test("Edge Function : droits, blocage, statut, classes et journal", () => {
  const source = lire("../supabase/functions/account-manage/index.ts");
  const debut = source.indexOf('if (action === "desactiver_compte" || action === "reactiver_compte")');
  assert.ok(debut > 0, "action présente");
  const bloc = source.slice(debut, source.indexOf('if (action === "reset_password")'));
  assert.match(bloc, /peutDesactiverCompte\(caller\.role\)/);
  assert.match(bloc, /refusDesactivation\(caller, cible, ecoleId, desactiver\)/);
  assert.match(bloc, /ban_duration: oui \? DUREE_BLOCAGE : "none"/);
  assert.match(bloc, /statut: desactiver \? "Inactif" : "Actif"/);
  // Mise à jour du compte en échec : la connexion revient à l'état d'avant.
  assert.match(bloc, /await bloquer\(!desactiver\)/);
  assert.match(bloc, /from\("enseignant_classes"\)\.delete\(\)\.eq\("compte_id", cible\.id\)/);
  assert.match(bloc, /mettreAJourPerimetre\(admin, maj\)/);
  assert.match(bloc, /from\("audit"\)\.insert/);
  // changer_espace lit le statut, pour que refusChangement puisse le voir.
  const changer = source.slice(source.indexOf('if (action === "changer_espace")'), debut);
  assert.match(changer, /personne_id, extra, login, poste_id, statut"\)/);
});

test("connexion : compte bloqué = message valable pour l'enseignant comme pour le parent", () => {
  const auth = lire("../src/backend/auth-supabase.js");
  assert.match(auth, /error\?\.code === "user_banned"\) return \{ ok: false, data: \{ error: msgCompteBloque\(\), regroupe: true \} \}/);
  assert.match(auth, /c\.statut && c\.statut !== "Actif" && c\.extra\?\.desactiveLe\) return \{ desactive: true \}/);
});

test("textes : les trois langues ont le message et les libellés du bouton", () => {
  const cles = ["acces", "desactiver", "reactiver", "desactiverTitre", "reactiverTitre", "confirmDesactiver",
    "confirmReactiver", "desactive", "reactive", "reactiveSansClasse", "desactiveLe", "echecDesactiver", "echecReactiver"];
  for (const langue of ["fr", "en", "ar"]) {
    const l = JSON.parse(lire(`../src/i18n/locales/${langue}.json`));
    assert.ok(l.auth.errAccountBlocked, `${langue} : auth.errAccountBlocked`);
    for (const k of cles) assert.ok(l.comptesPostes.comptes[k], `${langue} : ${k}`);
    for (const k of ["desactiverTitre", "reactiverTitre", "confirmDesactiver", "confirmReactiver", "desactive", "reactive", "reactiveSansClasse"]) {
      assert.match(l.comptesPostes.comptes[k], /\{\{nom\}\}/, `${langue} : ${k} nomme le compte`);
    }
    assert.match(l.comptesPostes.comptes.desactiveLe, /\{\{date\}\}/);
  }
});
