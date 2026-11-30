// ════════════════════════════════════════════════════════════════════════
//  EduGest — Comptes enseignants : périmètre d'écriture et reprise
// ════════════════════════════════════════════════════════════════════════
// Partagé par populate-teacher-classes.mjs (périmètre de TOUS les comptes) et
// reprendre-comptes-prescolaire.mjs (comptes de maternelle créés « primaire »).
// Aucun effet à l'import : les tests (tests/portail-prescolaire.test.js)
// chargent la logique pure sans base.
//
// Le périmètre lui-même (classes de l'enseignant, résolues en VRAIS libellés
// d'élèves, écrites dans `enseignant_classes`) vit dans
// src/backend/perimetre-enseignant.js : la MÊME règle sert au portail, à
// l'Edge Function account-manage (qui le tient à jour) et à ces scripts.
export {
  toutesLesLignes, lireCollection, profilCompte, classesDuPerimetre, perimetrePourCompte, ecrirePerimetre,
} from "../src/backend/perimetre-enseignant.js";

// ── Reprise des comptes de maternelle créés en « primaire » ────────────────
// Jusqu'au 2026-09-24, le module École ramenait la section des enseignants de
// maternelle à « primaire » (teacherAccountSection). Un compte est concerné
// s'il est `enseignant`, de section « primaire », et que sa fiche
// (enseignant_id) est une fiche de MATERNELLE. Renvoie null s'il ne l'est
// pas ; sinon les champs à écrire, ou `aExaminer` si ses `sections` citent
// une autre section (cas qu'aucun écran ne produit : on n'y touche pas).
export function repriseMaternelle(compte = {}, fiche = null) {
  if (compte.role !== "enseignant" || compte.section !== "primaire") return null;
  if (!fiche || fiche.section !== "prescolaire") return null;
  const sections = Array.isArray(compte.sections) ? compte.sections : [];
  const autres = sections.filter((s) => s !== "primaire" && s !== "prescolaire");
  if (autres.length) return { aExaminer: `sections = ${JSON.stringify(sections)}` };
  return { section: "prescolaire", sections: ["prescolaire"] };
}
