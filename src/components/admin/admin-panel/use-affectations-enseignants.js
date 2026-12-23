import { useMemo } from "react";
import { useFirestore } from "../../../hooks/useFirestore";
import { teacherCollectionSlug } from "../../../backend/teacher-scope";
import { affectations } from "./enseignants-niveaux";

// Ce qui relie un enseignant à ses classes, pour une section : les classes,
// les fiches enseignant, l'emploi du temps et le cahier de textes (les
// collections que lit perimetrePourCompte côté serveur, sans les élèves).
function useSourcesSection(section) {
  const slug = teacherCollectionSlug(section);
  const classes = useFirestore(`classes${slug}`);
  const roster = useFirestore(`ens${slug}`);
  const emplois = useFirestore(`classes${slug}_emplois`);
  const enseignements = useFirestore(`ens${slug}_enseignements`);
  const lectures = [classes, roster, emplois, enseignements];
  const chargement = lectures.some((l) => l.chargement);
  const erreur = lectures.some((l) => l.erreur);
  return useMemo(() => ({
    classes: classes.items, roster: roster.items, emplois: emplois.items, enseignements: enseignements.items,
    chargement, erreur,
  }), [classes.items, roster.items, emplois.items, enseignements.items, chargement, erreur]);
}

// Classe(s) de chaque compte enseignant : Map id du compte → affectation.
export function useAffectationsEnseignants(comptes) {
  const prescolaire = useSourcesSection("prescolaire");
  const primaire = useSourcesSection("primaire");
  const college = useSourcesSection("college");
  const lycee = useSourcesSection("lycee");
  return useMemo(() => affectations(comptes, { prescolaire, primaire, college, lycee }),
    [comptes, prescolaire, primaire, college, lycee]);
}
