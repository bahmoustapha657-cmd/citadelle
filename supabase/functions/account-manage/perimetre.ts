// ════════════════════════════════════════════════════════════════════════
//  Périmètre d'écriture d'un enseignant (table enseignant_classes)
// ════════════════════════════════════════════════════════════════════════
// La RLS des notes (teacher_can_write_note) et des absences
// (my_teacher_eleve_ids) n'accepte un enseignant que pour les classes de
// cette table. Elle n'était remplie que par un script lancé à la main : aucun
// compte créé depuis septembre 2026 n'y figurait, et leurs notes étaient
// refusées puis disparaissaient de l'écran.
//
// Désormais recalculée ICI (service_role), avec la règle même du portail :
// src/backend/perimetre-enseignant.js, copiée dans _shared/app par
// `npm run partager:edge`. Rien de ce que le navigateur envoie n'entre dans
// le calcul : seulement le compte appelant et les données de son école.

import { ecrirePerimetre, perimetrePourCompte } from "../_shared/app/src/backend/perimetre-enseignant.js";

// deno-lint-ignore no-explicit-any
type Client = { from: (table: string) => any };

export type ResultatPerimetre = {
  section: string;
  classes: number;
  ajouts: number;
  retraits: number;
};

// `compte` : la ligne `comptes` complète (extra compris). Renvoie null si ce
// n'est pas un compte enseignant d'une école.
export async function mettreAJourPerimetre(
  admin: Client, compte: Record<string, unknown>,
): Promise<ResultatPerimetre | null> {
  const ecoleId = String(compte?.ecole_id || "");
  if (!ecoleId || compte?.role !== "enseignant" || !compte?.id) return null;
  const perimetre = await perimetrePourCompte(admin, ecoleId, compte);
  const r = await ecrirePerimetre(admin, ecoleId, compte, perimetre);
  return { section: perimetre.section, ...r };
}
