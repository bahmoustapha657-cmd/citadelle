// ── Signature des QR de documents ───────────────────────────────────────────
// Module sans dépendance à Deno ni à supabase-js : index.ts l'importe, et
// tests/signer-documents.test.js le charge tel quel. Le rangement et la
// vérification viennent de l'application (_shared/app, copie de src/).
import {
  ALGO_CLE, ALGO_SIGNATURE, assemblerJeton, empreinteSignature, messageASigner, rangerContenu,
} from "../_shared/app/src/reports/qr-signe.js";

// Secret QR_CLE_PRIVEE : la clé privée, au format JWK.
export const importerClePrivee = (jwk: string): Promise<CryptoKey> =>
  crypto.subtle.importKey("jwk", JSON.parse(jwk), ALGO_CLE, false, ["sign"]);

export type DocumentSigne = { jeton: string; empreinte: string };

export async function signerTexte(texte: string, codeEcole: string, cle: CryptoKey, emisLe: Date): Promise<DocumentSigne> {
  const contenu = rangerContenu(texte, emisLe);
  const signature = new Uint8Array(
    await crypto.subtle.sign(ALGO_SIGNATURE, cle, messageASigner(codeEcole, contenu) as BufferSource),
  );
  return { jeton: await assemblerJeton(signature, contenu, codeEcole), empreinte: empreinteSignature(signature) };
}
