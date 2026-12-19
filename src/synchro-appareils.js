// ── Appareils restés à l'écart de la synchro ───────────────────────────────
// La Direction ne voyait pas les appareils en difficulté : un téléphone de
// comptable gardant des encaissements jamais envoyés, une synchro en panne
// depuis des jours, un vieux Chrome bloqué à 99 %. Chaque appareil signale
// désormais son état (fonction synchro_signaler, migration
// 20261218181622_synchro_appareils.sql) et la Direction le lit dans
// Comptes & Postes → Appareils ; chaque chef de section voit les enseignants
// de SA section dans le module École (📶 Appareils des enseignants).
//   • côté appareil : quand signaler, et quoi (des DURÉES, pas des heures :
//     l'horloge d'un téléphone peut être fausse, la base date elle-même) ;
//   • côté Direction : ce qui est à vérifier sur chaque appareil.
// Avec le signal part le test de l'appareil (controles-appareil.js) : un
// iPhone ouvert dans Safari ou un téléphone presque plein est à vérifier.
// Sans dépendance (ni React, ni Supabase) : testé sous Node,
// tests/synchro-appareils.test.js.
import { LIBRE_GRAVE_MO, faitsDeLaBase, parametreControles } from "./controles-appareil";

// Un signal au plus toutes les 15 minutes, plus un à chaque changement
// d'état (panne, saisies en attente ou plus, navigateur).
export const INTERVALLE_SIGNAL_MS = 15 * 60_000;
// Après un échec (réseau trop faible, session expirée), on attend avant de
// retenter : jamais de rafale de requêtes sur un réseau qui peine.
export const ATTENTE_APRES_ECHEC_MS = 5 * 60_000;
// EduGest toujours pas rangé sur l'appareil d'un signal à l'autre, après ce
// délai : ce n'est plus un premier téléchargement en cours.
export const DELAI_APPLI_MS = 30 * 60_000;
// Premier signal d'une ouverture : dès que les données sont à jour (ou la
// panne constatée), au plus tard après ce délai — un appareil bloqué en plein
// téléchargement (99 %) doit lui aussi se signaler.
export const DELAI_PREMIER_SIGNAL_MS = 5 * 60_000;
// Des saisies qui attendent depuis plus longtemps que ça : à vérifier.
export const DELAI_SAISIES_MS = 60 * 60_000;

const CLE_APPAREIL = "LC_appareil_id";

// ── Côté appareil ────────────────────────────────────────────────────────────

const nouvelId = (env) => {
  if (typeof env.crypto?.randomUUID === "function") return env.crypto.randomUUID();
  let id = "";
  for (let i = 0; i < 32; i += 1) id += Math.floor(Math.random() * 16).toString(16);
  return id;
};

// Identifiant de l'appareil (navigateur), tiré au hasard une fois et gardé.
// Stockage indisponible : un identifiant pour la session (une ligne de plus
// côté Direction, les plus anciennes partent d'elles-mêmes).
let idDeSession = null;
export function idAppareil(stockage = globalThis.localStorage, env = globalThis) {
  try {
    const existant = stockage?.getItem(CLE_APPAREIL);
    if (existant && /^[A-Za-z0-9-]{8,64}$/.test(existant)) return existant;
    const id = nouvelId(env);
    stockage?.setItem(CLE_APPAREIL, id);
    return id;
  } catch {
    idDeSession = idDeSession || nouvelId(env);
    return idDeSession;
  }
}

// « Chrome 120 · Android » : de quoi reconnaître l'appareil dans la liste.
export function libelleAppareil(ua = "") {
  const s = String(ua);
  const version = (motif) => motif.exec(s)?.[1];
  let navigateur = "";
  const essais = [
    ["Edge", /Edg[A-Za-z]*\/(\d+)/], ["Opera", /OPR\/(\d+)/], ["Samsung Internet", /SamsungBrowser\/(\d+)/],
    ["UC Browser", /UCBrowser\/(\d+)/], ["Firefox", /(?:Firefox|FxiOS)\/(\d+)/],
    ["Chrome", /(?:Chrome|CriOS)\/(\d+)/], ["Safari", /Version\/(\d+)[^ ]* (?:Mobile\/\S+ )?Safari/],
  ];
  for (const [nom, motif] of essais) {
    const v = version(motif);
    if (v) { navigateur = `${nom} ${v}`; break; }
  }
  const systemes = [
    ["iPhone", /iPhone/], ["iPad", /iPad/], ["Android", /Android/], ["Windows", /Windows/],
    ["ChromeOS", /CrOS/], ["Mac", /Macintosh/], ["Linux", /Linux/],
  ];
  const systeme = systemes.find(([, motif]) => motif.test(s))?.[0] || "";
  return [navigateur, systeme].filter(Boolean).join(" · ").slice(0, 80);
}

const etatsDifferents = (a, b) => a.etat !== b.etat
  || (a.enAttente > 0) !== (b.enAttente > 0) || !!a.ancien !== !!b.ancien;

// Faut-il signaler maintenant ?
// `dernier` : { a (ms du dernier signal réussi), signal, echecA } ;
// `signal`  : { etat, enAttente, ancien, enLigne, pret } — `pret` : premier
// signal de l'ouverture permis (données à jour, panne, ou délai écoulé).
export function doitSignaler(dernier = {}, signal = {}, maintenant = Date.now()) {
  if (!signal.enLigne || signal.etat === "inactive" || signal.etat === "hors_ligne") return false;
  if (dernier.echecA && maintenant - dernier.echecA < ATTENTE_APRES_ECHEC_MS) return false;
  if (!dernier.a) return !!signal.pret;
  if (etatsDifferents(dernier.signal || {}, signal)) return true;
  return maintenant - dernier.a >= INTERVALLE_SIGNAL_MS;
}

const secondesDepuis = (ts, maintenant) => (ts ? Math.max(0, Math.round((maintenant - ts) / 1000)) : null);

// Paramètres de synchro_signaler. Les instants (fraîcheur, panne, attente)
// partent en secondes écoulées : la base les date avec SA propre horloge.
export function parametresSignal({
  appareil, navigateur = "", ancien = false, version = "", etat = "ok",
  fraiche = null, coupeDepuis = null, attenteDepuis = null, enAttente = 0, maintenant = Date.now(),
  controles = null,
} = {}) {
  const pControles = parametreControles(controles);
  return {
    p_appareil: appareil,
    p_navigateur: String(navigateur || "").slice(0, 80),
    p_ancien: !!ancien,
    p_version: String(version || "").slice(0, 40),
    p_age_s: secondesDepuis(fraiche, maintenant),
    p_panne_s: etat === "panne" ? secondesDepuis(coupeDepuis, maintenant) : null,
    p_attente_s: enAttente > 0 ? secondesDepuis(attenteDepuis, maintenant) : null,
    p_en_attente: Math.max(0, Math.round(Number(enAttente) || 0)),
    p_etat: etat === "panne" ? "panne" : "ok",
    // Absent : la base garde le dernier test (test pas fini, mesure impossible).
    ...(pControles ? { p_controles: pControles } : {}),
  };
}

// ── Côté Direction ───────────────────────────────────────────────────────────

const ms = (v) => {
  if (!v) return null;
  const t = Number(new Date(v));
  return Number.isFinite(t) ? t : null;
};

// `nom` / `libelle` : donnés par synchro_appareils_enseignants (chef de
// section, qui n'a pas la liste des comptes sous la main) ; vides sinon.
export const versAppareil = (d) => ({
  _id: d.id,
  compteId: d.compte_id,
  nom: d.nom || "",
  libelle: d.libelle || "",
  appareil: d.appareil,
  navigateur: d.navigateur || "",
  ancien: !!d.navigateur_ancien,
  version: d.version || "",
  derniereSynchro: ms(d.derniere_synchro),
  panneDepuis: ms(d.panne_depuis),
  attenteDepuis: ms(d.attente_depuis),
  enAttente: Number(d.en_attente) || 0,
  etat: d.etat || "ok",
  vuLe: ms(d.vu_le),
  // null : appareil pas encore testé (version d'EduGest plus ancienne).
  controles: faitsDeLaBase(d.controles),
  // Premier signal où EduGest n'était pas rangé, tant que ça dure.
  appliAbsenteDepuis: ms(d.appli_absente_depuis),
});

// Ce qu'il faut vérifier sur un appareil, du plus grave au moins grave :
//   saisies : des saisies attendent depuis plus d'une heure — appareil
//             silencieux depuis, envoi bloqué alors qu'il est en ligne, ou
//             synchro en panne ; ce qu'elles contiennent n'est PAS au serveur ;
//   panne   : réseau présent mais synchro coupée ;
//   ancien  : navigateur qui ne peut pas tenir la synchro ;
//   appli   : EduGest toujours pas rangé sur l'appareil : il ne s'ouvre pas
//             sans réseau. Compté entre deux signaux de l'appareil, pas
//             jusqu'à maintenant : le premier signal part avant la fin du
//             téléchargement, et un appareil vu une seule fois n'alerte pas ;
//   iphone  : iPhone ouvert dans Safari, pas ajouté à l'écran d'accueil :
//             Safari efface ses données après 7 jours sans visite ;
//   espace  : moins de 50 Mo libres pour EduGest.
export function problemesAppareil(a, maintenant = Date.now(), delaiSaisies = DELAI_SAISIES_MS) {
  const problemes = [];
  if (a.enAttente > 0) {
    const silencieux = a.vuLe && maintenant - a.vuLe >= delaiSaisies;
    const bloque = a.attenteDepuis && maintenant - a.attenteDepuis >= delaiSaisies;
    if (silencieux || bloque || a.etat === "panne") {
      problemes.push({ type: "saisies", n: a.enAttente, depuis: a.attenteDepuis || a.vuLe });
    }
  }
  if (a.etat === "panne") problemes.push({ type: "panne", depuis: a.panneDepuis || a.vuLe });
  if (a.ancien) problemes.push({ type: "ancien" });
  if (a.controles?.appli === "non" && a.appliAbsenteDepuis && a.vuLe - a.appliAbsenteDepuis >= DELAI_APPLI_MS) {
    problemes.push({ type: "appli", depuis: a.appliAbsenteDepuis });
  }
  if (a.controles?.iphone && !a.controles.installee) problemes.push({ type: "iphone" });
  if (Number.isFinite(a.controles?.libreMo) && a.controles.libreMo < LIBRE_GRAVE_MO) {
    problemes.push({ type: "espace", mo: a.controles.libreMo });
  }
  return problemes;
}

const GRAVITE = { saisies: 3, panne: 2, ancien: 1, appli: 1, iphone: 1, espace: 1 };
const gravite = (problemes) => problemes.reduce((g, p) => Math.max(g, GRAVITE[p.type] || 0), 0);

// Appareils accompagnés de leurs problèmes : à vérifier d'abord (du plus
// grave), puis les données les plus anciennes en premier.
export function classerAppareils(appareils = [], maintenant = Date.now()) {
  return appareils
    .map((a) => ({ ...a, problemes: problemesAppareil(a, maintenant) }))
    .sort((x, y) => (gravite(y.problemes) - gravite(x.problemes))
      || ((x.derniereSynchro ?? 0) - (y.derniereSynchro ?? 0))
      || ((y.vuLe ?? 0) - (x.vuLe ?? 0)));
}

export const nombreAVerifier = (appareils = [], maintenant = Date.now()) =>
  appareils.filter((a) => problemesAppareil(a, maintenant).length > 0).length;
