// ── Mode secours : EduGest continue sans le service de synchro ─────────────
// Le miroir hors ligne est rempli par PowerSync, sur un forfait gratuit : 2 Go
// par mois, service arrêté au-delà ou après quelques jours sans connexion. S'il
// ne répond plus, les saisies partent toujours (elles vont droit à Supabase),
// mais plus RIEN n'arrive : données figées, et un nouvel appareil reste vide.
//
// Le mode secours remplit alors le miroir depuis Supabase
// (backend/powersync/secours.js), sans abonnement. Le miroir reste la seule
// source des écrans : lectures, saisies, file d'envoi et hors ligne ne changent
// pas. Au retour de PowerSync, il s'arrête ; PowerSync recontrôle lui-même les
// lignes déposées.
//
// Sert aussi quand la première synchro n'aboutit jamais (navigateur trop
// ancien bloqué à 99 %).
//
// Ici : quand l'activer, et son état partagé. Sans dépendance : testé sous
// Node (tests/mode-secours.test.js).
import { DELAI_PANNE_MS } from "./etat-synchro";

// Première synchro (rien à l'écran) : on attend moins longtemps qu'une panne.
// Flux fermé → 1 min ; flux ouvert mais qui n'avance plus → 2 min.
export const DELAI_PREMIERE_FERMEE_MS = 60_000;
export const DELAI_PREMIERE_FIGEE_MS = 2 * 60_000;
// Panne déjà constatée sur cet appareil il y a moins de 24 h : à la réouverture,
// on n'attend pas de nouveau 3 minutes — beaucoup d'ouvertures sont plus courtes.
export const DELAI_REPRISE_MS = 20_000;
export const MEMOIRE_PANNE_MS = 24 * 60 * 60_000;

// ── Quand l'activer ──────────────────────────────────────────────────────────

// Progression de la première synchro : { fraction, depuis } (depuis = dernier
// progrès), null dès qu'elle est finie ou sans réseau. Une fraction qui
// retombe puis remonte au même point (navigateur qui recommence sans fin)
// n'est pas un progrès.
export function avancerPremiere(prec, { statut, enLigne, ouverte, maintenant = Date.now() } = {}) {
  if (!ouverte || !enLigne || statut?.hasSynced !== false) return null;
  const fraction = statut.downloadProgress?.downloadedFraction || 0;
  if (!prec || fraction > prec.fraction) return { fraction, depuis: maintenant };
  return prec;
}

// `actif` : déjà en secours. Il ne s'arrête qu'au vrai retour du flux (ou à la
// déconnexion du compte) : une coupure de réseau, fréquente, le met seulement
// en pause — sinon chaque coupure ferait attendre de nouveau 3 minutes.
export function doitSecourir({
  actif = false, statut, enLigne, ouverte, coupeDepuis = null, premiere = null,
  panneRecente = false, maintenant = Date.now(),
} = {}) {
  if (!ouverte) return false;
  if (statut?.connected && statut?.hasSynced !== false) return false;
  if (actif) return true;
  if (!enLigne) return false;
  const passe = (depuis, delai) => depuis != null && maintenant - depuis >= (panneRecente ? DELAI_REPRISE_MS : delai);
  if (passe(coupeDepuis, DELAI_PANNE_MS)) return true;
  return passe(premiere?.depuis, statut?.connected ? DELAI_PREMIERE_FIGEE_MS : DELAI_PREMIERE_FERMEE_MS);
}

// ── Panne récente, gardée sur l'appareil (par compte) ────────────────────────
const clePanne = (uid) => `LC_secours_${uid}`;
// Où en est la lecture du serveur, table par table (powersync/secours.js).
export const cleCurseurs = (uid) => `LC_secours_curseurs_${uid}`;

export function lirePanneRecente(uid, maintenant = Date.now(), stockage = globalThis.localStorage) {
  try {
    const vu = Number(stockage?.getItem(clePanne(uid)));
    return !!uid && vu > 0 && Math.abs(maintenant - vu) < MEMOIRE_PANNE_MS;
  } catch {
    return false;
  }
}

export function memoriserPanne(uid, maintenant = Date.now(), stockage = globalThis.localStorage) {
  if (!uid) return;
  try { stockage?.setItem(clePanne(uid), String(maintenant)); } catch { /* on attendra le délai normal */ }
}

// PowerSync a repris la main. Les curseurs partent aussi : il a pu remettre des
// lignes dans un état plus ancien que la dernière lecture du serveur (service
// rallumé, encore en retard sur la base). S'il s'arrête de nouveau, on relit tout.
export function oublierPanne(uid, stockage = globalThis.localStorage) {
  if (!uid) return;
  try {
    stockage?.removeItem(clePanne(uid));
    stockage?.removeItem(cleCurseurs(uid));
  } catch { /* stockage indisponible : rien n'y est */ }
}

// ── État partagé ─────────────────────────────────────────────────────────────
// actif   : le mode secours tourne ;
// reussiA : dernière lecture du serveur réussie (ms) — sans elle, l'écran ne
//           prétend pas que tout va bien ;
// tourA   : dernier passage complet sur toutes les tables (ms) : les données
//           de l'appareil sont sûres jusque-là, hors ligne compris.
const REPOS = { actif: false, reussiA: null, tourA: null };
let etat = REPOS;

export const lireSecours = () => etat;
export const secoursActif = () => etat.actif;

// Passe en secours ou en sort. Renvoie true si l'état a changé.
export function changerSecours(actif) {
  if (etat.actif === !!actif) return false;
  etat = actif ? { ...REPOS, actif: true } : REPOS;
  return true;
}

export function noterSecours(partiel) {
  if (etat.actif) etat = { ...etat, ...partiel };
}

// ── Tables affichées en ce moment ────────────────────────────────────────────
// Un écran ouvert se met à jour chaque minute ; le reste du miroir au passage
// complet. Chaque écoute du miroir (realtime-supabase.js) déclare ses tables.
const affichees = new Map(); // table → nombre d'écrans

export function declarerAffichees(tables) {
  for (const t of tables) affichees.set(t, (affichees.get(t) || 0) + 1);
  let fait = false;
  return () => {
    if (fait) return;
    fait = true;
    for (const t of tables) {
      const n = (affichees.get(t) || 0) - 1;
      if (n > 0) affichees.set(t, n); else affichees.delete(t);
    }
  };
}

export const tablesAffichees = () => [...affichees.keys()];
