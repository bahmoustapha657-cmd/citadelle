// ── Notifications : envoyées tout de suite, ou gardées faute de réseau ─────
// Sans réseau, la notification est gardée sur l'appareil au nom du compte
// connecté (notifications-gardees.js) puis envoyée au retour du réseau :
// événement « online », toutes les 5 minutes, à la connexion, et avant la
// déconnexion. Une notification qui réussit relance aussi celles qui
// attendaient (le réseau est revenu).
//
// Une notification : { type: "push", body } (corps de l'Edge `push`), ou
// { type: "vieScolaire", schoolId, eleveId, enseignants, titre, corps, url }
// (Direction et chefs de section de l'élève, lus au moment de l'envoi).
import { getSupabase } from "../supabaseClient";
import { envoyerNotificationsGardees, garderNotification, notificationsGardees, reseauAbsent } from "../notifications-gardees";

const RELANCE_MS = 5 * 60 * 1000;

// "ok", "reseau" (pas de réponse : à retenter) ou "refus" (l'Edge a répondu
// non : inutile de réessayer).
async function invoquerPush(body) {
  try {
    const { error } = await getSupabase().functions.invoke("push", { body });
    if (!error) return "ok";
    return error.name === "FunctionsFetchError" || error.name === "FunctionsRelayError" ? "reseau" : "refus";
  } catch {
    return "reseau";
  }
}

async function destinatairesVieScolaire(eleveId, enseignants) {
  const { data, error, status } = await getSupabase()
    .rpc("vie_scolaire_destinataires", { p_eleve: eleveId, p_enseignants: enseignants });
  // status 0 : la requête n'a pas atteint le serveur.
  if (error) return { resultat: status === 0 ? "reseau" : "refus", ids: [] };
  const ids = (Array.isArray(data) ? data : [])
    .map((x) => (typeof x === "string" ? x : Object.values(x || {})[0]))
    .filter(Boolean);
  return { resultat: "ok", ids };
}

export async function envoyerNotification(notif) {
  if (notif?.type === "push") return invoquerPush(notif.body);
  if (notif?.type === "vieScolaire") {
    const { resultat, ids } = await destinatairesVieScolaire(notif.eleveId, Boolean(notif.enseignants));
    if (resultat !== "ok") return resultat;
    if (!ids.length) return "ok";
    return invoquerPush({ schoolId: notif.schoolId, userIds: ids, titre: notif.titre, corps: notif.corps, url: notif.url || "/" });
  }
  return "refus";
}

// Lu sur l'appareil : répond aussi sans réseau.
async function compteConnecte() {
  try {
    const { data } = await getSupabase().auth.getSession();
    return data?.session?.user?.id || "";
  } catch {
    return "";
  }
}

let envoiEnCours = null;

// Envoie ce que le compte connecté avait gardé. Un seul envoi à la fois.
export function envoyerNotificationsEnAttente() {
  if (envoiEnCours) return envoiEnCours;
  envoiEnCours = (async () => {
    const uid = await compteConnecte();
    if (!uid || reseauAbsent() || !notificationsGardees(uid).length) return { envoyees: 0 };
    return envoyerNotificationsGardees(uid, envoyerNotification);
  })()
    .catch(() => ({ envoyees: 0 }))
    .finally(() => { envoiEnCours = null; });
  return envoiEnCours;
}

// Envoie tout de suite, ou garde faute de réseau. Renvoie "ok", "gardee" ou
// "refus". Jamais d'exception : une notification est un plus.
export async function envoyerOuGarder(notif) {
  try {
    const resultat = reseauAbsent() ? "reseau" : await envoyerNotification(notif);
    if (resultat === "ok") envoyerNotificationsEnAttente();
    if (resultat !== "reseau") return resultat;
    return garderNotification(await compteConnecte(), notif) ? "gardee" : "refus";
  } catch {
    return "refus";
  }
}

let demarre = false;

// À la connexion : envoie ce qui attendait, puis guette le retour du réseau.
export function demarrerEnvoiDiffere() {
  if (!demarre && typeof window !== "undefined") {
    demarre = true;
    window.addEventListener("online", () => { envoyerNotificationsEnAttente(); });
    setInterval(() => { envoyerNotificationsEnAttente(); }, RELANCE_MS);
  }
  envoyerNotificationsEnAttente();
}
