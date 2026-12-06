// ── Vie scolaire : absences annoncées par les parents, notifications ───────
// Écriture par les fonctions de la migration 20261206192308 seulement
// (absence_annoncer, absence_annonce_annuler, absence_annonce_traiter) ;
// lecture de la table absences_annoncees sous RLS (personnel, professeurs de
// l'élève, ses parents). Pas de miroir hors ligne : lue sur le serveur, et
// vide sans réseau (l'appel reste utilisable).
import { getSupabase } from "../supabaseClient";
import { envoyerPushUtilisateurs } from "./push-supabase";
import { annonceDeLigne } from "../absences-annoncees";

async function rpc(nom, params) {
  const { data, error } = await getSupabase().rpc(nom, params);
  if (error) throw new Error(error.message || nom);
  return data;
}

export const annoncerAbsence = ({ eleveId, du, au, motif, precision = "" }) =>
  rpc("absence_annoncer", { p_eleve: eleveId, p_du: du, p_au: au || du, p_motif: motif, p_precision: precision });

export const annulerAnnonce = (id) => rpc("absence_annonce_annuler", { p_id: id });

// Renvoie le nombre d'absences déjà saisies devenues justifiées.
export const traiterAnnonce = (id, acceptee, reponse = "") =>
  rpc("absence_annonce_traiter", { p_id: id, p_acceptee: acceptee, p_reponse: reponse });

// Annonces lisibles par le compte connecté (la RLS borne), qui finissent à
// partir de `depuis` (AAAA-MM-JJ). `eleveIds` : restreint à ces élèves.
// Délai borné : un réseau qui ne répond plus ne retient pas l'écran.
export async function lireAnnonces({ depuis = "", eleveIds = null, delaiMs = 8000 } = {}) {
  if (Array.isArray(eleveIds) && eleveIds.length === 0) return [];
  let requete = getSupabase().from("absences_annoncees").select("*").order("du", { ascending: true }).limit(1000);
  if (depuis) requete = requete.gte("au", depuis);
  if (Array.isArray(eleveIds)) requete = requete.in("eleve_id", eleveIds);
  let minuterie;
  const delai = new Promise((_, rejeter) => {
    minuterie = setTimeout(() => rejeter(new Error("timeout")), delaiMs);
  });
  try {
    const { data, error } = await Promise.race([requete, delai]);
    if (error) throw new Error(error.message);
    return (data || []).map(annonceDeLigne);
  } finally {
    clearTimeout(minuterie);
  }
}

// Notifie la Direction et ceux qui tiennent la section de l'élève (plus ses
// professeurs si `enseignants`). Best-effort : jamais bloquant.
export async function notifierVieScolaire(eleveId, { titre, corps, enseignants = false, url = "/" }) {
  try {
    const ids = await rpc("vie_scolaire_destinataires", { p_eleve: eleveId, p_enseignants: enseignants });
    const userIds = (Array.isArray(ids) ? ids : []).map((x) => (typeof x === "string" ? x : Object.values(x || {})[0])).filter(Boolean);
    if (userIds.length) await envoyerPushUtilisateurs(userIds, titre, corps, url);
  } catch {
    // La notification est un plus : l'enregistrement est fait.
  }
}
