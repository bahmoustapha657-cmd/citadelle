// Désactiver / réactiver le compte d'un enseignant parti (Comptes & Postes →
// onglet Comptes). Logique pure, testée par tests/desactivation-compte.test.js.
// Mêmes règles que l'Edge Function, qui décide en dernier :
// supabase/functions/account-manage/desactivation.ts.
//
// Supprimer la fiche d'un enseignant n'efface que la fiche : son compte reste
// ouvert. Ce bouton le ferme sans rien effacer, et le rouvre en cas d'erreur.

// La Direction seulement (et le superadmin EduGest).
export const peutDesactiverComptes = (userRole) => userRole === "direction" || userRole === "superadmin";

// Sans statut = actif, comme partout ailleurs dans l'app.
export const compteActif = (compte) => !compte?.statut || compte.statut === "Actif";

// Action proposée sur la ligne d'un compte : null (aucun bouton),
// « desactiver » ou « reactiver ». Seuls les comptes enseignants sont visés.
export function actionAcces(compte, userRole) {
  if (!peutDesactiverComptes(userRole) || compte?.role !== "enseignant" || !compte?._id) return null;
  return compteActif(compte) ? "desactiver" : "reactiver";
}
