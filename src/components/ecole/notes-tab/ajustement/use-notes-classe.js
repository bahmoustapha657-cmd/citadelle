import { useEffect, useState } from "react";
import { lireNotesClasse } from "../../../../backend/ajustement-notes-supabase";

// Notes d'une classe et d'une période, lues sur le serveur à chaque choix (et
// à la demande : `relire`). etat : "vide" | "lecture" | "erreur" | "pret".
export function useNotesClasse({ section, annee, periode, classe, eleveIds }) {
  const [tour, setTour] = useState(0);
  const [lu, setLu] = useState({ cle: "", notes: [], erreur: false });
  const ids = eleveIds.join(",");
  const cle = classe && periode ? [section, annee, periode, classe, ids, tour].join("|") : "";

  useEffect(() => {
    if (!cle) return undefined;
    let abandonne = false;
    const finir = (resultat) => { if (!abandonne) setLu({ cle, notes: [], erreur: false, ...resultat }); };
    lireNotesClasse({ section, annee, periode, eleveIds: ids ? ids.split(",") : [] })
      .then((notes) => finir({ notes }), () => finir({ erreur: true }));
    return () => { abandonne = true; };
  }, [cle, section, annee, periode, ids]);

  const etat = !cle ? "vide" : lu.cle !== cle ? "lecture" : lu.erreur ? "erreur" : "pret";
  return { etat, notes: lu.notes, relire: () => setTour((n) => n + 1) };
}
