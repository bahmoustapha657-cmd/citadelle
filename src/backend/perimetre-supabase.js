// ── Périmètre d'écriture de l'enseignant connecté, remis à jour par le serveur ──
// La base n'accepte une note ou une absence d'enseignant que pour les classes
// de la table `enseignant_classes`. L'Edge Function account-manage (action
// « perimetre ») la recalcule pour le compte appelant, avec la règle du
// portail (perimetre-enseignant.js) : emploi du temps, fiches, rattachement
// du moment. Rien n'est demandé au navigateur sinon d'appeler : le calcul et
// l'écriture se font côté serveur, sur les données de l'école.
//
// Appelé à l'ouverture du portail (au plus une fois par quart d'heure) et
// par le connecteur hors ligne avant d'abandonner une note refusée (`force`).
// Ne lève jamais : un échec (hors ligne, fonction absente) renvoie null.
import { getSupabase } from "../supabaseClient";

export const INTERVALLE_PERIMETRE_MS = 15 * 60 * 1000;
// Même forcé, pas plus d'un appel par demi-minute : une série de notes
// refusées pour une autre raison ne déclenche pas une série d'appels.
export const PLANCHER_PERIMETRE_MS = 30 * 1000;

let dernier = 0;
let dernierResultat = null;
let enCours = null;

// Résultat : { ok, enseignant, section, classes, ajouts, retraits }, ou null.
export function rafraichirPerimetre({ force = false } = {}) {
  if (enCours) return enCours;
  const ecart = Date.now() - dernier;
  if (ecart < (force ? PLANCHER_PERIMETRE_MS : INTERVALLE_PERIMETRE_MS)) {
    return Promise.resolve(force ? dernierResultat : null);
  }
  if (globalThis.navigator?.onLine === false) return Promise.resolve(null);
  enCours = (async () => {
    try {
      const { data, error } = await getSupabase().functions.invoke("account-manage", { body: { action: "perimetre" } });
      if (error || !data?.ok) return null;
      dernier = Date.now();
      dernierResultat = data;
      return data;
    } catch {
      return null;
    }
  })().finally(() => { enCours = null; });
  return enCours;
}

// Tests : repartir d'un état vierge.
export function _reinitialiserPerimetre() {
  dernier = 0;
  dernierResultat = null;
  enCours = null;
}
