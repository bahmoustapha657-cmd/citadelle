// ── Notifications gardées faute de réseau (logique pure) ───────────────────
// Une notification (parents prévenus d'une absence ou d'un paiement,
// Direction prévenue d'un renvoi…) partait au moment de la saisie : sans
// réseau, elle était perdue sans que personne le sache. Elle est désormais
// gardée sur l'appareil, au nom du compte qui l'a faite, et part au retour
// du réseau, EduGest ouvert (backend/notifications-differees.js).
// Au-delà de 3 jours, elle n'a plus de sens : elle est oubliée.

export const DUREE_MAX_MS = 3 * 86400000;
export const MAX_GARDEES = 200;

// L'appareil se sait sans réseau : une notification envoyée maintenant sera
// gardée. (Réseau présent mais injoignable : elle l'est aussi, après l'essai.)
export const reseauAbsent = (nav = globalThis.navigator) => nav?.onLine === false;

const cle = (uid) => `LC_notifs_attente_${uid}`;
const stockageParDefaut = () => globalThis.localStorage;

function lireBrut(uid, stockage) {
  try {
    const liste = JSON.parse(stockage?.getItem(cle(uid)) || "[]");
    return Array.isArray(liste) ? liste : [];
  } catch {
    return [];
  }
}

function ecrire(uid, liste, stockage) {
  try {
    if (liste.length) stockage?.setItem(cle(uid), JSON.stringify(liste));
    else stockage?.removeItem(cle(uid));
  } catch {
    // Stockage plein ou refusé : la notification est perdue, comme avant.
  }
}

const valide = (n, maintenant) => n && typeof n.id === "string" && n.notif
  && Number.isFinite(n.creeLe) && maintenant - n.creeLe < DUREE_MAX_MS;

// Notifications encore valables de ce compte, les plus anciennes d'abord.
export function notificationsGardees(uid, { stockage = stockageParDefaut(), maintenant = Date.now() } = {}) {
  if (!uid) return [];
  return lireBrut(uid, stockage).filter((n) => valide(n, maintenant));
}

let suivant = 0;
const nouvelId = (maintenant) => `${maintenant.toString(36)}-${(suivant++).toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

// Garde `notif` pour ce compte ; au-delà de MAX_GARDEES, les plus anciennes
// partent. Renvoie l'entrée gardée (ou null sans compte).
export function garderNotification(uid, notif, { stockage = stockageParDefaut(), maintenant = Date.now() } = {}) {
  if (!uid || !notif) return null;
  const entree = { id: nouvelId(maintenant), creeLe: maintenant, notif };
  const liste = [...notificationsGardees(uid, { stockage, maintenant }), entree].slice(-MAX_GARDEES);
  ecrire(uid, liste, stockage);
  return entree;
}

// Relit le stockage avant d'écrire : une notification gardée pendant un envoi
// n'est pas écrasée.
export function retirerNotification(uid, id, { stockage = stockageParDefaut(), maintenant = Date.now() } = {}) {
  ecrire(uid, notificationsGardees(uid, { stockage, maintenant }).filter((n) => n.id !== id), stockage);
}

// Envoie les notifications gardées, dans l'ordre. `envoyer(notif)` renvoie
// "ok", "refus" (le serveur n'en veut pas : inutile de réessayer) ou "reseau"
// (pas de réponse) : on s'arrête là, le reste attend le prochain essai.
export async function envoyerNotificationsGardees(uid, envoyer, { stockage = stockageParDefaut(), maintenant = Date.now() } = {}) {
  let envoyees = 0;
  const liste = notificationsGardees(uid, { stockage, maintenant });
  // Les expirées et les illisibles disparaissent du stockage.
  ecrire(uid, liste, stockage);
  for (const entree of liste) {
    let resultat;
    try {
      resultat = await envoyer(entree.notif);
    } catch {
      resultat = "reseau";
    }
    if (resultat === "reseau") break;
    retirerNotification(uid, entree.id, { stockage, maintenant });
    if (resultat === "ok") envoyees += 1;
  }
  return { envoyees, restantes: notificationsGardees(uid, { stockage, maintenant }).length };
}
