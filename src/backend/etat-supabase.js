// ── Tableau de bord de l'État via Supabase ──────────────────────────────────
// Agent : son accès et ses chiffres passent par des fonctions SQL qui
// appliquent son territoire (etat_mon_acces, etat_tableau) ; il ne lit aucune
// table. Superadmin : territoires et écoles partagées (RLS), agents et calcul
// par la fonction Edge `etat`.
// Migration : supabase/migrations/20261219165400_tableau_bord_etat.sql.
import { getSupabase } from "../supabaseClient";
import { CODE_ETAT, ROLE_ETAT } from "../session-etat";

const PAGE = 1000;

// — Côté agent —
// Utilisateur de session d'un agent de l'État, null si ce compte n'en est pas
// un (ou plus : agent désactivé). Lève une erreur si le serveur n'a pas
// répondu — l'appelant ne doit pas en conclure que le compte a disparu.
export async function chargerAgentEtat(sb, userId) {
  const { data, error } = await sb.rpc("etat_mon_acces");
  // Fonction absente : base pas encore migrée, il n'y a aucun agent.
  if (error?.code === "PGRST202") return null;
  if (error) throw new Error(error.message);
  const a = Array.isArray(data) ? data[0] : null;
  if (!a) return null;
  return {
    uid: userId, role: ROLE_ETAT, schoolId: CODE_ETAT, compteDocId: null,
    login: a.login, nom: a.nom, label: a.fonction || "", premiereCo: !!a.premiere_co,
    niveauEtat: a.niveau, territoireId: a.territoire_id || null, territoire: a.territoire || "",
  };
}

export async function motDePasseAgentChange(sb = getSupabase()) {
  const { error } = await sb.rpc("etat_mot_de_passe_change");
  if (error) throw new Error(error.message);
}

// { annee, annees, territoires, ecoles } — lu par src/etat-tableau.js.
export async function lireTableauEtat(annee = null) {
  const { data, error } = await getSupabase().rpc("etat_tableau", { p_annee: annee });
  if (error) throw new Error(error.message);
  return data;
}

// Appel d'une fonction SQL. Erreur : son code Postgres (23503 ou 23001
// territoire encore occupé, 23505 nom déjà pris, 23514 nom trop court) reste
// attaché.
async function rpc(nom, params) {
  const { data, error } = await getSupabase().rpc(nom, params);
  if (error) throw Object.assign(new Error(error.message), { code: error.code });
  return data;
}

// Ce que l'agent gère : { niveaux, territoires, agents } — le niveau juste en
// dessous du sien, dans son territoire (etat_mes_agents).
export async function lireMesAgents() {
  const r = await rpc("etat_mes_agents");
  return {
    niveaux: r.niveaux || [],
    territoires: (r.territoires || []).map((t) => ({ id: t.id, parent: t.parent, type: t.type, nom: t.nom })),
    agents: (r.agents || []).map((a) => ({ ...a, fonction: a.fonction || "" })),
  };
}

// Une DPE ou une DCE gère les DSEE de son territoire.
export const ajouterSecteur = (nom) => rpc("etat_secteur_ajouter", { p_nom: nom });
export const renommerSecteur = (id, nom) => rpc("etat_secteur_renommer", { p_id: id, p_nom: nom });
export const supprimerSecteur = (id) => rpc("etat_secteur_supprimer", { p_id: id });

// Une DSEE suit les écoles qu'elle a inscrites :
// [{ id, nom, code, ville, inscriteLe, partage, premiereCo }].
export const lireEcolesInscrites = async () => (await rpc("etat_ecoles_inscrites")) || [];

// — Côté direction d'une école —
// Le découpage du pays et ce que l'école a déclaré : { territoires, ecole }
// (ecole : null tant que rien n'est déclaré).
export async function lireEtatEcole() {
  const r = await rpc("etat_ecole_lire");
  return { territoires: r.territoires || [], ecole: r.ecole || null };
}

// Range l'école sous un territoire et donne (ou retire) l'accord de partage.
export const declarerEtatEcole = (territoireId, partage) =>
  rpc("etat_ecole_declarer", { p_territoire: territoireId, p_partage: partage });

// — Côté superadmin —
async function toutesLesPages(requete) {
  const lignes = [];
  for (let de = 0; ; de += PAGE) {
    const { data, error } = await requete(de, de + PAGE - 1);
    if (error) throw new Error(error.message);
    lignes.push(...(data || []));
    if (!data || data.length < PAGE) return lignes;
  }
}

export async function chargerAdministrationEtat() {
  const sb = getSupabase();
  const [territoires, agents, ecoles, liens, chiffres] = await Promise.all([
    toutesLesPages((de, a) => sb.from("etat_territoires").select("id, parent_id, type, nom").order("nom").order("id").range(de, a)),
    // i18n-ignore — noms de colonnes
    toutesLesPages((de, a) => sb.from("etat_agents").select("id, login, nom, fonction, niveau, territoire_id, actif, premiere_co, vu_le, cree_par").order("nom").order("id").range(de, a)),
    toutesLesPages((de, a) => sb.from("ecoles").select("id, nom, legal, extra->ville, actif, supprime, type_espace").order("nom").order("id").range(de, a)),
    // i18n-ignore — noms de colonnes
    toutesLesPages((de, a) => sb.from("etat_ecoles").select("ecole_id, territoire_id, partage, accord_le, accord_par, inscrite_par").order("ecole_id").range(de, a)),
    // i18n-ignore — noms de colonnes
    toutesLesPages((de, a) => sb.from("etat_chiffres").select("ecole_id, annee, calcule_le").order("ecole_id").order("annee").range(de, a)),
  ]);
  const lien = new Map(liens.map((l) => [l.ecole_id, l]));
  const calcul = new Map();
  for (const c of chiffres) if (!calcul.has(c.ecole_id) || calcul.get(c.ecole_id).calcule_le < c.calcule_le) calcul.set(c.ecole_id, c);
  const nomAgent = new Map(agents.map((a) => [a.id, a.nom]));
  return {
    territoires: territoires.map((t) => ({ id: t.id, parent: t.parent_id, type: t.type, nom: t.nom })),
    agents: agents.map((a) => ({
      id: a.id, login: a.login, nom: a.nom, fonction: a.fonction || "", niveau: a.niveau, territoireId: a.territoire_id,
      actif: a.actif, premiereCo: a.premiere_co, vuLe: a.vu_le, creePar: (a.cree_par && nomAgent.get(a.cree_par)) || "",
    })),
    // Écoles en service ; l'espace d'un enseignant seul n'en est pas une.
    ecoles: ecoles.filter((e) => e.actif !== false && e.supprime !== true && e.type_espace !== "enseignant").map((e) => ({
      id: e.id, nom: e.nom, declare: localisationDeclaree(e),
      territoireId: lien.get(e.id)?.territoire_id || null, partage: lien.get(e.id)?.partage === true,
      accordLe: lien.get(e.id)?.accord_le || null, accordPar: lien.get(e.id)?.accord_par || "",
      inscritePar: nomAgent.get(lien.get(e.id)?.inscrite_par) || "",
      annee: calcul.get(e.id)?.annee || null, calculeLe: calcul.get(e.id)?.calcule_le || null,
    })),
  };
}

// Ce que l'école a elle-même écrit de son emplacement (Paramètres → mentions
// légales, ville) : aide le superadmin à choisir le territoire.
function localisationDeclaree(ecole) {
  const l = ecole.legal?.etablissement || {};
  return [...new Set([l.commune, l.dpe, l.ire, l.region, ecole.ville].map((x) => String(x || "").trim()).filter(Boolean))].join(" · ");
}

// Une écriture refusée par la RLS ne renvoie aucune ligne SANS erreur.
// `code` : celui de Postgres (23503 encore utilisé, 23505 nom déjà pris) ou
// « refus » ; l'écran en fait une phrase.
function verifierEcriture({ data, error }) {
  if (error || !data?.length) throw Object.assign(new Error(error?.message || "refus"), { code: error?.code || "refus" });
  return data[0];
}

export async function rattacherEcole(ecoleId, { territoireId, partage }) {
  verifierEcriture(await getSupabase().from("etat_ecoles")
    .upsert({ ecole_id: ecoleId, territoire_id: territoireId, partage }, { onConflict: "ecole_id" }).select("ecole_id"));
}

export async function ajouterTerritoire({ parent, type, nom }) {
  const t = verifierEcriture(await getSupabase().from("etat_territoires")
    .insert({ parent_id: parent || null, type, nom }).select("id, parent_id, type, nom"));
  return { id: t.id, parent: t.parent_id, type: t.type, nom: t.nom };
}

export async function renommerTerritoire(id, nom) {
  return verifierEcriture(await getSupabase().from("etat_territoires").update({ nom }).eq("id", id).select("id, nom")).nom;
}

export async function supprimerTerritoire(id) {
  verifierEcriture(await getSupabase().from("etat_territoires").delete().eq("id", id).select("id"));
}

// Fonction Edge `etat`. Le corps d'une réponse en erreur porte le message, et
// `doublon` quand une école porte déjà le nom à inscrire.
async function appeler(body) {
  const { data, error } = await getSupabase().functions.invoke("etat", { body });
  if (!error) return data;
  let corps = null;
  try { corps = await error.context?.json(); } catch { /* réponse illisible */ }
  throw Object.assign(new Error(corps?.error || error.message), corps?.doublon ? { doublon: corps.doublon } : {});
}

export const creerAgent = (agent) => appeler({ action: "creer_agent", ...agent });
export const modifierAgent = (agentId, agent) => appeler({ action: "modifier_agent", agentId, ...agent });
export const activerAgent = (agentId, actif) => appeler({ action: "activer_agent", agentId, actif });
export const reinitialiserAgent = (agentId) => appeler({ action: "reinitialiser_agent", agentId });
// DSEE : { code, login, mdp } de la direction, le mot de passe montré une fois.
export const inscrireEcole = (ecole) => appeler({ action: "inscrire_ecole", ...ecole });
export const accesEcoleInscrite = (ecoleId) => appeler({ action: "acces_ecole", ecoleId });
export const calculerEcole = (ecoleId) => appeler({ action: "calculer", ecoleId });
