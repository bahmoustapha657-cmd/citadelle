// ── Qui peut faire signer quel document ─────────────────────────────────────
// Règles PURES (testées par tests/signer-documents.test.js). Les droits sont
// lus en base (droits_signature), jamais dans la demande.
//
// Signer, c'est engager l'école. Un parent ou un enseignant imprime depuis son
// espace, mais sa copie n'est pas signée.
import { lireTexteQr } from "../_shared/app/src/reports/qr-signe.js";

export type Droits = {
  ecole_id: string;
  code: string;
  compte_id: string;
  nom: string | null;
  pedagogie: boolean; // bulletins, attestations, certificats
  caisse: boolean; // reçus
};
export type Refus = { statut: number; error: string };
export type DocumentDemande = { type: string; texte: string };

export const LOT_MAX = 100;
const LONGUEUR_MAX = 1500; // un reçu de famille nombreuse en fait moins de 600

const DROIT_PAR_TYPE: Record<string, "pedagogie" | "caisse"> = {
  B: "pedagogie", // bulletin
  A: "pedagogie", // attestation
  C: "pedagogie", // certificat de niveau
  R: "caisse", // reçu
};

// Demande → documents reconnus, ou le refus à renvoyer tel quel. Un lot est
// signé en entier ou pas du tout.
export function controlerDemande(droits: Droits | null, documents: unknown): { documents: DocumentDemande[] } | { refus: Refus } {
  const refuser = (statut: number, error: string) => ({ refus: { statut, error } });
  if (!droits?.ecole_id || !droits.code) return refuser(403, "Compte sans école en service.");
  if (!Array.isArray(documents) || !documents.length) return refuser(400, "Aucun document à signer.");
  if (documents.length > LOT_MAX) return refuser(400, `Au plus ${LOT_MAX} documents à la fois.`);
  const acceptes: DocumentDemande[] = [];
  for (const texte of documents) {
    if (typeof texte !== "string" || texte.length > LONGUEUR_MAX) return refuser(400, "Document illisible.");
    const type = lireTexteQr(texte)?.find(([cle]: string[]) => cle === "T")?.[1] ?? "";
    const droit = Object.hasOwn(DROIT_PAR_TYPE, type) ? DROIT_PAR_TYPE[type] : null;
    if (!droit) return refuser(400, "Ce type de document ne se signe pas.");
    if (!droits[droit]) return refuser(403, "Votre compte ne peut pas signer ce document.");
    acceptes.push({ type, texte });
  }
  return { documents: acceptes };
}
