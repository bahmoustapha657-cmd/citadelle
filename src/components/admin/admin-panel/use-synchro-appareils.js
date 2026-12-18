import { useEffect, useState } from "react";
import { lireAppareils } from "../../../backend/synchro-appareils-supabase";
import { classerAppareils } from "../../../synchro-appareils";

// Appareils de l'école et leur état de synchro (Comptes & Postes → Appareils).
// Lu à l'ouverture du panneau — le libellé de l'onglet dit combien sont à
// vérifier — puis à la demande. C'est l'état signalé AU SERVEUR : il faut du
// réseau pour le lire.
export function useSynchroAppareils() {
  const [etat, setEtat] = useState({ chargement: true, appareils: [], maintenant: 0, erreur: null });
  // Incrémenté par « Actualiser » : relance la lecture.
  const [essai, setEssai] = useState(0);

  useEffect(() => {
    let actif = true;
    lireAppareils().then((lus) => {
      if (!actif) return;
      const maintenant = Date.now();
      setEtat({ chargement: false, appareils: classerAppareils(lus, maintenant), maintenant, erreur: null });
    }, (e) => {
      if (!actif) return;
      const erreur = typeof navigator !== "undefined" && navigator.onLine === false
        ? "hors_ligne" : (e?.message || String(e));
      setEtat((prec) => ({ ...prec, chargement: false, erreur }));
    });
    return () => { actif = false; };
  }, [essai]);

  const recharger = () => {
    setEtat((prec) => ({ ...prec, chargement: true, erreur: null }));
    setEssai((n) => n + 1);
  };
  const aVerifier = etat.appareils.filter((a) => a.problemes.length > 0).length;
  return { ...etat, aVerifier, recharger };
}
