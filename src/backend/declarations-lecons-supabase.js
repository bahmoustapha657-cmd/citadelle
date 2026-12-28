// ── Leçons déclarées par les enseignants : lecture et décisions du chef ─────
// Table declarations_lecons (migration 20261228120000), sous RLS : qui lit la
// section. Pas de miroir hors ligne : il faut du réseau pour lire et décider.
import { getSupabase } from "../supabaseClient";
import { JOURS_SUIVIS, declarationDeLigne, jourDecale } from "../declarations-lecons";

const DELAI_MS = 12000;
const PAGE = 1000;
const COLONNES = [
  "id", "enseignant_nom", "classe", "matiere", "date", "heure_debut", "heure_fin", "titre", "etat", "rattrapee_le", "declare_le",
  "decision", "decide_par", "decide_le", "enseignement_id", "a_verifier",
].join(",");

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

// Par pages : PostgREST plafonne une réponse à 1000 lignes.
async function toutes(requete) {
  const lignes = [];
  for (let debut = 0; ; debut += PAGE) {
    const page = (await borne(requete().order("date", { ascending: false }).order("id").range(debut, debut + PAGE - 1))) || [];
    lignes.push(...page);
    if (page.length < PAGE) return lignes.map(declarationDeLigne);
  }
}
const lire = (section) => getSupabase().from("declarations_lecons").select(COLONNES).eq("section", section);

// Ce qui attend le chef, sur l'année : quelques lignes, lues dès l'ouverture.
// Au-delà d'un an, ce n'est plus une décision à prendre.
export const lireAVerifier = (section, aujourdhui) =>
  toutes(() => lire(section).eq("a_verifier", true).gte("date", jourDecale(aujourdhui, -366)));

export const lireARattraper = (section, aujourdhui) =>
  toutes(() => lire(section).eq("decision", "a_rattraper").eq("etat", "pas_faite").gte("date", jourDecale(aujourdhui, -366)));

// Toutes les réponses depuis `depuis`, pour le cahier et les oublis.
export const lireDepuis = (section, depuis) => toutes(() => lire(section).gte("date", depuis));

export const premierJour = (aujourdhui) => jourDecale(aujourdhui, -JOURS_SUIVIS);

// Depuis quand chaque enseignant de la section déclare ses leçons.
export async function lireDebuts(section) {
  const lignes = await borne(getSupabase().rpc("declarations_lecons_debuts", { p_section: section }));
  return (lignes || []).map((l) => ({ enseignantNom: l.enseignant_nom || "", depuis: l.depuis || "" }));
}

// `decision` vide : le chef reprend sa décision (et retire le décompte).
export const deciderDeclaration = (d, decision) =>
  borne(getSupabase().rpc("declaration_lecon_decider", { p_id: d._id, p_declare_le: d.declareLe, p_decision: decision || null }));
