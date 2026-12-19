import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { lireTableauEtat } from "../../backend/etat-supabase";
import { cheminTerritoire, vueTableau } from "../../etat-tableau";

// Données du tableau de bord et ce qui en est affiché : territoire ouvert,
// école ouverte, cycle, statut, année. L'agent part de son territoire et ne
// peut pas en remonter (le serveur ne lui envoie rien d'autre).
export function useTableauEtat({ utilisateur }) {
  const racine = utilisateur.territoireId || null;
  const [donnees, setDonnees] = useState(null);
  const [etat, setEtat] = useState("chargement"); // chargement, pret, erreur
  const [territoireId, setTerritoireId] = useState(racine);
  const [ecoleId, setEcoleId] = useState(null);
  const [section, setSection] = useState("");
  const [statut, setStatut] = useState("");

  // Seule la dernière demande compte : deux années choisies coup sur coup
  // n'affichent pas la première si elle répond après la seconde.
  const demande = useRef(0);
  const lire = useCallback((annee) => {
    const rang = ++demande.current;
    const siActuelle = (faire) => (valeur) => { if (rang === demande.current) faire(valeur); };
    lireTableauEtat(annee).then(
      siActuelle((lues) => { setDonnees(lues); setEtat("pret"); }),
      siActuelle(() => setEtat("erreur")),
    );
  }, []);
  useEffect(() => { lire(null); }, [lire]);
  const charger = (annee) => { setEtat("chargement"); lire(annee); };

  const vue = useMemo(
    () => (donnees ? vueTableau({ ...donnees, territoireId, ecoleId, section, statut }) : null),
    [donnees, territoireId, ecoleId, section, statut],
  );
  // Du territoire de l'agent jusqu'à celui qui est ouvert.
  const chemin = useMemo(() => {
    const complet = cheminTerritoire(donnees?.territoires || [], territoireId);
    const debut = racine ? complet.findIndex((x) => x.id === racine) : 0;
    return complet.slice(Math.max(0, debut));
  }, [donnees, territoireId, racine]);

  return {
    donnees, etat, charger, vue, chemin, racine, territoireId, section, setSection, statut, setStatut,
    ouvrirTerritoire: (id) => { setEcoleId(null); setTerritoireId(id); },
    ouvrirEcole: setEcoleId,
  };
}
