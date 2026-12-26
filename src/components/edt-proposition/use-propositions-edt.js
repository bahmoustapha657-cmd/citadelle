import { useEffect, useState } from "react";
import { lireClassesAvecCompte, lirePropositions } from "../../backend/propositions-edt-supabase";

const VIDE = { chargement: true, propositions: [], avecCompte: null, erreur: "" };

// Message d'un échec : « hors_ligne » (rien n'a atteint le serveur) ou celui
// de la base, déjà en clair.
export const messageEchec = (e, t) => {
  const texte = String(e?.message || e || "");
  const reseau = globalThis.navigator?.onLine === false || /failed to fetch|networkerror|load failed|fetch failed|timeout/i.test(texte);
  return reseau ? t("edtProposition.horsLigne") : texte;
};

// Propositions d'emploi du temps, lues à l'ouverture, à la demande, et quand
// l'écran revient au premier plan (le directeur a pu décider entre-temps).
//  - `section` : celles d'une section, et ses classes dont le titulaire a un
//    compte (module École) ;
//  - sans section : celles du maître connecté.
export function usePropositionsEdt({ section = "", actif = true } = {}) {
  const [etat, setEtat] = useState(VIDE);
  const [essai, setEssai] = useState(0);

  useEffect(() => {
    if (!actif) return undefined;
    let vivant = true;
    Promise.all([lirePropositions({ section }), section ? lireClassesAvecCompte(section) : null]).then(
      ([propositions, avecCompte]) => { if (vivant) setEtat({ chargement: false, propositions, avecCompte, erreur: "" }); },
      (e) => { if (vivant) setEtat((prec) => ({ ...prec, chargement: false, erreur: e?.message || "?" })); },
    );
    return () => { vivant = false; };
  }, [section, actif, essai]);

  useEffect(() => {
    if (!actif || typeof document === "undefined") return undefined;
    const auRetour = () => { if (document.visibilityState === "visible") setEssai((n) => n + 1); };
    document.addEventListener("visibilitychange", auRetour);
    return () => document.removeEventListener("visibilitychange", auRetour);
  }, [actif]);

  return {
    ...etat, actif,
    aValider: actif ? etat.propositions.filter((p) => p.statut === "envoyee").length : 0,
    recharger: () => setEssai((n) => n + 1),
  };
}
