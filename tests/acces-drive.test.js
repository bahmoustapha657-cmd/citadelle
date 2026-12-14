// Accès à Google Drive de la sauvegarde hors du PC : ce qui ne durerait pas
// (application « en test », pas de renouvellement) doit être refusé tout de suite.
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import {
  PORTEE, demande, echangerCode, ecouterRetour, jetonRclone, lireClient, placeLibre,
} from "../supabase/acces-drive.mjs";

const CLIENT = { id: "essai.apps.googleusercontent.com", secret: "secret-essai" };
const REPONSE = { access_token: "a", refresh_token: "r", token_type: "Bearer", expires_in: 3600, scope: PORTEE };
const reponse = (status, json) => async () => ({ ok: status < 400, status, json: async () => json });

test("identifiant : seul le type « Application de bureau » est accepté", () => {
  const fichier = JSON.stringify({ installed: { client_id: CLIENT.id, client_secret: CLIENT.secret } });
  assert.deepEqual(lireClient(fichier), CLIENT);
  assert.deepEqual(lireClient(`\uFEFF${fichier}`), CLIENT);
  assert.throws(() => lireClient(JSON.stringify({ web: { client_id: "x", client_secret: "y" } })), /Application de bureau/);
  assert.throws(() => lireClient("{}"), /Application de bureau/);
  assert.throws(() => lireClient("bonjour"), /illisible/);
});

test("demande : portée limitée, accès durable, PKCE", () => {
  const { url, etat, verifieur } = demande(CLIENT, "http://127.0.0.1:5000");
  const p = new URL(url).searchParams;
  assert.equal(p.get("scope"), "https://www.googleapis.com/auth/drive.file");
  assert.equal(p.get("access_type"), "offline");
  assert.equal(p.get("prompt"), "consent");
  assert.equal(p.get("state"), etat);
  assert.equal(p.get("redirect_uri"), "http://127.0.0.1:5000");
  assert.equal(p.get("code_challenge"), createHash("sha256").update(verifieur).digest("base64url"));
  assert.ok(verifieur.length >= 43 && verifieur.length <= 128);
  assert.ok(!url.includes(CLIENT.secret));
});

test("jeton : format de rclone, et refus de tout accès qui s'arrêterait", () => {
  assert.deepEqual(JSON.parse(jetonRclone(REPONSE, Date.UTC(2026, 11, 14, 12))), {
    access_token: "a", token_type: "Bearer", refresh_token: "r", expiry: "2026-12-14T13:00:00.000Z",
  });
  assert.throws(() => jetonRclone({ ...REPONSE, refresh_token: undefined }), /durable/);
  assert.throws(() => jetonRclone({ ...REPONSE, scope: "openid" }), /COCHER/);
  assert.throws(() => jetonRclone({ ...REPONSE, refresh_token_expires_in: 604799 }), /7 jour.*Publier/);
});

test("retour du navigateur : seul l'état attendu est accepté", async () => {
  const retour = await ecouterRetour();
  try {
    assert.match(retour.adresse, /^http:\/\/127\.0\.0\.1:\d+$/);
    const attente = retour.attendre("bon");
    assert.equal((await fetch(`${retour.adresse}/?state=mauvais&code=pirate`)).status, 404);
    assert.equal((await fetch(`${retour.adresse}/favicon.ico`)).status, 404);
    assert.equal((await fetch(`${retour.adresse}/?state=bon&code=juste`)).status, 200);
    assert.equal(await attente, "juste");
  } finally { retour.fermer(); }
});

test("retour du navigateur : refus et silence s'arrêtent avec un message", async () => {
  const refus = await ecouterRetour();
  const attente = refus.attendre("e");
  await fetch(`${refus.adresse}/?state=e&error=access_denied`);
  await assert.rejects(attente, /refusé/);
  refus.fermer();

  const muet = await ecouterRetour(20);
  await assert.rejects(muet.attendre("e"), /aucune réponse/);
  muet.fermer();
});

test("échange : le code part avec le vérifieur PKCE ; un refus est dit", async () => {
  let corps;
  const chercher = async (url, options) => { corps = options.body; return { ok: true, json: async () => REPONSE }; };
  const params = { client: CLIENT, code: "c", verifieur: "v", retour: "http://127.0.0.1:1" };
  assert.deepEqual(await echangerCode(params, chercher), REPONSE);
  assert.equal(corps.get("code_verifier"), "v");
  assert.equal(corps.get("redirect_uri"), "http://127.0.0.1:1");
  await assert.rejects(echangerCode(params, reponse(400, { error: "invalid_grant" })), /invalid_grant/);
});

test("Drive : place libre, et API non activée expliquée", async () => {
  assert.equal(await placeLibre("a", reponse(200, { storageQuota: { limit: "100", usage: "40" } })), 60);
  assert.equal(await placeLibre("a", reponse(200, { storageQuota: { usage: "40" } })), null);
  await assert.rejects(placeLibre("a", reponse(403, { error: { errors: [{ reason: "accessNotConfigured" }] } })), /n'est pas activée/);
  await assert.rejects(placeLibre("a", reponse(500, {})), /500/);
});

test("tâche de la nuit : chaque étape rclone reçoit NOTRE identifiant Google", () => {
  const yml = readFileSync(new URL("../.github/workflows/sauvegarde-hors-pc.yml", import.meta.url), "utf8");
  const compte = (nom) => yml.split(`RCLONE_CONFIG_DRIVE_${nom}: \${{ secrets.RCLONE_DRIVE_${nom} }}`).length - 1;
  assert.equal(yml.split("RCLONE_CONFIG_DRIVE_TYPE: drive").length - 1, 3);
  for (const nom of ["CLIENT_ID", "CLIENT_SECRET", "TOKEN"]) assert.equal(compte(nom), 3, nom);
});
