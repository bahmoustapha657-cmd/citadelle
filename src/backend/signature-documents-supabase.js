// ── Signature des QR de documents : appels au serveur ───────────────────────
// La fonction Edge signer-documents signe ce que le compte connecté a le droit
// de signer ; le registre documents_signes garde qui a signé quoi.
import { getSupabase } from "../supabaseClient";

// Textes de QR → jetons signés, dans le même ordre. Lève une erreur sinon ;
// `refus: true` quand le serveur a répondu que ce compte ne signe pas.
export async function signerLot(textes) {
  const { data, error } = await getSupabase().functions.invoke("signer-documents", { body: { documents: textes } });
  if (error) {
    const erreur = new Error(error.message || "SIGNATURE_IMPOSSIBLE");
    erreur.refus = error.context?.status === 403;
    throw erreur;
  }
  if (!Array.isArray(data?.jetons) || data.jetons.length !== textes.length) throw new Error("SIGNATURE_REPONSE_INVALIDE");
  return data.jetons;
}

// Première impression d'un document scanné, au registre → { signataire,
// signe_le }, ou null : hors ligne, ou compte qui n'ouvre pas l'Historique (la
// base ne la lui montre pas). Réimprimé le même jour, un document porte la même
// signature : plusieurs lignes possibles.
export async function signataireDuDocument(empreinte) {
  if (!empreinte || globalThis.navigator?.onLine === false) return null;
  try {
    const { data } = await getSupabase().from("documents_signes")
      .select("signataire, signe_le") // i18n-ignore : noms de colonnes
      .eq("empreinte", empreinte).order("signe_le").limit(1).maybeSingle();
    return data || null;
  } catch {
    return null;
  }
}
