// ── Désactiver / réactiver le compte d'un enseignant parti ─────────────────
// Règles PURES (testées par tests/desactivation-compte.test.js) des actions
// desactiver_compte / reactiver_compte d'account-manage.
//
// Constat (novembre 2026) : supprimer la fiche d'un enseignant parti
// n'effaçait que la fiche. Son compte restait ouvert, identifiant et mot de
// passe valables, et aucun écran ne permettait de le fermer.
//
// Désactiver :
//   • bloque la connexion (Supabase Auth, comme les comptes parents
//     fusionnés) ;
//   • passe le compte « Inactif » : la messagerie, les notifications et
//     « mot de passe oublié » l'écartent déjà ;
//   • lui retire ses classes (enseignant_classes).
// Rien n'est effacé : ses notes restent à l'école. « Réactiver » rouvre tout,
// pour un départ enregistré par erreur.

export type CompteVise = {
  id: string;
  ecole_id: string | null;
  user_id?: string | null;
  role: string;
  statut?: string | null;
  extra?: Record<string, unknown> | null;
};

type Refus = { error: string; status: number };

// La Direction seulement (et le superadmin EduGest).
export const peutDesactiverCompte = (role: string) => role === "direction" || role === "superadmin";

// Même lecture que le reste de l'app : sans statut = actif.
export const compteActif = (c: { statut?: string | null }) => !c.statut || c.statut === "Actif";

// Blocage « sans fin » (≈ 100 ans), comme pour les comptes parents fusionnés ;
// « none » le lève.
export const DUREE_BLOCAGE = "876000h";

export function refusDesactivation(
  appelant: { id: string }, cible: CompteVise | null, ecoleId: string | null, desactiver: boolean,
): Refus | null {
  if (!cible || !ecoleId || cible.ecole_id !== ecoleId) return { error: "Compte introuvable.", status: 404 };
  if (cible.role !== "enseignant") return { error: "Seuls les comptes enseignants se désactivent ici.", status: 400 };
  if (cible.id === appelant.id) return { error: "Vous ne pouvez pas désactiver votre propre compte.", status: 400 };
  if (!cible.user_id) return { error: "Ce compte n'a pas d'accès de connexion.", status: 409 };
  if (desactiver && !compteActif(cible)) return { error: "Ce compte est déjà désactivé.", status: 409 };
  if (!desactiver && compteActif(cible)) return { error: "Ce compte est déjà actif.", status: 409 };
  return null;
}

// `extra` après l'action : la date et l'auteur de la désactivation, retirés
// au retour (le journal `audit` garde l'historique complet).
export function extraApres(
  extra: Record<string, unknown> | null | undefined, desactiver: boolean, le: string, par: string,
): Record<string, unknown> {
  const x = { ...(extra || {}) };
  if (desactiver) return { ...x, desactiveLe: le, desactivePar: par };
  delete x.desactiveLe;
  delete x.desactivePar;
  return x;
}
