// ── Événements du calendrier adressés au compte connecté ───────────────────
// Lus par la fonction evenements_me_concernant (migration 20261219105841) :
// enseignants, parents et comptable n'ont pas le module Calendrier, et le
// miroir hors ligne ne leur livre pas la table. Sans réseau, la dernière
// liste lue sur l'appareil (src/evenements-calendrier.js).
import { getSupabase, supabaseConfigured, uidSessionEnregistree } from "../supabaseClient";
import { evenementsGardes, garderEvenements } from "../evenements-calendrier";

export const lireEvenementsGardes = () => evenementsGardes(uidSessionEnregistree());

// Renvoie la liste à jour, ou null si elle n'a pas pu être lue (pas de
// réseau, délai dépassé) : l'écran garde alors ce qu'il montre.
export async function lireEvenementsMeConcernant({ delaiMs = 8000 } = {}) {
  const uid = uidSessionEnregistree();
  if (!supabaseConfigured || !uid) return null;
  let minuterie;
  const delai = new Promise((_, rejeter) => {
    minuterie = setTimeout(() => rejeter(new Error("timeout")), delaiMs);
  });
  try {
    const { data, error } = await Promise.race([getSupabase().rpc("evenements_me_concernant"), delai]);
    if (error) return null;
    const evenements = (data || []).map((r) => ({ _id: r.id, ...(r.evenement || {}) }));
    garderEvenements(uid, evenements);
    return evenements;
  } catch {
    return null;
  } finally {
    clearTimeout(minuterie);
  }
}

// Le Calendrier vient de changer sur cet appareil : le bandeau se relit.
const CHANGEMENT = "edugest:calendrier";
export const signalerChangementCalendrier = () => window.dispatchEvent(new Event(CHANGEMENT));
export function ecouterCalendrier(rappel) {
  window.addEventListener(CHANGEMENT, rappel);
  return () => window.removeEventListener(CHANGEMENT, rappel);
}
