// ══════════════════════════════════════════════════════════════
//  Équipes de balayage : une copie sur l'appareil, une pour la classe
// ══════════════════════════════════════════════════════════════
// L'enseignant prépare les équipes sur son téléphone, le bureau du chef de
// section imprime : les deux doivent voir les mêmes. La base garde celles de
// la classe (table services_balayage) ; l'appareil en garde une copie pour
// travailler sans réseau. Sans React ni Supabase : `lire` et `enregistrer`
// sont fournis (backend/service-balayage-supabase.js).

import { memeService, serviceEnregistre } from "./documents-classe.js";

// ── Copie de l'appareil ───────────────────────────────────────
// Seulement les identifiants des élèves, jamais leurs noms. `version` : celle
// de la base que l'appareil connaît (0 : aucune) ; `aEnvoyer` : changée ici et
// pas encore partagée.

const cleService = ({ ownerId, annee, classe }) => `lc-balayage:${ownerId || "?"}|${annee || ""}|${classe || ""}`;

const stockageLocal = () => {
  try { return typeof window !== "undefined" ? window.localStorage : null; } catch { return null; }
};

export function lireService(contexte, jours = [], stockage = stockageLocal()) {
  try {
    const garde = JSON.parse(stockage?.getItem(cleService(contexte)) || "null");
    if (!garde) throw new Error("vide");
    const version = Number.isInteger(garde.version) ? garde.version : 0;
    // Équipes gardées avant le partage (pas de version) : à partager.
    return { ...serviceEnregistre(garde, jours), version, aEnvoyer: garde.aEnvoyer !== false };
  } catch {
    return { ...serviceEnregistre(null), version: 0, aEnvoyer: false };
  }
}

// Renvoie false si l'appareil refuse (stockage plein ou bloqué).
export function garderService(contexte, jours, { semaines, affectations, version = 0, aEnvoyer = true }, stockage = stockageLocal()) {
  try {
    if (!stockage) return false;
    stockage.setItem(cleService(contexte), JSON.stringify({ jours, semaines, affectations, version, aEnvoyer }));
    return true;
  } catch {
    return false;
  }
}

// ── Partage ───────────────────────────────────────────────────

const panneReseau = (e) => globalThis.navigator?.onLine === false
  || /failed to fetch|networkerror|load failed|fetch failed|timeout/i.test(String(e?.message || e || ""));

// Service d'UNE classe. `statut` :
//  · "lecture"   première lecture en cours : rien n'est encore sûr ;
//  · "aucun"     personne n'a encore enregistré d'équipes ;
//  · "partage"   les équipes affichées sont celles de la classe ;
//  · "remplace"  quelqu'un d'autre les a changées entre-temps : les siennes
//                sont affichées, le changement fait ici est abandonné ;
//  · "horsLigne" pas de réseau : copie de l'appareil ;
//  · "refus"     l'école n'a pas pu lire ou enregistrer.
export function creerPartageBalayage({ contexte, jours, lire, enregistrer, stockage = stockageLocal() }) {
  let etat = { service: lireService(contexte, jours, stockage), statut: "lecture", garde: true, par: "", le: "" };
  let enCours = false;
  const abonnes = new Set();
  const poser = (suite) => { etat = { ...etat, ...suite }; abonnes.forEach((prevenir) => prevenir()); };
  const retenir = (service, suite = {}) => poser({ ...suite, service, garde: garderService(contexte, jours, service, stockage) });
  const signature = (distant) => ({ par: distant.modifiePar, le: distant.modifieLe });
  const adopter = (distant, statut) =>
    retenir({ ...serviceEnregistre(distant, jours), version: distant.version, aEnvoyer: false }, { statut, ...signature(distant) });

  // Un seul échange à la fois : un changement fait pendant l'envoi part au tour
  // suivant, avec la version que la base vient de rendre.
  const accorder = async (relire) => {
    if (enCours) return;
    enCours = true;
    try {
      if (relire) {
        const distant = await lire();
        const { service } = etat;
        if (!distant && !service.aEnvoyer) { poser({ statut: "aucun" }); return; }
        if (distant && (!service.aEnvoyer || distant.version !== service.version)) {
          const perdu = service.aEnvoyer && !memeService(service, serviceEnregistre(distant, jours));
          adopter(distant, perdu ? "remplace" : "partage");
          return;
        }
      }
      while (etat.service.aEnvoyer) {
        const parti = etat.service;
        const recu = await enregistrer({ ...parti, jours });
        // Un envoi arrivé dont la réponse s'était perdue n'est pas un conflit.
        if (recu.conflit && !memeService(parti, serviceEnregistre(recu, jours))) { adopter(recu, "remplace"); return; }
        retenir({ ...etat.service, version: recu.version, aEnvoyer: etat.service !== parti }, { statut: "partage", ...signature(recu) });
      }
    } catch (e) {
      poser({ statut: panneReseau(e) ? "horsLigne" : "refus" });
    } finally {
      enCours = false;
    }
  };

  return {
    etat: () => etat,
    abonner: (prevenir) => { abonnes.add(prevenir); return () => abonnes.delete(prevenir); },
    synchroniser: () => accorder(true),
    changer: ({ semaines, affectations }) => {
      retenir({ semaines, affectations, version: etat.service.version, aEnvoyer: true });
      return accorder(false);
    },
  };
}
