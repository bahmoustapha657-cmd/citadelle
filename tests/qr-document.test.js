// Ce que le papier dit d'un document signé, ou non signé.
import test, { mock } from "node:test";
import assert from "node:assert/strict";

const ignore = typeof mock.module !== "function" ? "mock.module absent : lancer avec --experimental-test-module-mocks" : false;
const reel = await import("../src/reports/qr-signature.js");
let reponse = {};
if (!ignore) {
  mock.module(new URL("../src/reports/qr-signature.js", import.meta.url).href, {
    namedExports: { ...reel, demanderSignature: async () => reponse },
  });
}
const { estNonSigne, legendeQr, qrSecuriseImgHtml } = await import("../src/reports/qr.js");
const { mentionsPied } = await import("../src/reports/bulletins/bulletin-pro-commun.js");
const ECOLE = { code: "ecole-essai", nom: "École Essai" };
const imprimer = (r) => { reponse = r; return qrSecuriseImgHtml("T:B|E:ESSAI Paul", ECOLE, { size: 92 }); };

test("signé : le QR porte le jeton du serveur, sans avertissement", { skip: ignore }, async () => {
  const html = await imprimer({ jeton: "EQR3.JETON" });
  assert.equal(estNonSigne(html), false);
  assert.equal(legendeQr(html), "Vérification");
  assert.doesNotMatch(html, /qr-avis/);
});

test("hors ligne ou serveur muet : le QR s'imprime, le papier et l'écran le disent", { skip: ignore }, async () => {
  for (const [motif, avis] of [[reel.MOTIFS.HORS_LIGNE, /sans connexion/], [reel.MOTIFS.INDISPONIBLE, /serveur/]]) {
    const html = await imprimer({ motif });
    assert.match(html, /^<img data-non-signe="1" [^>]*width="92"/);
    assert.equal(legendeQr(html), "Copie non signée");
    assert.match(html, /class="qr-avis"/);
    assert.match(html, avis);
    assert.match(html, /@media print\{\.qr-avis\{display:none!important\}\}/);
  }
});

test("espace parent ou enseignant : mention sur le papier, pas de bandeau", { skip: ignore }, async () => {
  const html = await imprimer({ motif: reel.MOTIFS.REFUS });
  assert.equal(legendeQr(html), "Copie non signée");
  assert.doesNotMatch(html, /qr-avis/);
});

test("signature pas en service : document inchangé", { skip: ignore }, async () => {
  const html = await imprimer({ motif: reel.MOTIFS.INACTIVE });
  assert.match(html, /^<img [^>]*\/>$/);
  assert.equal(estNonSigne(html), false);
});

test("bulletin non signé : il n'annonce pas d'authenticité vérifiable", { skip: ignore }, async () => {
  const qr = await imprimer({ motif: reel.MOTIFS.HORS_LIGNE });
  assert.doesNotMatch(mentionsPied(ECOLE, "college", "B-1", !!qr && !estNonSigne(qr)), /authenticité/);
});
