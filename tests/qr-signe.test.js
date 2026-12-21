// Documents signés par le serveur : ce que le scanner accepte, refuse, ou lit
// avec un avertissement. Clés d'essai tirées à chaque exécution.
import test, { before } from "node:test";
import assert from "node:assert/strict";
import QRCode from "qrcode";
import { nouvelleCle } from "../scripts/cle-qr.mjs";
import { importerClePrivee, signerTexte } from "../supabase/functions/signer-documents/signature.ts";
import { b45Decode, b45Encode, encryptQrPayload } from "../src/reports/qr-crypto.js";
import { lireContenu, normaliserTexte, ouvrirJetonSigne, rangerContenu } from "../src/reports/qr-signe.js";
import { verifierQr } from "../src/reports/qr-verification.js";
import { qrPayload } from "../src/reports/qr.js";

const ECOLE = { code: "ecole-essai", nom: "École Essai" };
const AUTRE = { code: "autre-ecole", nom: "Autre École" };
const LE = new Date("2026-12-21T10:00:00Z");
const BULLETIN = qrPayload({
  EduGest: "Bulletin", Eleve: "ESSAI Aminata", IEN: "GN2024123456789", Classe: "10ème Année A",
  Periode: "T1", Moy: "12.45/20", Annee: "2026-2027",
});

let publique, clePrivee, autreCle;
const signer = async (texte, code = ECOLE.code, cle = clePrivee) => (await signerTexte(texte, code, cle, LE)).jeton;

before(async () => {
  const a = await nouvelleCle();
  const b = await nouvelleCle();
  publique = a.publique;
  clePrivee = await importerClePrivee(JSON.stringify(a.privee));
  autreCle = { publique: b.publique, privee: await importerClePrivee(JSON.stringify(b.privee)) };
});

test("document intact : accepté, avec ses champs et sa date d'émission", async () => {
  const { empreinte, ...lu } = await verifierQr(await signer(BULLETIN), ECOLE, [publique]);
  assert.match(empreinte, /^[0-9a-f]{32}$/);
  assert.deepEqual(lu, {
    etat: "signe", type: "Bulletin", emisLe: "2026-12-21",
    champs: [
      ["Élève", "ESSAI Aminata"], ["Matricule", "GN2024123456789"], ["Classe", "10ème Année A"],
      ["Période", "T1"], ["Moyenne", "12.45/20"], ["Année", "2026-2027"],
    ],
  });
});

test("document modifié : refusé, quel que soit l'octet touché", async () => {
  const octets = b45Decode((await signer(BULLETIN)).slice(5));
  for (let i = 0; i < octets.length; i += 1) {
    const faux = octets.slice();
    faux[i] ^= 1;
    assert.deepEqual(await verifierQr(`EQR3.${b45Encode(faux)}`, ECOLE, [publique]), { etat: "inconnu" }, `octet ${i}`);
  }
});

test("jeton d'une autre école : refusé dans les deux sens", async () => {
  assert.deepEqual(await verifierQr(await signer(BULLETIN, AUTRE.code), ECOLE, [publique]), { etat: "inconnu" });
  assert.deepEqual(await verifierQr(await signer(BULLETIN), AUTRE, [publique]), { etat: "inconnu" });
});

test("signature faite avec une autre clé que celle du serveur : refusée", async () => {
  const faux = await signer(BULLETIN, ECOLE.code, autreCle.privee);
  assert.deepEqual(await verifierQr(faux, ECOLE, [publique]), { etat: "inconnu" });
});

test("changement de clé : les documents déjà imprimés restent garantis", async () => {
  const ancien = await signer(BULLETIN, ECOLE.code, autreCle.privee);
  assert.equal((await verifierQr(ancien, ECOLE, [publique, autreCle.publique])).etat, "signe");
});

test("anciens formats EQR1 et EQR2 : lus, jamais présentés comme garantis", async () => {
  const eqr2 = await verifierQr(await encryptQrPayload("T:R|E:ESSAI Paul|S:500000 GNF", ECOLE.code), ECOLE, [publique]);
  assert.deepEqual(eqr2, { etat: "non-garanti", type: "Reçu", champs: [["Élève", "ESSAI Paul"], ["Total payé", "500000 GNF"]] });
  // Jeton EQR1 réel de tests/qr-crypto.test.js.
  const eqr1 = "EQR1.5Eh_0anmyjcG7qc-GRVVbmh_3mMKoTEG7MlADaMdIxM4TFwG8QpaB3pcIuqjbNuJrlIkTF3nob1mmDl9USGzUP8cjX3vvxJrqD73gv6HonVKvBs1ENEnzPMuFQsgFXX_KHNrZFroZWfExbRy1U3RrneufvMhB4vclqzON6lmAopqhx_w5VM";
  assert.equal((await verifierQr(eqr1, { code: "citadelle" }, [publique])).etat, "non-garanti");
});

test("sans clé publique (signature pas en service) : rien n'est annoncé garanti", async () => {
  assert.deepEqual(await verifierQr(await signer(BULLETIN), ECOLE, []), { etat: "inconnu" });
});

test("jeton signé tronqué, vide ou sans rapport : refusé sans erreur", async () => {
  const jeton = await signer(BULLETIN);
  for (const brut of ["EQR3.", "EQR3.AB", jeton.slice(0, -4), jeton.slice(0, 60), jeton.toLowerCase(), "https://example.com", "", null]) {
    assert.deepEqual(await verifierQr(brut, ECOLE, [publique]), { etat: "inconnu" }, String(brut));
  }
});

test("jeton signé : alphabet alphanumérique du QR, jamais d'espace finale", async () => {
  // Une espace finale serait perdue au moindre trim() d'un lecteur de QR.
  for (let i = 0; i < 100; i += 1) assert.match(await signer(`T:B|E:${"x".repeat(i + 1)}`), /^EQR3\.[0-9A-Z $%*+\-./:]+[0-9A-Z$%*+\-./:]$/);
});

test("le contenu ne se lit pas dans le jeton", async () => {
  const texte = new TextDecoder().decode(b45Decode((await signer(BULLETIN)).slice(5)));
  assert.doesNotMatch(texte, /ESSAI|Aminata|GN2024/);
});

// ── Rangement compact ───────────────────────────────────────────────────────

test("rangement sans perte : chaque valeur se relit à l'identique", () => {
  const valeurs = [
    "2026-2027", "2026-2028", "1999-2000", "2255-2256", "2256-2257",
    "02/10/2023", "31/02/2026", "29/02/2024", "01/01/1900", "31/12/1899", "2/1/2020",
    "0 GNF", "500000 GNF", "007 GNF", "4500000 GNF", "123456789012345 GNF", "1234567890123456 GNF", "12.5 GNF",
    "12.45/20", "0.00/10", "9.5/10", "012.45/20", "655.99/255", "12.45/300", "10.00/0",
    "Oct", "Oct,Nov,Déc,Jan,Fév,Mar,Avr,Mai,Jun", "Nov,Oct", "Oct,Oct", "Sep,Aoû", "Oct,,Nov", "Aoû,Sep",
    "10ème Année A", "1ère Année", "Terminale SM", "6ème Année A (2025-2026)", "(2025-2027)", "(2099-2100)",
    "GN2024123456789", "ATT-ESS-26-GN2024123456789", "É à ç — « Diallo » أمينة 😀", "x".repeat(400), "$& $1 \\u0001",
  ];
  for (const cle of ["E", "I"]) for (const v of valeurs) {
    const texte = cle === "I" ? `T:B|I:${v}` : `T:B|E:${v}|I:GN2024123456789`;
    assert.equal(lireContenu(rangerContenu(texte, LE)).texte, texte);
  }
});

test("rangement : contenu refusé plutôt que déformé", () => {
  for (const texte of ["", "sans clé", "EduGest:Bulletin", "T:B|T:R", "T:B|encore"]) {
    assert.throws(() => rangerContenu(texte, LE), /QR_CONTENU_INVALIDE/, texte);
    assert.equal(normaliserTexte(texte), null);
  }
  assert.equal(normaliserTexte("T:B|E:a\u0001b |C:"), "T:B|E:a b");
  assert.throws(() => rangerContenu("T:B", new Date("invalide")), /QR_DATE_INVALIDE/);
});

// Même garde-fou de lisibilité que tests/qr-payload.test.js : ≤ 53 modules.
test("les QR signés restent peu denses (version ≤ 9)", async () => {
  for (const nom of ["DIALLO Mamadou Aliou", "ESSAI-LONGUEUR Mamadou Aliou Ibrahima"]) {
    const documents = {
      bulletin: { EduGest: "Bulletin", Eleve: nom, IEN: "GN2024123456789", Classe: "10ème Année A", Periode: "1er Trimestre", Moy: "12.45/20", Annee: "2025-2026" },
      recu: { EduGest: "Recu", Eleve: nom, Classe: "10ème Année A", IEN: "GN2024123456789", Total: "4500000 GNF", Mois: "Oct,Nov,Déc,Jan,Fév,Mar,Avr,Mai,Jun" },
      attestation: { EduGest: "Attestation", Num: "ATT-ESS-26-GN2024123456789", Eleve: nom, IEN: "GN2024123456789", DerniereClasse: "10ème Année A (2025-2026)", Annee: "2025-2026", Moy: "12.45/20", Du: "02/10/2023", Au: "30/06/2026" },
      certificat: { EduGest: "Certificat de niveau", Num: "CN-ESS-26-GN2024123456789", Eleve: nom, IEN: "GN2024123456789", DerniereClasse: "6ème Année A (2025-2026)", Annee: "2025-2026", Moy: "8.20/10", Du: "01/10/2020", Au: "30/06/2026" },
    };
    for (const [type, champs] of Object.entries(documents)) {
      const { version, modules } = QRCode.create(await signer(qrPayload(champs)), { errorCorrectionLevel: "M" });
      assert.ok(version <= 9, `${type}, ${nom} : version ${version} (${modules.size} modules)`);
    }
  }
});

test("reçu famille : pas plus dense signé qu'avant", async () => {
  const enfants = (n) => qrPayload({
    EduGest: "Recu", Tuteur: "DIALLO Mamadou Aliou", Total: "4500000 GNF",
    Eleve: Array.from({ length: n }, (_, i) => `DIALLO Mamadou Aliou (${i + 5}ème Année A)`).join(", "),
  });
  for (const n of [2, 3, 5]) {
    const version = async (jeton) => QRCode.create(await jeton, { errorCorrectionLevel: "M" }).version;
    const [signe, avant] = [await version(signer(enfants(n))), await version(encryptQrPayload(enfants(n), ECOLE.code))];
    assert.ok(signe <= avant + 1, `${n} enfants : version ${signe}, ${avant} avant`);
  }
});

test("ouvrirJetonSigne : sans code d'école, rien n'est vérifié", async () => {
  assert.equal(await ouvrirJetonSigne(await signer(BULLETIN), "", [publique]), null);
});
