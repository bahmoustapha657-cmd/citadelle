// ── Mode secours : la boucle (cf. src/mode-secours.js) ──────────────────────
// Tant que le service PowerSync ne livre rien :
//   • les tables à l'écran sont relues sur Supabase chaque minute ;
//   • toutes celles du compte le sont au démarrage puis toutes les 5 minutes,
//     pour que le hors ligne reste complet ;
//   • la file d'envoi est relancée : après un envoi raté, flux fermé,
//     PowerSync attendrait la prochaine saisie ou son propre retour.
// Rien ne tourne sans réseau, ni quand l'application est en arrière-plan.
import { getSupabase } from "../../supabaseClient";
import { getPowerSync } from "./client";
import { lireProprietaire } from "./proprietaire";
import { estErreurPassagere } from "./envoi-operation";
import { cleTranche, exigerSessionDe, lirePerimetre, rafraichirTranche } from "./miroir-secours";
import { EVENEMENT_ECRITURE_REFUSEE } from "../ecritures-refusees";
import { cleCurseurs, noterSecours, secoursActif, tablesAffichees } from "../../mode-secours";

export const INTERVALLE_AFFICHEES_MS = 60_000;
export const INTERVALLE_TOUR_MS = 5 * 60_000;
const ENSEMBLE = 3;

// Compte en cours de secours :
//   perimetre : tranches que ce compte reçoit ; memoires : où en est chacune ;
//   enCours   : lectures lancées ; vuA : table → dernière lecture réussie ;
//   droitsA   : dernière lecture de ses droits.
let session = null;
let minuterie = null;
let boucle = null;

// Où en est chaque tranche : gardé sur l'appareil jusqu'au retour de PowerSync,
// pour qu'une réouverture ne relise que les changements. (Le nombre de lignes,
// lui, est recompté à chaque ouverture : si le miroir a été vidé entre-temps,
// tout est relu.)
function lireMemoires(uid) {
  try {
    return new Map(Object.entries(JSON.parse(localStorage.getItem(cleCurseurs(uid)) || "{}")));
  } catch {
    return new Map();
  }
}
function garderMemoires({ uid, memoires }) {
  try {
    const curseurs = [...memoires].filter(([, m]) => m.curseur)
      .map(([cle, { curseur, curseurA, sur }]) => [cle, { curseur, curseurA, sur }]);
    localStorage.setItem(cleCurseurs(uid), JSON.stringify(Object.fromEntries(curseurs)));
  } catch { /* stockage plein : la prochaine ouverture relira tout */ }
}

function sessionDe(uid) {
  if (session?.uid !== uid) {
    session = { uid, perimetre: null, droitsA: 0, memoires: lireMemoires(uid), enCours: new Map(), vuA: new Map() };
  }
  return session;
}

// Droits et année du compte : relus toutes les 5 minutes (un droit retiré
// pendant la panne doit s'appliquer aussi ici).
async function perimetre(s) {
  if (!s.perimetre || Date.now() - s.droitsA >= INTERVALLE_TOUR_MS) {
    const sb = getSupabase();
    await exigerSessionDe(sb, s.uid);
    s.perimetre = await lirePerimetre(sb, s.uid);
    s.droitsA = Date.now();
  }
  return s.perimetre;
}

// Une seule lecture à la fois par tranche : les appels simultanés se la partagent.
function rafraichir(s, tranche) {
  const cle = cleTranche(tranche);
  if (s.enCours.has(cle)) return s.enCours.get(cle);
  const lecture = (async () => {
    // Autre compte connecté entre-temps : getPowerSync() serait SA base.
    if (session !== s || lireProprietaire() !== s.uid) {
      // i18n-ignore — erreur interne, jamais affichée
      throw Object.assign(new Error("Autre compte connecté : lecture abandonnée"), { status: 0 });
    }
    const r = await rafraichirTranche({
      base: getPowerSync(), sb: getSupabase(), uid: s.uid, tranche, memoire: s.memoires.get(cle) || {},
    });
    s.memoires.set(cle, r.memoire);
    if (r.ok) s.vuA.set(tranche.table, Date.now());
    // Secours arrêté pendant la lecture : ses curseurs ont été oubliés.
    if (session === s) {
      garderMemoires(s);
      noterSecours({ reussiA: Date.now() });
    }
    return r.ok;
  })().finally(() => s.enCours.delete(cle));
  s.enCours.set(cle, lecture);
  return lecture;
}

// Lit les tranches, trois à la fois. Réseau ou session en défaut : tout le
// passage s'arrête, on retentera dans une minute. Erreur propre à une table
// (droit retiré, requête trop longue) : on passe à la suivante.
async function passer(s, tranches) {
  const file = [...tranches];
  const travailler = async () => {
    while (file.length && session === s && secoursActif()) {
      const tranche = file.shift();
      try {
        await rafraichir(s, tranche);
      } catch (err) {
        if (estErreurPassagere(err, { enLigne: navigator.onLine !== false })) { file.length = 0; throw err; }
        console.warn(`[secours] ${tranche.table} :`, err?.message || err);
      }
    }
  };
  await Promise.all(Array.from({ length: ENSEMBLE }, travailler));
}

const peutTourner = () => navigator.onLine !== false && document.visibilityState !== "hidden";

async function relancerEnvoi() {
  const base = getPowerSync();
  const { count } = await base.getUploadQueueStats();
  if (count) base.syncStreamImplementation?.triggerCrudUpload?.();
}

async function unPassage() {
  const uid = lireProprietaire();
  if (!uid || !secoursActif() || !peutTourner()) return;
  const s = sessionDe(uid);
  await relancerEnvoi().catch(() => {});
  const tranches = await perimetre(s);
  const vuA = (t) => s.vuA.get(t.table) || 0;
  const aLEcran = new Set(tablesAffichees());
  await passer(s, tranches.filter((t) => aLEcran.has(t.table)));
  await passer(s, tranches.filter((t) => !aLEcran.has(t.table) && Date.now() - vuA(t) >= INTERVALLE_TOUR_MS));
  // Données sûres jusqu'à la plus ancienne des lectures : c'est ce que
  // l'écran dira hors ligne. Une seule table jamais lue : rien de sûr.
  const plusAncienne = Math.min(...tranches.map(vuA));
  if (tranches.length && plusAncienne > 0 && session === s) noterSecours({ tourA: plusAncienne });
}

// Un passage à la fois ; les demandes arrivées entre-temps attendent le suivant.
function passage() {
  if (!boucle) {
    boucle = unPassage()
      .catch((err) => { console.warn("[secours] lecture du serveur :", err?.message || err); })
      .finally(() => { boucle = null; });
  }
  return boucle;
}

const auRetour = () => { if (peutTourner()) passage(); };

// Saisie refusée par le serveur : PowerSync remettrait la ligne dans son état
// d'avant à la synchro suivante. Ici, c'est une relecture entière de la table.
const surRefus = (e) => {
  for (const [cle, m] of session?.memoires || []) {
    if (cle.startsWith(`${e.detail?.table}|`)) session.memoires.set(cle, { ...m, curseur: null, sur: false });
  }
};

export function demarrerSecours() {
  if (minuterie) return;
  minuterie = setInterval(passage, INTERVALLE_AFFICHEES_MS);
  window.addEventListener("online", auRetour);
  document.addEventListener("visibilitychange", auRetour);
  window.addEventListener(EVENEMENT_ECRITURE_REFUSEE, surRefus);
  passage();
}

export function arreterSecours() {
  clearInterval(minuterie);
  minuterie = null;
  session = null;
  window.removeEventListener("online", auRetour);
  document.removeEventListener("visibilitychange", auRetour);
  window.removeEventListener(EVENEMENT_ECRITURE_REFUSEE, surRefus);
}

// Table demandée par un écran qui n'a rien trouvé dans le miroir (appareil
// neuf) : lue tout de suite, sans attendre son tour. Renvoie true si elle
// vient d'être lue. Ne lève jamais.
export async function lireMaintenant(table) {
  const uid = lireProprietaire();
  if (!uid || !secoursActif() || navigator.onLine === false) return false;
  const s = sessionDe(uid);
  if (Date.now() - (s.vuA.get(table) || 0) < INTERVALLE_AFFICHEES_MS) return false;
  try {
    const tranche = (await perimetre(s)).find((t) => t.table === table);
    return tranche ? await rafraichir(s, tranche) : false;
  } catch {
    return false;
  }
}
