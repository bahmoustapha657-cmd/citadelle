// ── Équipes de balayage d'une classe : lecture et enregistrement ───────────
// Table services_balayage, sous RLS : qui lit la section, et les enseignants
// de la classe. Écriture par service_balayage_enregistrer seulement. La copie
// de l'appareil et les règles de partage sont dans partage-balayage.js.
import { getSupabase } from "../supabaseClient";

const DELAI_MS = 12000;
const COLONNES = ["semaines", "jours", "affectations", "version", "modifie_par", "updated_at"].join(",");

// Un réseau qui ne répond plus ne retient pas l'écran.
async function borne(requete) {
  let minuterie;
  const delai = new Promise((_, rejeter) => { minuterie = setTimeout(() => rejeter(new Error("timeout")), DELAI_MS); });
  try {
    const { data, error } = await Promise.race([requete, delai]);
    if (error) throw new Error(error.message || "erreur"); // i18n-ignore
    return data;
  } finally {
    clearTimeout(minuterie);
  }
}

const deLigne = (l) => l && ({
  semaines: l.semaines, jours: l.jours, affectations: l.affectations, version: l.version,
  modifiePar: l.modifie_par || "", modifieLe: l.updated_at || "", conflit: l.conflit === true,
});

// null : aucune équipe enregistrée pour cette classe cette année.
export const lireServicePartage = async ({ section, classe, annee }) => deLigne(await borne(
  getSupabase().from("services_balayage").select(COLONNES)
    .eq("section", section).eq("classe", classe).eq("annee", annee || "").maybeSingle(),
));

export const enregistrerServicePartage = async ({ section, classe, annee }, { semaines, jours, affectations, version }) =>
  deLigne(await borne(getSupabase().rpc("service_balayage_enregistrer", {
    p_section: section, p_classe: classe, p_annee: annee || "", p_semaines: semaines,
    p_jours: jours, p_affectations: affectations, p_version: version,
  })));
