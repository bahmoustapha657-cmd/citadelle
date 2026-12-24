// Fonction Edge signer-documents : qui peut faire signer quoi, et la clé.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { controlerDemande, LOT_MAX } from "../supabase/functions/signer-documents/droits.ts";
import { ajouterClePublique, FICHIER_PRIVE, FICHIER_PUBLIC, nouvelleCle } from "../scripts/cle-qr.mjs";
import { CLES_PUBLIQUES_QR } from "../src/reports/qr-cles-publiques.js";
import { TAILLE_LOT } from "../src/reports/qr-signature.js";

const droits = (d = {}) => ({ ecole_id: "e1", code: "ecole-essai", compte_id: "c1", nom: "Compte Essai", pedagogie: false, caisse: false, ...d });
const statut = (d, documents) => controlerDemande(d, documents).refus?.statut ?? "accepté";

test("bulletins, attestations et certificats : comptes des sections", () => {
  for (const t of ["B", "A", "C"]) {
    assert.equal(statut(droits({ pedagogie: true }), [`T:${t}|E:ESSAI Paul`]), "accepté");
    assert.equal(statut(droits({ caisse: true }), [`T:${t}|E:ESSAI Paul`]), 403);
  }
});

test("reçus : comptes de la comptabilité", () => {
  assert.equal(statut(droits({ caisse: true }), ["T:R|S:500000 GNF"]), "accepté");
  assert.equal(statut(droits({ pedagogie: true }), ["T:R|S:500000 GNF"]), 403);
});

test("parent, enseignant, compte sans école : rien ne se signe", () => {
  assert.equal(statut(droits(), ["T:B|M:18.00/20"]), 403);
  assert.equal(statut(null, ["T:B|M:18.00/20"]), 403);
  assert.equal(statut(droits({ code: "", pedagogie: true }), ["T:B"]), 403);
});

test("un seul document refusé, et tout le lot l'est", () => {
  const d = droits({ pedagogie: true });
  assert.equal(statut(d, ["T:B|E:ESSAI Paul", "T:R|S:1 GNF"]), 403);
  for (const mauvais of ["T:P|X:1 GNF", "T:Z", "T:constructor", "E:ESSAI Paul", "n'importe quoi", "", 12, null, `T:B|E:${"x".repeat(2000)}`]) {
    assert.equal(statut(d, ["T:B|E:ESSAI Paul", mauvais]), 400, String(mauvais).slice(0, 30));
  }
});

test("lot vide, trop grand ou mal formé : refusé ; même taille des deux côtés", () => {
  const d = droits({ pedagogie: true });
  for (const documents of [undefined, "T:B", [], Array(LOT_MAX + 1).fill("T:B")]) assert.equal(statut(d, documents), 400);
  assert.equal(controlerDemande(d, Array(LOT_MAX).fill("T:B")).documents.length, LOT_MAX);
  assert.equal(TAILLE_LOT, LOT_MAX);
});

test("nouvelle clé : la publique en tête de liste, la privée jamais dedans", async () => {
  const [a, b] = [await nouvelleCle(), await nouvelleCle()];
  const source = ajouterClePublique(ajouterClePublique(readFileSync(FICHIER_PUBLIC, "utf8"), a.publique), b.publique);
  assert.ok(source.indexOf(b.publique.x) < source.indexOf(a.publique.x));
  assert.ok(!source.includes(a.privee.d) && !source.includes(b.privee.d));
  assert.throws(() => ajouterClePublique("autre fichier", a.publique), /introuvable/);
});

test("l'application ne contient aucune clé privée, et git ignore son fichier", () => {
  for (const cle of CLES_PUBLIQUES_QR) assert.deepEqual(Object.keys(cle).sort(), ["crv", "kty", "x", "y"]);
  assert.match(FICHIER_PRIVE, /\.local$/);
  assert.match(readFileSync(".gitignore", "utf8"), /^\*\.local\r?$/m);
});

test("registre : lecture réservée, écriture par le serveur seulement", () => {
  const sql = readFileSync("supabase/migrations/20261221213852_documents_signes.sql", "utf8");
  assert.match(sql, /alter table public\.documents_signes enable row level security/);
  assert.match(sql, /revoke all on table public\.documents_signes from public, anon, authenticated/);
  assert.doesNotMatch(sql, /for (insert|update|delete|all)\b/i);
  // Réimprimé le même jour, un document porte la même signature : une contrainte
  // d'unicité ferait échouer la réimpression.
  assert.doesNotMatch(sql, /unique\s*(index|\()/i);
  assert.match(sql, /revoke all on function public\.droits_signature\(\) from public, anon/);
});
