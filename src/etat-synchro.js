// ── Synchro visible : fraîcheur des données, panne, navigateur trop ancien ──
// Avant ce module, l'en-tête ne disait « hors ligne » que si le téléphone
// n'avait AUCUN réseau. Un appareil qui avait du réseau mais ne recevait plus
// rien (vieux Chrome bloqué à 99 %, service de synchro injoignable ou
// refusant la connexion, réseau trop faible) montrait des données qui
// vieillissaient sans le dire : un solde de caisse sans les encaissements des
// autres postes, une liste d'élèves d'avant-hier. Ce module dit :
//   • jusqu'à quand les données de l'appareil sont sûres (« fraîches ») ;
//   • quand la synchro est coupée alors que le réseau est là (« panne ») ;
//   • quand les données ne sont plus reçues parce que des saisies attendent
//     leur envoi (« retenue ») ;
//   • quand le navigateur manque des fonctions dont la synchro a besoin.
// Sans dépendance (ni React, ni @powersync/web) : testé sous Node,
// tests/etat-synchro.test.js. Branché dans hooks/use-powersync-status.js.

// Réseau présent mais flux de synchro fermé depuis plus longtemps que ça :
// panne. PowerSync retente seul toutes les quelques secondes, une coupure de
// passage (changement d'antenne, réseau faible) ne doit pas alarmer.
export const DELAI_PANNE_MS = 3 * 60_000;

// La fraîcheur est mémorisée sur l'appareil (au plus une écriture par minute)
// pour être connue dès l'ouverture SANS réseau, avant toute synchro.
export const INTERVALLE_MEMO_MS = 60_000;
const cleFraicheur = (uid) => `LC_synchro_fraiche_${uid}`;

const horodatage = (valeur) => {
  if (valeur == null) return null;
  const ms = valeur instanceof Date ? valeur.getTime() : Number(new Date(valeur));
  return Number.isFinite(ms) && ms > 0 ? ms : null;
};

// Les données de l'appareil sont-elles à jour EN CE MOMENT ? Flux ouvert,
// premier téléchargement fini, aucun rattrapage en cours.
export const estAJour = (statut) => !!statut?.connected
  && statut?.hasSynced !== false
  && !statut?.dataFlowStatus?.downloading;

// Fait avancer le suivi à chaque lecture du statut PowerSync.
// `suivi` : { fraiche, coupeDepuis, retenueDepuis } — fraiche = dernier instant
// (ms) où les données étaient à jour ; coupeDepuis = début de la coupure en
// cours alors que le réseau est là (null sinon) ; retenueDepuis = depuis quand
// des saisies attendent leur envoi (absent sinon).
// `enAttente` : saisies de la file d'envoi PowerSync, null si pas encore lue.
// PowerSync n'applique RIEN de ce qui vient du serveur tant qu'elle n'est pas
// vide : même flux ouvert, l'appareil n'est alors pas à jour. Cas réel : un
// solde a « gonflé » d'un coup le jour où les saisies d'un comptable, bloquées
// depuis trois jours, sont enfin parties.
// `ouverte` : une synchro est ouverte pour un compte (jamais pour un parent).
// `tourA` : dernier passage complet du mode secours (mode-secours.js).
export function avancerSuivi(suivi = {}, { statut, enLigne, ouverte, tourA = null, enAttente = 0, maintenant = Date.now() } = {}) {
  // `lastSyncedAt` (gardé par PowerSync dans la base locale) peut être plus
  // récent que notre mémo : le plus récent fait foi.
  const fraiche = Math.max(suivi.fraiche || 0, horodatage(statut?.lastSyncedAt) || 0, tourA || 0) || null;
  if (!ouverte) return { fraiche, coupeDepuis: null };
  const retenue = enAttente > 0 ? { retenueDepuis: suivi.retenueDepuis ?? maintenant } : {};
  // Flux ouvert : pas de panne, même pendant un long rattrapage après
  // plusieurs jours hors ligne ; les données ne sont fraîches qu'une fois
  // le rattrapage fini.
  if (statut?.connected) {
    return { fraiche: estAJour(statut) && enAttente === 0 ? maintenant : fraiche, coupeDepuis: null, ...retenue };
  }
  // Pas de réseau : coupure attendue, signalée par l'en-tête « Hors ligne ».
  if (!enLigne) return { fraiche, coupeDepuis: null, ...retenue };
  return { fraiche, coupeDepuis: suivi.coupeDepuis ?? maintenant, ...retenue };
}

// Ce que l'écran doit montrer.
//   inactive  : aucune synchro ouverte (parent, déconnecté) — rien ;
//   hors_ligne: pas de réseau — l'en-tête dit jusqu'à quand les données sont sûres ;
//   secours   : service de synchro arrêté, mais les données arrivent du
//               serveur (mode-secours.js) — bandeau discret ;
//   panne     : réseau présent, synchro coupée depuis DELAI_PANNE_MS — bandeau ;
//   ok        : rien à signaler.
// `retenueDepuis` accompagne l'état tant que des saisies attendent leur envoi.
// `secours` : état du mode secours { actif, reussiA }. Il ne compte que si une
// lecture du serveur a réussi récemment : sinon, c'est bien une panne.
export const SECOURS_VALIDE_MS = 10 * 60_000;

export function etatSynchro({
  suivi = {}, enLigne, ouverte, maintenant = Date.now(), delaiPanne = DELAI_PANNE_MS, secours = null,
} = {}) {
  const fraiche = suivi.fraiche || null;
  if (!ouverte) return { type: "inactive", fraiche };
  const retenue = suivi.retenueDepuis ? { retenueDepuis: suivi.retenueDepuis } : {};
  if (!enLigne) return { type: "hors_ligne", fraiche, ...retenue };
  if (secours?.actif && secours.reussiA && maintenant - secours.reussiA < SECOURS_VALIDE_MS) {
    return { type: "secours", fraiche, ...retenue };
  }
  if (suivi.coupeDepuis != null && maintenant - suivi.coupeDepuis >= delaiPanne) {
    return { type: "panne", fraiche, coupeDepuis: suivi.coupeDepuis, ...retenue };
  }
  return { type: "ok", fraiche, ...retenue };
}

// Hors ligne avec des données plus vieilles que ça : un bandeau le rappelle
// (l'en-tête du personnel affiche l'heure en permanence, mais le portail
// enseignant sur téléphone n'a pas d'en-tête pour le dire).
export const ANCIENNETE_SIGNALEE_MS = 60 * 60_000;

export const horsLigneAncien = (etat, maintenant = Date.now(), seuil = ANCIENNETE_SIGNALEE_MS) =>
  etat?.type === "hors_ligne" && !!etat.fraiche && maintenant - etat.fraiche >= seuil;

// ── Chiffres qui peuvent bouger ──────────────────────────────────────────────
// Un solde calculé sur un appareil qui ne reçoit plus rien changera d'un coup à
// la prochaine synchro, sans que personne n'ait rien encaissé : le Bilan le dit
// d'avance (AvisAppareilPasAJour.jsx). En deçà de ce délai, rien à dire : un
// envoi ordinaire prend quelques secondes, une coupure de réseau quelques minutes.
export const ANCIENNETE_CHIFFRES_MS = 10 * 60_000;
// À l'ouverture, des saisies gardées la veille partent en quelques secondes :
// on n'avertit que si elles restent.
export const DELAI_RETENUE_MS = 30_000;

// null, ou { depuis, cause } — cause : « saisies » (elles attendent leur envoi),
// « hors_ligne » ou « panne ». En secours, les données arrivent du serveur sans
// attendre la file d'envoi : rien à signaler.
export function chiffresPasAJour(etat, maintenant = Date.now()) {
  if (!etat?.fraiche || maintenant - etat.fraiche < ANCIENNETE_CHIFFRES_MS) return null;
  const coupe = etat.type === "hors_ligne" || etat.type === "panne";
  const bloque = etat.type === "ok" && !!etat.retenueDepuis && maintenant - etat.retenueDepuis >= DELAI_RETENUE_MS;
  if (!coupe && !bloque) return null;
  return { depuis: etat.fraiche, cause: etat.retenueDepuis ? "saisies" : etat.type };
}

export const memesEtats = (a, b) => a === b || (!!a && !!b
  && a.type === b.type && a.fraiche === b.fraiche && a.coupeDepuis === b.coupeDepuis
  && a.retenueDepuis === b.retenueDepuis);

// ── Mémo de la fraîcheur (un par compte : une base locale par compte) ────────
export function lireFraicheur(uid, stockage = globalThis.localStorage) {
  if (!uid) return null;
  try {
    return horodatage(Number(stockage?.getItem(cleFraicheur(uid))));
  } catch {
    return null;
  }
}

// Écrit `fraiche` si elle avance d'au moins INTERVALLE_MEMO_MS sur `dejaEcrite`.
// Renvoie la valeur désormais mémorisée.
export function memoriserFraicheur(uid, fraiche, dejaEcrite = null, stockage = globalThis.localStorage) {
  if (!uid || !fraiche) return dejaEcrite;
  if (dejaEcrite && fraiche - dejaEcrite < INTERVALLE_MEMO_MS) return dejaEcrite;
  try {
    stockage?.setItem(cleFraicheur(uid), String(fraiche));
    return fraiche;
  } catch {
    return dejaEcrite;
  }
}

// ── Navigateur trop ancien ───────────────────────────────────────────────────
// Fonctions que la bibliothèque de synchro (@powersync/web 1.38, wa-sqlite)
// appelle SANS solution de repli : AbortSignal.timeout (Chrome 103) dans le
// worker de la base locale, Array.prototype.toSorted (Chrome 110) dans
// wa-sqlite. Cas réel (8 décembre 2026) : un téléphone sous Chrome 101 restait
// bloqué à 99 % de la première synchro ; il est reparti une fois Chrome mis à
// jour. Seul un conseil est affiché : rien n'est coupé sur ces appareils.
export const FONCTIONS_REQUISES = [
  ["AbortSignal.timeout", (env) => typeof env.AbortSignal?.timeout === "function"],
  ["Array.prototype.toSorted", (env) => typeof env.Array?.prototype?.toSorted === "function"],
];

export function navigateurTropAncien(env = globalThis) {
  const manque = FONCTIONS_REQUISES.filter(([, present]) => !present(env)).map(([nom]) => nom);
  const ua = String(env.navigator?.userAgent || "");
  // Sur iPhone, tous les navigateurs (Chrome compris, « CriOS ») utilisent
  // le moteur du système : c'est l'iPhone qu'il faut mettre à jour.
  const ios = /iPhone|iPad|iPod/.test(ua);
  // Navigateurs bâtis sur Chrome mais mis à jour à part : le conseil
  // « mettez à jour Chrome » viserait la mauvaise application.
  const autre = /Edg\/|OPR\/|SamsungBrowser|UCBrowser|YaBrowser/.test(ua);
  const chrome = /Chrome\/(\d+)/.exec(ua);
  return { ancien: manque.length > 0, manque, ios, chrome: !ios && !autre && chrome ? Number(chrome[1]) : null };
}

// ── Instant lisible ──────────────────────────────────────────────────────────
// { court, jour, heure, date } : `court` tient dans l'en-tête d'un téléphone
// (« 14:05 » le jour même, « 15/12 » sinon) ; `jour` dit si c'est aujourd'hui.
export function momentLisible(ts, maintenant = Date.now(), locale = "fr-FR") {
  const ms = horodatage(ts);
  if (!ms) return null;
  const d = new Date(ms);
  const heure = d.toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" });
  const date = d.toLocaleDateString(locale, { day: "2-digit", month: "2-digit" });
  const jour = d.toDateString() === new Date(maintenant).toDateString();
  return { court: jour ? heure : date, jour, heure, date };
}
