// ── Ce que vaut un QR scanné ────────────────────────────────────────────────
// Trois réponses, et une seule vaut preuve :
// - "signe"       : signé par le serveur pour cette école, contenu intact ;
// - "non-garanti" : lisible mais sans signature — imprimé avant les documents
//                   signés, sans connexion, ou depuis un espace parent ou
//                   enseignant ;
// - "inconnu"     : ni l'un ni l'autre (modifié, autre école, autre QR).
import { decryptQrPayload, lireChampsQr, schoolSecretCandidates } from "./qr-crypto.js";
import { estJetonSigne, ouvrirJetonSigne } from "./qr-signe.js";
import { CLES_PUBLIQUES_QR } from "./qr-cles-publiques.js";

export async function verifierQr(brut, schoolInfo = {}, cles = CLES_PUBLIQUES_QR) {
  if (estJetonSigne(brut)) {
    const lu = await ouvrirJetonSigne(brut, schoolInfo.code, cles);
    return lu ? { etat: "signe", ...lireChampsQr(lu.texte), emisLe: lu.emisLe, empreinte: lu.empreinte } : { etat: "inconnu" };
  }
  // Documents déjà imprimés : ils restent lisibles, même après un renommage de
  // l'école (cf. qr-crypto.js).
  const clair = await decryptQrPayload(brut, schoolSecretCandidates(schoolInfo));
  return clair ? { etat: "non-garanti", ...lireChampsQr(clair) } : { etat: "inconnu" };
}
