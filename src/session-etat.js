// Agents de l'État (ministère, IRE, DPE, DCE, DSEE) : ils se connectent avec
// le code « etat » à la place d'un code d'école et n'ont accès à AUCUNE
// école — seulement au tableau de bord de leur territoire (TableauBordEtat).
export const CODE_ETAT = "etat";
export const ROLE_ETAT = "etat";
// Niveau de l'agent → type de son territoire (null : tout le pays). Même
// règle que supabase/functions/etat/regles.ts (garde : tests/etat-regles.test.js).
export const TERRITOIRE_DU_NIVEAU = { ministere: null, ire: "region", dpe: "prefecture", dce: "commune", dsee: "secteur" };
export const NIVEAUX_ETAT = Object.keys(TERRITOIRE_DU_NIVEAU);
// Niveaux dont un agent gère les comptes : celui juste en dessous du sien.
// La base en décide (etat_droit_sur, migration echelons_etat) ; ceci ne sert
// qu'à l'écran (garde : tests/etat-regles.test.js).
export const NIVEAUX_GERES = { ministere: ["ire"], ire: ["dpe", "dce"], dpe: ["dsee"], dce: ["dsee"], dsee: [] };
// Une DPE ou une DCE ajoute elle-même les DSEE de son territoire.
export const GERE_SES_SECTEURS = new Set(["dpe", "dce"]);
// Une DSEE inscrit les écoles de son secteur (règle : peutInscrireEcole,
// supabase/functions/etat/regles.ts).
export const INSCRIT_ECOLES = new Set(["dsee"]);

export const estAgentEtat = (utilisateur) => utilisateur?.role === ROLE_ETAT;

// Session sans école à charger : superadmin et agents de l'État.
export const estCodeHorsEcole = (code) => code === "superadmin" || code === CODE_ETAT;
export const sansEcole = (code) => !code || estCodeHorsEcole(code);
