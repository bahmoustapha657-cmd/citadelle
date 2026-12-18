// ── Bootstrap PowerSync (singleton, paresseux) ──────────────────────────────
// Même esprit que supabaseClient.js : instance unique créée à la demande.
// Si VITE_POWERSYNC_URL est vide (instance PowerSync Cloud pas encore créée),
// le hors-ligne reste simplement désactivé — le reste de l'app Supabase
// continue de fonctionner normalement (comportement actuel inchangé).
import { PowerSyncDatabase } from "@powersync/web";
import { AppSchema } from "./schema";
import {
  SupabaseConnector, envoyerSaisiesDeCote, renvoyerSaisiesRefusees, retirerSaisieRefusee,
} from "./connector";
import { attendreFileVide } from "./file-envoi";
import { powerSyncConfigured } from "./tables";
import { ecrireProprietaire, fichierMiroir, lireProprietaire } from "./proprietaire";
import { compterSaisiesDeCote } from "./saisies-de-cote";
import { compterARenvoyer } from "./a-renvoyer";
import { ajouterGarde } from "../../mise-a-jour/travail-en-cours";

export { powerSyncConfigured };

// Base locale ouverte : celle du compte connecté (une par compte,
// proprietaire.js), ou, avant toute connexion, celle du dernier compte
// synchronisé sur l'appareil.
let db = null;
let fichierOuvert = null;
let gardeAjoutee = false;
const branchements = new Set();

function ouvrirBase(fichier) {
  db = new PowerSyncDatabase({ schema: AppSchema, database: { dbFilename: fichier } });
  fichierOuvert = fichier;
  if (!gardeAjoutee) {
    gardeAjoutee = true;
    // Pas de mise à jour automatique (rechargement) pendant un envoi : la
    // file d'envoi survit au rechargement, mais un lot coupé en plein vol
    // serait renvoyé pour rien.
    ajouterGarde(() => (db?.currentStatus?.dataFlowStatus?.uploading ? "envoi-hors-ligne" : null));
  }
  for (const brancher of branchements) brancher(db);
  return db;
}

export function getPowerSync() {
  return db || ouvrirBase(fichierMiroir(lireProprietaire()));
}

// Branche `brancher(base)` sur la base locale ouverte, puis la rebranche sur
// celle d'un autre compte quand il se connecte. `brancher` peut renvoyer sa
// fonction de débranchement. Renvoie l'arrêt.
export function surBaseLocale(brancher) {
  let debrancher = null;
  const appliquer = (base) => {
    try { debrancher?.(); } catch { /* base déjà fermée */ }
    debrancher = brancher(base) || null;
  };
  branchements.add(appliquer);
  appliquer(getPowerSync());
  return () => {
    branchements.delete(appliquer);
    try { debrancher?.(); } catch { /* base déjà fermée */ }
    debrancher = null;
  };
}

// Changement de base, ouverture et fermeture s'exécutent dans l'ordre
// d'appel : une déconnexion suivie d'une connexion rapprochées (changement de
// compte) ne doivent jamais se croiser — la base de l'ancien compte doit être
// fermée avant que le suivant n'ouvre la sienne.
let enchainement = Promise.resolve();
function enFile(tache) {
  const etape = enchainement.then(tache, tache);
  enchainement = etape.catch(() => {});
  return etape;
}

let connecte = null; // uid du compte dont la synchro est ouverte

// Une synchro est-elle ouverte dans cette session ? Les portails parents n'en
// ouvrent jamais : leur base locale n'est pas initialisée, et lire sa file
// d'envoi attendrait en vain (changement d'espace, espaces-supabase.js).
export const synchroOuverte = () => connecte !== null;

// Saisies que ce compte avait laissées sur l'appareil, mises de côté avant
// qu'un autre ne s'y connecte, du temps où l'appareil n'avait qu'une base
// (saisies-de-cote.js) : envoyées tout de suite, puis toutes les minutes tant
// qu'il en reste (réseau absent, session à renouveler). Le connecteur les
// envoie aussi, en premier, dès qu'une nouvelle saisie part. Aujourd'hui,
// chaque compte retrouve les siennes dans la file de SA base.
const DELAI_RENVOI = 60_000;
let minuterieRenvoi = null;
function programmerRenvoi(uid) {
  clearTimeout(minuterieRenvoi);
  minuterieRenvoi = null;
  const essayer = async () => {
    minuterieRenvoi = null;
    if (connecte !== uid || !compterSaisiesDeCote(uid)) return;
    const restantes = await envoyerSaisiesDeCote(uid, getPowerSync()).catch(() => 1);
    if (restantes && connecte === uid) minuterieRenvoi = setTimeout(essayer, DELAI_RENVOI);
  };
  essayer();
}

// Notes et absences refusées, gardées sur l'appareil (a-renvoyer.js) :
// renvoyées peu après l'ouverture (le temps que la synchro livre le miroir),
// puis toutes les 15 minutes et au retour du réseau, tant que ce compte est
// connecté. Chaque renvoi remet d'abord à jour, côté serveur, les classes de
// l'enseignant : dès que la cause est réglée, la saisie passe.
export const DELAI_PREMIER_RENVOI_REFUS = 20_000;
export const INTERVALLE_RENVOI_REFUS = 15 * 60_000;
let minuterieRefus = null;
let ecouteReseau = null;

const renvoyerSiBesoin = (uid) => (uid && compterARenvoyer(uid)
  ? renvoyerSaisiesRefusees(uid, getPowerSync()).catch(() => null)
  : Promise.resolve(null));

// unref (Node seulement) : la minuterie ne retient pas un processus de test.
const plusTard = (fn, delai) => {
  const m = setTimeout(fn, delai);
  m?.unref?.();
  return m;
};

function programmerRenvoiRefus(uid) {
  clearTimeout(minuterieRefus);
  const essayer = async () => {
    minuterieRefus = null;
    if (connecte !== uid) return;
    await renvoyerSiBesoin(uid);
    if (connecte === uid) minuterieRefus = plusTard(essayer, INTERVALLE_RENVOI_REFUS);
  };
  minuterieRefus = plusTard(essayer, DELAI_PREMIER_RENVOI_REFUS);
  if (!ecouteReseau && typeof window !== "undefined") {
    ecouteReseau = () => { renvoyerSiBesoin(connecte); };
    window.addEventListener("online", ecouteReseau);
  }
}

// Bouton « Renvoyer maintenant » du bandeau : résultat du renvoi
// ({ acceptees, remplacees, refusees, restantes }), ou null si rien n'a été
// tenté (aucune synchro ouverte, session d'un autre compte, rien à renvoyer).
export const renvoyerRefusMaintenant = () => renvoyerSiBesoin(connecte);

// Bouton « Retirer » du bandeau : la saisie n'est plus renvoyée (trace au
// journal). Seulement pour le compte dont la synchro est ouverte.
export function retirerRefus(entree) {
  if (!connecte) return Promise.resolve(false);
  return retirerSaisieRefusee(connecte, entree, getPowerSync()).catch(() => false);
}

// Ouvre la synchro pour le compte `uid`, sur SA base locale (proprietaire.js) :
// celle d'un autre compte est fermée, jamais vidée — il la retrouvera, file
// d'envoi comprise, à son retour. La connexion réseau elle-même n'est pas
// attendue — PowerSync réessaie seul tant que le réseau manque, sans bloquer
// la file.
export function connectPowerSync(uid) {
  if (!powerSyncConfigured) return Promise.resolve();
  return enFile(async () => {
    if (connecte && connecte === uid) return;
    const fichier = fichierMiroir(uid);
    // Propriétaire écrit AVANT de fermer : une lecture qui rouvrirait une
    // base pendant la fermeture ouvre déjà celle de ce compte.
    ecrireProprietaire(uid);
    if (db && fichierOuvert !== fichier) {
      const ancienne = db;
      db = null;
      fichierOuvert = null;
      await ancienne.disconnect().catch(() => {});
      await ancienne.close().catch(() => {});
    }
    const ps = db && fichierOuvert === fichier ? db : ouvrirBase(fichier);
    connecte = uid;
    ps.connect(new SupabaseConnector(uid)).catch((err) => {
      if (connecte === uid) connecte = null;
      console.warn("[powersync] connexion échouée :", err?.message || err);
    });
    programmerRenvoi(uid);
    programmerRenvoiRefus(uid);
  }).catch((err) => {
    connecte = null;
    console.warn("[powersync] ouverture du miroir :", err?.message || err);
  });
}

// Bouton « Réessayer » du bandeau « Synchronisation interrompue »
// (BandeauSynchro.jsx) : referme puis rouvre le flux du compte connecté, sans
// attendre le prochain essai automatique. La base locale et sa file d'envoi
// restent intactes ; un envoi coupé en vol repart à l'identique (upserts).
// Renvoie true si le flux a été rouvert.
export function relancerSynchro() {
  const uid = connecte;
  if (!uid || !db) return Promise.resolve(false);
  return enFile(async () => {
    if (connecte !== uid || !db) return false;
    const base = db;
    await base.disconnect().catch(() => {});
    if (connecte !== uid || db !== base) return false;
    base.connect(new SupabaseConnector(uid)).catch((err) => {
      console.warn("[powersync] reconnexion échouée :", err?.message || err);
    });
    return true;
  }).catch(() => false);
}

// Attend que les écritures locales soient remontées à Supabase (file d'envoi
// vide), pour une opération serveur qui doit les voir aussitôt — rattacher
// à un compte parent des élèves tout juste inscrits. En ligne, la file se
// vide en une ou deux secondes (connector.js abandonne les écritures
// refusées au lieu de la bloquer). Renvoie false si elle n'est toujours pas
// vide au bout de `delaiMs` (hors ligne) : l'appelant tente quand même et
// affiche l'erreur du serveur.
export const attendreRemontee = (delaiMs = 15000) =>
  attendreFileVide(() => getPowerSync().getUploadQueueStats(), delaiMs);

// Appelé à la déconnexion : coupe la synchro mais GARDE le miroir et la file
// d'envoi. Au retour du même compte, seuls les changements voyagent, et les
// saisies hors ligne pas encore envoyées partent à la reconnexion. Un autre
// compte qui se connecte ensuite ouvre sa propre base.
export function disconnectPowerSync() {
  if (!db) return Promise.resolve();
  return enFile(async () => {
    connecte = null;
    clearTimeout(minuterieRefus);
    await db.disconnect();
  }).catch((err) => {
    console.warn("[powersync] déconnexion :", err?.message || err);
  });
}

// Changements du miroir local sur ces tables : données livrées par la
// synchro (première synchro après connexion, saisies d'un autre poste) ou
// écriture locale. Suit la base du compte connecté. Renvoie l'arrêt.
export function ecouterTables(tables, rappel) {
  return surBaseLocale((base) => base.onChange({ onChange: () => rappel() }, { tables, throttleMs: 500 }));
}
