// ── Demander la signature des documents à imprimer ──────────────────────────
// Une impression groupée demande des centaines de QR d'un coup : les demandes
// du même instant partent ensemble, par lots, au lieu d'un appel par bulletin.
//
// L'impression n'est JAMAIS bloquée : sans réseau, sans droit de signer ou si
// le serveur ne répond pas, le document sort avec un QR non signé, que le
// scanner annonce « non garanti » (cf. qr.js).
import { CLES_PUBLIQUES_QR } from "./qr-cles-publiques.js";
import { normaliserTexte, ouvrirJetonSigne } from "./qr-signe.js";

export const TAILLE_LOT = 100; // LOT_MAX de la fonction Edge
export const DELAI_MS = 8000; // au-delà, on imprime sans signature

// Pourquoi un document n'est pas signé.
export const MOTIFS = {
  HORS_LIGNE: "hors-ligne",
  REFUS: "refus", // compte qui ne signe pas : parent, enseignant…
  INDISPONIBLE: "indisponible", // serveur muet ou en erreur
  INACTIVE: "inactive", // aucune clé publique : signature pas en service
};

const appelServeur = async (textes) => (await import("../backend/signature-documents-supabase.js")).signerLot(textes);

const avecDelai = (promesse, ms) => new Promise((resolve, reject) => {
  const minuterie = setTimeout(() => reject(new Error("SIGNATURE_DELAI")), ms);
  promesse.then(resolve, reject).finally(() => clearTimeout(minuterie));
});

export function creerSignataire({ cles = CLES_PUBLIQUES_QR, signer = appelServeur, delaiMs = DELAI_MS, enLigne = () => globalThis.navigator?.onLine !== false } = {}) {
  let attente = [];

  async function traiterLot(lot) {
    let jetons;
    try {
      jetons = await avecDelai(signer(lot.map((d) => d.texte)), delaiMs);
    } catch (e) {
      const motif = e?.refus ? MOTIFS.REFUS : enLigne() ? MOTIFS.INDISPONIBLE : MOTIFS.HORS_LIGNE;
      if (motif === MOTIFS.INDISPONIBLE) console.warn("[EduGest] signature des documents :", e?.message || e);
      lot.forEach((d) => d.resolve({ motif }));
      return;
    }
    await Promise.all(lot.map(async (d, i) => {
      // Relu comme le fera le scanner AVANT d'imprimer : si la clé du serveur
      // et celle de l'application ne vont pas ensemble, mieux vaut un document
      // « non garanti » qu'un document qui passerait pour un faux.
      const lu = await ouvrirJetonSigne(jetons[i], d.codeEcole, cles).catch(() => null);
      if (lu && lu.texte === normaliserTexte(d.texte)) d.resolve({ jeton: jetons[i] });
      else {
        console.warn("[EduGest] signature des documents : jeton non vérifiable");
        d.resolve({ motif: MOTIFS.INDISPONIBLE });
      }
    }));
  }

  function vider() {
    const demandes = attente;
    attente = [];
    for (let i = 0; i < demandes.length; i += TAILLE_LOT) traiterLot(demandes.slice(i, i + TAILLE_LOT));
  }

  // → { jeton } signé, ou { motif }. Ne lève jamais.
  return function demanderSignature(texte, codeEcole) {
    if (!cles.length) return Promise.resolve({ motif: MOTIFS.INACTIVE });
    if (!enLigne()) return Promise.resolve({ motif: MOTIFS.HORS_LIGNE });
    if (!codeEcole || !normaliserTexte(texte)) return Promise.resolve({ motif: MOTIFS.INDISPONIBLE });
    return new Promise((resolve) => {
      attente.push({ texte, codeEcole, resolve });
      if (attente.length === 1) setTimeout(vider, 0);
    });
  };
}

export const demanderSignature = creerSignataire();
