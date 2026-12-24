// Ce que le papier dit d'un document signé, ou non signé.
import test, { mock } from "node:test";
import assert from "node:assert/strict";

globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
// Fenêtre d'impression factice : garde le document écrit.
const documents = [];
globalThis.window = {
  open: () => ({ document: { body: {}, write: (html) => documents.push(html), close() {} }, close() {} }),
  location: { origin: "https://exemple.test" },
};

const ignore = typeof mock.module !== "function" ? "mock.module absent : lancer avec --experimental-test-module-mocks" : false;
const reel = await import("../src/reports/qr-signature.js");
let reponse = {};
const demandes = [];
if (!ignore) {
  mock.module(new URL("../src/reports/qr-signature.js", import.meta.url).href, {
    namedExports: { ...reel, demanderSignature: async (texte, code) => { demandes.push({ texte, code }); return reponse; } },
  });
}
const { estNonSigne, legendeQr, qrSecuriseImgHtml } = await import("../src/reports/qr.js");
const { mentionsPied } = await import("../src/reports/bulletins/bulletin-pro-commun.js");
const { imprimerBulletin, imprimerBulletinsGroupes } = await import("../src/reports/bulletins.js");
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

const ELEVES = [1, 2].map((i) => ({ _id: `e${i}`, nom: "ESSAI", prenom: `Élève ${i}`, classe: "Moyenne Section", matricule: `M${i}`, ien: `GN${i}` }));
const NOTES = ELEVES.map((e, i) => ({ eleveId: e._id, matiere: "Langage", periode: "T1", note: 6 + i, type: "Devoir" }));
const MATIERES = [{ nom: "Langage" }];

test("tous les modèles de bulletin disent sur le papier qu'une copie n'est pas signée", { skip: ignore }, async () => {
  for (const modeleBulletin of ["classique", "compact", "officiel", "prestige", "contemporain"]) {
    for (const [r, attendu] of [[{ motif: reel.MOTIFS.REFUS }, true], [{ jeton: "EQR3.JETON" }, false]]) {
      reponse = r;
      documents.length = 0;
      await imprimerBulletin(ELEVES[0], NOTES, MATIERES, "T1", "primaire", 10, { ...ECOLE, modeleBulletin }, { allEleves: ELEVES, allNotes: NOTES });
      assert.equal(documents[0].includes("Copie non signée"), attendu, `${modeleBulletin}, signé : ${!attendu}`);
    }
  }
});

test("maternelle par appréciations : signé comme les autres, sans note, ni moyenne, ni rang", { skip: ignore }, async () => {
  const ecole = { ...ECOLE, notationPrescolaire: "appreciations" };
  const lancer = async (r) => {
    reponse = r;
    documents.length = 0;
    demandes.length = 0;
    await imprimerBulletinsGroupes(ELEVES, NOTES, MATIERES, "T1", "prescolaire", 10, ecole, "Moyenne Section", () => MATIERES, {}, ["T1", "T2"]);
    return documents[0];
  };
  const signe = await lancer({ jeton: "EQR3.JETON" });
  assert.match(signe, /Bulletin de la maternelle/);
  assert.doesNotMatch(signe, /Copie non signée/);
  assert.equal(demandes.length, 2);
  for (const { texte, code } of demandes) {
    assert.equal(code, "ecole-essai");
    // Type, élève, matricule, classe, période, année : rien d'autre.
    assert.deepEqual(texte.split("|").map((champ) => champ.split(":")[0]), ["T", "E", "I", "C", "P", "A"]);
    assert.match(texte, /^T:B\|/);
  }
  assert.match(await lancer({ motif: reel.MOTIFS.HORS_LIGNE }), /Copie non signée/);
});
