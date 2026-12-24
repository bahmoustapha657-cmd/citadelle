// ── Nouvelle clé de signature des documents ─────────────────────────────────
//   npm run qr:cle
//
// Tire une paire de clés :
//  - la PUBLIQUE est ajoutée en tête de src/reports/qr-cles-publiques.js (à
//    committer : elle ne sert qu'à vérifier) ;
//  - la PRIVÉE est écrite dans supabase/qr-cle-privee.local, ignoré par git, à
//    donner à la fonction Edge puis à supprimer :
//      supabase secrets set --env-file supabase/qr-cle-privee.local
//
// Jamais affichée à l'écran. Perdue, elle se remplace (relancer ce script) :
// les documents déjà imprimés gardent leur clé publique dans la liste.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export const FICHIER_PUBLIC = "src/reports/qr-cles-publiques.js";
export const FICHIER_PRIVE = "supabase/qr-cle-privee.local";
const DEBUT = "export const CLES_PUBLIQUES_QR = [\n";

export async function nouvelleCle() {
  const paire = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const { kty, crv, x, y } = await crypto.subtle.exportKey("jwk", paire.publicKey);
  const { d } = await crypto.subtle.exportKey("jwk", paire.privateKey);
  return { publique: { kty, crv, x, y }, privee: { kty, crv, x, y, d } };
}

// Source du module des clés publiques, la nouvelle clé en tête.
export function ajouterClePublique(source, cle) {
  const texte = source.replace(/\r\n/g, "\n");
  if (!texte.includes(DEBUT)) throw new Error(`${FICHIER_PUBLIC} : liste CLES_PUBLIQUES_QR introuvable.`);
  const { kty, crv, x, y } = cle;
  return texte.replace(DEBUT, () => `${DEBUT}  { kty: "${kty}", crv: "${crv}", x: "${x}", y: "${y}" },\n`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  // Une clé pas encore donnée au serveur ne doit pas être écrasée.
  if (existsSync(FICHIER_PRIVE)) {
    console.error(`${FICHIER_PRIVE} existe déjà : donnez cette clé à la fonction Edge puis supprimez le fichier.`);
    process.exit(1);
  }
  const { publique, privee } = await nouvelleCle();
  writeFileSync(FICHIER_PRIVE, `QR_CLE_PRIVEE='${JSON.stringify(privee)}'\n`, { mode: 0o600 });
  writeFileSync(FICHIER_PUBLIC, ajouterClePublique(readFileSync(FICHIER_PUBLIC, "utf8"), publique));
  console.log(`Clé publique ajoutée à ${FICHIER_PUBLIC} (à committer).`);
  console.log(`Clé privée écrite dans ${FICHIER_PRIVE} (ne jamais committer). Ensuite :`);
  console.log(`  supabase secrets set --env-file ${FICHIER_PRIVE}`);
  console.log("puis supprimez ce fichier.");
}
