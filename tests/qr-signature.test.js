// Demande de signature à l'impression : par lots, et jamais bloquante.
import test, { before, mock } from "node:test";
import assert from "node:assert/strict";
import { nouvelleCle } from "../scripts/cle-qr.mjs";
import { importerClePrivee, signerTexte } from "../supabase/functions/signer-documents/signature.ts";
import { creerSignataire, MOTIFS, TAILLE_LOT } from "../src/reports/qr-signature.js";
import { estNonSigne, qrSecuriseImgHtml } from "../src/reports/qr.js";

const CODE = "ecole-essai";
let publique, privee;
before(async () => {
  const cle = await nouvelleCle();
  publique = cle.publique;
  privee = await importerClePrivee(JSON.stringify(cle.privee));
  mock.method(console, "warn", () => {});
});

const serveur = (appels = [], code = CODE) => async (textes) => {
  appels.push(textes.length);
  return Promise.all(textes.map(async (t) => (await signerTexte(t, code, privee, new Date("2026-12-21T10:00:00Z"))).jeton));
};
const signataire = (options) => creerSignataire({ cles: [publique], enLigne: () => true, ...options });

test("impression groupée : un appel par lot, chaque élève reçoit SON jeton", async () => {
  const appels = [];
  const demander = signataire({ signer: serveur(appels) });
  const total = TAILLE_LOT * 2 + 30;
  const recus = await Promise.all(Array.from({ length: total }, (_, i) => demander(`T:B|E:ESSAI ${i}`, CODE)));
  assert.deepEqual(appels, [TAILLE_LOT, TAILLE_LOT, 30]);
  const { ouvrirJetonSigne } = await import("../src/reports/qr-signe.js");
  for (const i of [0, 99, 100, total - 1]) {
    assert.equal((await ouvrirJetonSigne(recus[i].jeton, CODE, [publique])).texte, `T:B|E:ESSAI ${i}`);
  }
});

test("hors ligne : réponse immédiate, le serveur n'est pas appelé", async () => {
  const signer = mock.fn();
  assert.deepEqual(await signataire({ signer, enLigne: () => false })("T:B", CODE), { motif: MOTIFS.HORS_LIGNE });
  assert.equal(signer.mock.callCount(), 0);
});

test("réseau coupé, compte sans droit, serveur en erreur ou muet : jamais bloqué", async () => {
  const echec = (e) => async () => { throw e; };
  assert.deepEqual(await signataire({ signer: echec(new Error("500")) })("T:B", CODE), { motif: MOTIFS.INDISPONIBLE });
  assert.deepEqual(await signataire({ signer: echec(Object.assign(new Error("403"), { refus: true })) })("T:B", CODE), { motif: MOTIFS.REFUS });
  assert.deepEqual(await signataire({ signer: () => new Promise(() => {}), delaiMs: 20 })("T:B", CODE), { motif: MOTIFS.INDISPONIBLE });
  let enLigne = true;
  const coupure = async () => { enLigne = false; throw new Error("Failed to fetch"); };
  assert.deepEqual(await signataire({ signer: coupure, enLigne: () => enLigne })("T:B", CODE), { motif: MOTIFS.HORS_LIGNE });
});

test("jeton que l'application ne saurait pas vérifier : on n'imprime pas un « faux »", async () => {
  assert.deepEqual(await signataire({ signer: serveur([], "autre-ecole") })("T:B", CODE), { motif: MOTIFS.INDISPONIBLE });
  const echange = async (textes) => serveur()(textes.map(() => "T:B|E:un autre"));
  assert.deepEqual(await signataire({ signer: echange })("T:B|E:ESSAI Paul", CODE), { motif: MOTIFS.INDISPONIBLE });
});

test("sans clé publique : l'impression reste celle d'avant", async () => {
  assert.deepEqual(await creerSignataire({ cles: [] })("T:B", CODE), { motif: MOTIFS.INACTIVE });
});

test("qrSecuriseImgHtml : le QR s'imprime toujours", async () => {
  const html = await qrSecuriseImgHtml("T:B|E:ESSAI Paul", { code: CODE }, { size: 92 });
  assert.match(html, /^<img [^>]*width="92"/);
  assert.equal(estNonSigne('<img data-non-signe="1" src="x">'), true);
  assert.equal(estNonSigne('<img src="x">'), false);
});
