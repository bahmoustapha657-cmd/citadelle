// ── Clés PUBLIQUES de vérification des documents signés ─────────────────────
// Elles permettent de vérifier une signature, jamais d'en produire une : leur
// place est dans l'application. La clé privée correspondante ne vit que dans
// les secrets de la fonction Edge signer-documents.
//
// La première est la clé en service ; les suivantes, plus anciennes, restent
// pour vérifier les documents déjà imprimés. Ajouter une clé :
//   npm run qr:cle       (cf. docs/documents-signes.md)
//
// Liste vide : signature pas encore mise en service. Les documents
// s'impriment comme avant et le scanner les annonce « non garantis ».
export const CLES_PUBLIQUES_QR = [
  { kty: "EC", crv: "P-256", x: "wzpeglwJrjPvLQ_ILKJD4hl5jb9eYO5dIFQlTr4DNh8", y: "gd6ELXy6b7AMrZrIQeR_aCCezLhyG-fRl1nbhmDW7r0" },
];
