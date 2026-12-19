// ── Cet appareil est-il prêt à travailler sans réseau ? ────────────────────
// Point 5 de l'audit du hors ligne : rien n'avait été essayé sur de vrais
// téléphones. Chaque appareil se teste donc lui-même, et dit en clair ce qui
// manque (menu → « 📶 Cet appareil »). Le résultat part avec son signal à
// la Direction (synchro_signaler) : Comptes & Postes → Appareils montre les
// téléphones qui risquent de perdre leurs saisies ou de ne pas s'ouvrir sans
// réseau, avant qu'on le découvre en classe.
//
// Ce qui est mesuré :
//   • appli          : EduGest et tous ses écrans sont rangés sur l'appareil
//                      (le service worker ne garde /precache.json qu'une fois
//                      tout téléchargé) : il s'ouvre sans réseau ;
//   • stockage       : données déclarées persistantes (stockage-persistant.js) :
//                      le téléphone ne les efface pas quand il manque de place ;
//   • libreMo        : place libre pour EduGest, en Mo ;
//   • iphone/installee : sur iPhone, Safari efface les données d'un site
//                      ouvert dans le navigateur après 7 jours sans visite ;
//                      ajouté à l'écran d'accueil, il ne le fait pas ;
//   • notifications  : rappel des saisies non envoyées, appels entrants.
// Le navigateur trop ancien est mesuré à part (etat-synchro.js).
// Sans React ni Supabase : testé sous Node, tests/controles-appareil.test.js.
import { jetonAndroid } from "./backend/application-android";
import { etatNotifications } from "./backend/push-navigateur";

export const LIBRE_GRAVE_MO = 50;
export const LIBRE_FAIBLE_MO = 200;
const DELAI_SONDE_MS = 3000;
const MO = 1024 * 1024;

// Une mesure qui ne répond pas (navigateur occupé) ne bloque pas le test.
function borne(promesse, defaut) {
  let minuterie;
  const delai = new Promise((fin) => { minuterie = setTimeout(() => fin(defaut), DELAI_SONDE_MS); });
  return Promise.race([Promise.resolve(promesse).catch(() => defaut), delai])
    .finally(() => clearTimeout(minuterie));
}

export const estIphone = (nav = {}) => /iPhone|iPad|iPod/.test(String(nav.userAgent || ""))
  || (/Macintosh/.test(String(nav.userAgent || "")) && Number(nav.maxTouchPoints) > 1);

async function appliGardee(env) {
  const sw = env.navigator?.serviceWorker;
  // Sans service worker ni Cache Storage (navigation privée, navigateur
  // ancien), EduGest ne peut pas s'ouvrir sans réseau.
  if (!sw || typeof env.caches?.keys !== "function") return "non";
  if (!sw.controller) return "non";
  const noms = (await env.caches.keys()).filter((n) => String(n).startsWith("edugest-app-"));
  for (const nom of noms) {
    const cache = await env.caches.open(nom);
    if (await cache.match("/precache.json")) return "ok";
  }
  return "non";
}

async function stockageProtege(env) {
  const stockage = env.navigator?.storage;
  if (typeof stockage?.persisted !== "function") return "inconnu";
  return (await stockage.persisted()) ? "ok" : "non";
}

async function placeLibre(env) {
  const stockage = env.navigator?.storage;
  if (typeof stockage?.estimate !== "function") return null;
  const { quota, usage } = await stockage.estimate();
  if (!Number.isFinite(quota) || quota <= 0) return null;
  return Math.max(0, Math.floor((quota - (Number(usage) || 0)) / MO));
}

function installee(env) {
  if (jetonAndroid(env)) return true; // application Android (Play Store)
  if (env.navigator?.standalone === true) return true; // iPhone, écran d'accueil
  try {
    return ["standalone", "fullscreen", "minimal-ui"].some((m) => env.matchMedia?.(`(display-mode: ${m})`)?.matches);
  } catch {
    return false;
  }
}

function notifications(env) {
  if (jetonAndroid(env)) return "ok"; // l'application Android reçoit par Firebase
  const etat = etatNotifications(env);
  if (etat === "granted") return "ok";
  if (etat === "denied" || etat === "default") return "non";
  return "inconnu";
}

// Mesure tout ; ne lève jamais.
export async function sonderAppareil(env = globalThis) {
  const [appli, stockage, libreMo] = await Promise.all([
    borne(appliGardee(env), "inconnu"),
    borne(stockageProtege(env), "inconnu"),
    borne(placeLibre(env), null),
  ]);
  return {
    appli, stockage, libreMo,
    iphone: estIphone(env.navigator),
    installee: installee(env),
    notifications: notifications(env),
  };
}

// Lignes du test, dans l'ordre d'affichage : { cle, niveau, mo? }.
// niveau : "ok" | "attention" | "grave" | "inconnu".
export function lignesControles(faits = {}, { ancien = false } = {}) {
  const niveau = (v) => (v === "ok" ? "ok" : v === "non" ? "attention" : "inconnu");
  const lignes = [{ cle: "navigateur", niveau: ancien ? "grave" : "ok" }];
  // Pas rangé sur l'appareil : sans réseau, EduGest ne s'ouvre pas du tout.
  lignes.push({ cle: "appli", niveau: faits.appli === "non" ? "grave" : niveau(faits.appli) });
  if (faits.iphone) lignes.push({ cle: "iphone", niveau: faits.installee ? "ok" : "grave" });
  // Sur iPhone ouvert dans Safari, la ligne « iphone » dit déjà le risque.
  if (!(faits.iphone && !faits.installee)) lignes.push({ cle: "stockage", niveau: niveau(faits.stockage) });
  const mo = Number.isFinite(faits.libreMo) ? faits.libreMo : null;
  lignes.push({
    cle: "espace", mo,
    niveau: mo === null ? "inconnu" : mo < LIBRE_GRAVE_MO ? "grave" : mo < LIBRE_FAIBLE_MO ? "attention" : "ok",
  });
  lignes.push({ cle: "notifications", niveau: niveau(faits.notifications) });
  return lignes;
}

// Texte d'une ligne (clé appareilsSynchro.ctrl.*) : ce qui est vu et, quand
// ça ne va pas, quoi faire.
export function texteControle(t, ligne) {
  const base = `appareilsSynchro.ctrl.${ligne.cle}`;
  if (ligne.cle === "espace") {
    const suffixe = { ok: "ok", attention: "faible", grave: "grave", inconnu: "inconnu" }[ligne.niveau];
    return t(`${base}.${suffixe}`, { mo: ligne.mo ?? 0 });
  }
  return t(`${base}.${ligne.niveau === "ok" ? "ok" : ligne.niveau === "inconnu" ? "inconnu" : "non"}`);
}

// "pret" | "attention" | "grave" : le pire des niveaux (inconnu ne compte pas).
export function verdictControles(lignes = []) {
  if (lignes.some((l) => l.niveau === "grave")) return "grave";
  if (lignes.some((l) => l.niveau === "attention")) return "attention";
  return "pret";
}

const OUI_NON = ["ok", "non", "inconnu"];
const valeur = (v) => (OUI_NON.includes(v) ? v : "inconnu");

// Paramètre p_controles de synchro_signaler (la base revérifie tout).
export function parametreControles(faits) {
  if (!faits) return null;
  return {
    appli: valeur(faits.appli),
    stockage: valeur(faits.stockage),
    notifications: valeur(faits.notifications),
    libre_mo: Number.isFinite(faits.libreMo) ? Math.max(0, Math.round(faits.libreMo)) : null,
    iphone: !!faits.iphone,
    installee: !!faits.installee,
  };
}

// Colonne `controles` lue en base → faits ({} : appareil pas encore testé).
export function faitsDeLaBase(c) {
  if (!c || typeof c !== "object" || Array.isArray(c) || Object.keys(c).length === 0) return null;
  return {
    appli: valeur(c.appli),
    stockage: valeur(c.stockage),
    notifications: valeur(c.notifications),
    libreMo: Number.isFinite(c.libre_mo) ? c.libre_mo : null,
    iphone: c.iphone === true,
    installee: c.installee === true,
  };
}
