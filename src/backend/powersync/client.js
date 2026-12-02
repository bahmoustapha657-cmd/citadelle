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
import { ecrireProprietaire, lireProprietaire, miroirAutreCompte, oublierProprietaire } from "./proprietaire";
import { SAISIES_NON_GARDEES, compterSaisiesDeCote, mettreDeCote } from "./saisies-de-cote";
import { compterARenvoyer } from "./a-renvoyer";
import { ajouterGarde } from "../../mise-a-jour/travail-en-cours";

export { powerSyncConfigured };

let db = null;
export function getPowerSync() {
  if (!db) {
    db = new PowerSyncDatabase({
      schema: AppSchema,
      database: { dbFilename: "edugest.sqlite" },
    });
    // Pas de mise à jour automatique (rechargement) pendant un envoi : la
    // file d'envoi survit au rechargement, mais un lot coupé en plein vol
    // serait renvoyé pour rien.
    ajouterGarde(() => (db?.currentStatus?.dataFlowStatus?.uploading ? "envoi-hors-ligne" : null));
  }
  return db;
}

// Purge, ouverture et fermeture s'exécutent dans l'ordre d'appel : une
// déconnexion suivie d'une connexion rapprochées (changement de compte) ne
// doivent jamais se croiser — la purge du miroir de l'ancien compte doit
// être finie avant que le suivant ne s'y connecte.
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

// Plafond de lecture de la file d'envoi : elle tient toujours en un lot.
const LIMITE_FILE = 1_000_000;

// Vide le miroir pour un autre compte, APRÈS avoir mis de côté les saisies
// que son propriétaire n'a pas encore envoyées (saisies-de-cote.js) : elles
// repartiront quand il se reconnectera sur l'appareil. Si elles ne peuvent
// pas être gardées, le miroir n'est PAS vidé (erreur SAISIES_NON_GARDEES).
async function viderMiroir(ps) {
  const lot = await ps.getCrudBatch(LIMITE_FILE);
  if (lot?.crud?.length && !mettreDeCote(lireProprietaire(), lot.crud)) {
    // i18n-ignore — erreur interne, traduite par auth-supabase.js
    throw Object.assign(new Error(`${lot.crud.length} saisie(s) non envoyée(s) impossibles à mettre de côté : miroir gardé`), { code: SAISIES_NON_GARDEES });
  }
  await ps.disconnectAndClear();
}

// Saisies que ce compte avait laissées sur l'appareil avant qu'un autre ne
// s'y connecte : envoyées tout de suite, puis toutes les minutes tant qu'il
// en reste (réseau absent, session à renouveler). Le connecteur les envoie
// aussi, en premier, dès qu'une nouvelle saisie part.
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

// Ouvre la synchro pour le compte `uid`. Le miroir est gardé d'une session à
// l'autre (cf. proprietaire.js) : on ne le vide que s'il appartient à un
// autre compte. La connexion réseau elle-même n'est pas attendue — PowerSync
// réessaie seul tant que le réseau manque, sans bloquer la file.
export function connectPowerSync(uid) {
  if (!powerSyncConfigured) return Promise.resolve();
  return enFile(async () => {
    if (connecte && connecte === uid) return;
    const ps = getPowerSync();
    if (miroirAutreCompte(uid)) await viderMiroir(ps);
    ecrireProprietaire(uid);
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
// saisies hors ligne pas encore envoyées partent à la reconnexion au lieu
// d'être perdues (elles étaient effacées avec le miroir jusqu'ici). Un autre
// compte qui se connecte ensuite déclenche la purge (effacerMiroir).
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

// Vide le miroir (données + file d'envoi, mise de côté d'abord) : un autre
// compte va ouvrir l'app sur cet appareil et ne doit pas y trouver les
// données du précédent. Lève SAISIES_NON_GARDEES si la file n'a pas pu être
// gardée (miroir intact).
export function effacerMiroir() {
  return enFile(async () => {
    connecte = null;
    await viderMiroir(getPowerSync());
    oublierProprietaire();
  });
}

// Changements du miroir local sur ces tables : données livrées par la
// synchro (première synchro après connexion, saisies d'un autre poste) ou
// écriture locale. Renvoie la fonction d'arrêt.
export function ecouterTables(tables, rappel) {
  return getPowerSync().onChange({ onChange: () => rappel() }, { tables, throttleMs: 500 });
}
