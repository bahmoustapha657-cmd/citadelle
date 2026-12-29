// ── Ajuster la classe, repêcher : lecture et écriture sur le serveur ───────
// Tables ajustements_notes(_lignes), fonctions ajuster_notes et
// annuler_ajustement_notes (migration 20261229183709). Pas de miroir hors
// ligne : l'aperçu doit partir des notes du serveur, et toute la classe change
// d'un coup ou pas du tout.
import { getSupabase } from "../supabaseClient";
import { ajustementDeLigne } from "../ajustement-notes";
import { transformRow } from "./collection-map";

const LECTURE_MS = 15000;
const ECRITURE_MS = 30000;
const PAGE = 1000;

// Un réseau qui ne répond plus ne retient pas l'écran. `sansReponse` : la
// demande est peut-être passée quand même.
async function borne(requete, ms) {
  let minuterie;
  const delai = new Promise((_, rejeter) => {
    minuterie = setTimeout(() => rejeter(Object.assign(new Error("timeout"), { sansReponse: true })), ms);
  });
  try {
    const { data, error, status } = await Promise.race([requete, delai]);
    // Statut 0 : la requête n'a pas eu de réponse (coupure, DNS…).
    if (error) throw Object.assign(new Error(error.message || "erreur"), { sansReponse: !status }); // i18n-ignore
    return data;
  } finally {
    clearTimeout(minuterie);
  }
}

// Notes d'une classe sur une période, telles que la base les tient maintenant.
export async function lireNotesClasse({ section, annee, periode, eleveIds }) {
  if (!eleveIds.length) return [];
  const notes = [];
  for (let debut = 0; ; debut += PAGE) {
    const lignes = await borne(
      getSupabase().from("notes").select("*").eq("section", section).eq("annee", annee).eq("periode", periode)
        .in("eleve_id", eleveIds).order("id").range(debut, debut + PAGE - 1),
      LECTURE_MS,
    ) || [];
    notes.push(...lignes.map((l) => transformRow("notes", l)));
    if (lignes.length < PAGE) return notes;
  }
}

export async function lireAjustements({ section, annee }) {
  const lignes = await borne(
    getSupabase().from("ajustements_notes").select("*").eq("section", section).eq("annee", annee)
      .order("created_at", { ascending: false }).limit(200),
    LECTURE_MS,
  );
  return (lignes || []).map(ajustementDeLigne);
}

export const ajusterNotes = ({ section, classe, annee, periode, genre, lignes, motif, points = null, cible = null, matiere = "", type = "", resume = {} }) =>
  borne(getSupabase().rpc("ajuster_notes", {
    p_section: section, p_classe: classe, p_annee: annee, p_periode: periode, p_genre: genre,
    p_lignes: lignes.map(({ id, avant, apres }) => ({ id, avant, apres })),
    p_motif: motif, p_points: points, p_cible: cible, p_matiere: matiere || null, p_type: type || null, p_resume: resume,
  }), ECRITURE_MS);

// { remises, laissees } : notes remises comme avant, et corrigées depuis à la main.
export const annulerAjustement = (id) => borne(getSupabase().rpc("annuler_ajustement_notes", { p_id: id }), ECRITURE_MS);
