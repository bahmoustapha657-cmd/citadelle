// Agents de l'État (ministère, IRE, DPE, DCE, DSEE) : ils se connectent avec
// le code « etat » à la place d'un code d'école et n'ont accès à AUCUNE
// école — seulement au tableau de bord de leur territoire (TableauBordEtat).
export const CODE_ETAT = "etat";
export const ROLE_ETAT = "etat";
// Niveau de l'agent → type de son territoire (null : tout le pays). Même
// règle que supabase/functions/etat/regles.ts (garde : tests/etat-regles.test.js).
export const TERRITOIRE_DU_NIVEAU = { ministere: null, ire: "region", dpe: "prefecture", dce: "commune", dsee: "secteur" };
export const NIVEAUX_ETAT = Object.keys(TERRITOIRE_DU_NIVEAU);

export const estAgentEtat = (utilisateur) => utilisateur?.role === ROLE_ETAT;

// Session sans école à charger : superadmin et agents de l'État.
export const estCodeHorsEcole = (code) => code === "superadmin" || code === CODE_ETAT;
export const sansEcole = (code) => !code || estCodeHorsEcole(code);
