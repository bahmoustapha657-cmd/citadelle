// ── Emploi du temps proposé par le titulaire : lecture et décisions ────────
// Table emplois_propositions et fonctions edt_* (migration 20261226134916).
// Lecture sous RLS : le maître lit les siennes, le directeur celles de ses
// sections. Pas de miroir hors ligne : il faut du réseau pour envoyer et pour
// valider ; le brouillon du maître, lui, reste sur l'appareil.
import { getSupabase } from "../supabaseClient";
import { envoyerOuGarder } from "./notifications-differees";
import { creneauSimple, propositionDeLigne } from "../propositions-edt";

const DELAI_MS = 12000;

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
const rpc = (nom, params) => borne(getSupabase().rpc(nom, params));

// `section` vide : toutes celles que le compte peut lire (portail du maître).
export async function lirePropositions({ section = "" } = {}) {
  let requete = getSupabase().from("emplois_propositions").select("*")
    .neq("statut", "retiree").order("created_at", { ascending: false }).limit(300);
  if (section) requete = requete.eq("section", section);
  return ((await borne(requete)) || []).map(propositionDeLigne);
}

// Classes de la section dont le titulaire a un compte pour proposer.
export async function lireClassesAvecCompte(section) {
  const lignes = await rpc("edt_classes_avec_compte", { p_section: section });
  return (lignes || []).map((x) => (typeof x === "string" ? x : Object.values(x || {})[0])).filter(Boolean);
}

export const envoyerProposition = ({ section, classe, creneaux, message = "" }) =>
  rpc("edt_proposition_envoyer", { p_section: section, p_classe: classe, p_creneaux: creneaux.map(creneauSimple), p_message: message });

export const retirerProposition = (id) => rpc("edt_proposition_retirer", { p_id: id });

// `titulaire` : nom inscrit sur ses cours ; `remplacables` : créneaux
// officiels qui cèdent la place (jamais ceux d'un intervenant).
export const validerProposition = (proposition, { creneaux, titulaire, remplacables }) =>
  rpc("edt_proposition_valider", {
    p_id: proposition._id, p_version: proposition.version,
    p_creneaux: creneaux.map((c) => ({ ...creneauSimple(c), enseignant: c.type === "recreation" ? "" : titulaire })),
    p_remplacer: remplacables.map((c) => c._id).filter(Boolean),
  });

export const renvoyerProposition = (proposition, motif) =>
  rpc("edt_proposition_renvoyer", { p_id: proposition._id, p_version: proposition.version, p_motif: motif });

// Prévient l'autre : le directeur à l'envoi, le maître à la décision (la base
// choisit selon qui appelle). Jamais bloquant.
export async function notifierProposition(id, { titre, corps }) {
  try {
    const lignes = await rpc("edt_proposition_destinataires", { p_id: id });
    const userIds = (lignes || []).map((x) => (typeof x === "string" ? x : Object.values(x || {})[0])).filter(Boolean);
    if (!userIds.length) return "ok";
    return await envoyerOuGarder({
      type: "push",
      body: { schoolId: localStorage.getItem("LC_schoolId") || "", userIds, titre, corps, url: "/" },
    });
  } catch {
    return "refus";
  }
}
