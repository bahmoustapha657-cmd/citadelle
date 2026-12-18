import { useEffect, useState } from "react";
import { lireAppareils, lireAppareilsEnseignants } from "../../backend/synchro-appareils-supabase";
import { classerAppareils } from "../../synchro-appareils";

// Appareils et leur état de synchro, lus à l'ouverture de l'écran — le
// libellé de l'onglet dit d'emblée combien sont à vérifier — puis à la
// demande. C'est l'état signalé AU SERVEUR : il faut du réseau pour le lire.
//   • sans `section` : tous ceux que le compte peut voir (Comptes & Postes) ;
//   • avec `section` : les enseignants de cette section (module École, chef
//     de section ou Direction).
// `actif` faux : rien n'est lu (onglet fermé à ce compte).
export function useSynchroAppareils({ section = null, actif = true } = {}) {
  const [etat, setEtat] = useState({ chargement: true, appareils: [], maintenant: 0, erreur: null });
  // Incrémenté par « Actualiser » : relance la lecture.
  const [essai, setEssai] = useState(0);

  useEffect(() => {
    if (!actif) return undefined;
    let vivant = true;
    (section ? lireAppareilsEnseignants(section) : lireAppareils()).then((lus) => {
      if (!vivant) return;
      const maintenant = Date.now();
      setEtat({ chargement: false, appareils: classerAppareils(lus, maintenant), maintenant, erreur: null });
    }, (e) => {
      if (!vivant) return;
      const erreur = typeof navigator !== "undefined" && navigator.onLine === false
        ? "hors_ligne" : (e?.message || String(e));
      setEtat((prec) => ({ ...prec, chargement: false, erreur }));
    });
    return () => { vivant = false; };
  }, [essai, section, actif]);

  const recharger = () => {
    setEtat((prec) => ({ ...prec, chargement: true, erreur: null }));
    setEssai((n) => n + 1);
  };
  const aVerifier = actif ? etat.appareils.filter((a) => a.problemes.length > 0).length : 0;
  return { ...etat, aVerifier, recharger };
}
