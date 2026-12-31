// GÉNÉRÉ par scripts/partager-edge.mjs depuis src/evenements-calendrier.js — ne pas modifier ici.
// ── Événements du calendrier adressés à chacun (logique pure) ──────────────
// La Direction programme une évaluation, une composition, des congés… et dit
// à qui l'événement s'adresse. Un bandeau le fait défiler dans les comptes et
// portails concernés (components/calendrier/BandeauCalendrier.jsx), de
// `joursAvant` jours avant le début jusqu'au dernier jour inclus.
//
// Le tri entre les personnes se fait en base (evenements_me_concernant,
// migration 20261219105841) : l'appareil ne reçoit que ce qui le concerne.
import { dateIso } from "./absences-eleves.js";

export const DESTINATAIRES = ["personnel", "enseignants", "parents"];

// Jours d'affichage avant le début. DES_MAINTENANT : sans attendre.
export const DES_MAINTENANT = 365;
export const CHOIX_JOURS_AVANT = [3, 7, 15, 30, DES_MAINTENANT];
export const JOURS_AVANT_DEFAUT = 15;

const deux = (n) => String(n).padStart(2, "0");
const versDate = (iso) => {
  const [a, m, j] = iso.split("-").map(Number);
  return new Date(a, m - 1, j);
};

// Jour de l'appareil, AAAA-MM-JJ : le format des champs date et de la base.
export const jourIso = (d = new Date()) => `${d.getFullYear()}-${deux(d.getMonth() + 1)}-${deux(d.getDate())}`;

const decaler = (iso, jours) => {
  const d = versDate(iso);
  d.setDate(d.getDate() + jours);
  return jourIso(d);
};
const joursEntre = (du, au) => Math.round((versDate(au) - versDate(du)) / 86400000);

// Premier et dernier jour, "" si la date manque ou est illisible.
export function periodeEvenement(ev = {}) {
  const debut = dateIso(ev.date);
  const fin = dateIso(ev.dateFin);
  return { debut, fin: fin > debut ? fin : debut };
}

// Un événement d'avant les destinataires : le personnel qui lit le Calendrier.
export const destinatairesDe = (ev = {}) =>
  (Array.isArray(ev.destinataires) ? DESTINATAIRES.filter((d) => ev.destinataires.includes(d)) : ["personnel"]);

const joursAvantDe = (ev) => {
  const n = Number(ev?.joursAvant ?? JOURS_AVANT_DEFAUT);
  return Number.isFinite(n) && n >= 0 ? Math.min(n, DES_MAINTENANT) : JOURS_AVANT_DEFAUT;
};

// Période d'affichage du bandeau, ou null sans date. `desMaintenant` : aucune
// date de début à annoncer.
export function periodeBandeau(ev) {
  const { debut, fin } = periodeEvenement(ev);
  if (!debut) return null;
  const joursAvant = joursAvantDe(ev);
  return { du: decaler(debut, -joursAvant), au: fin, desMaintenant: joursAvant >= DES_MAINTENANT };
}

// Une composition du collège et du lycée est enregistrée deux fois, une par
// niveau : à l'écran, un seul événement, dont `niveau` devient une liste.
export function regrouperNiveaux(evenements = []) {
  const groupes = new Map();
  for (const ev of evenements) {
    const { debut, fin } = periodeEvenement(ev);
    const cle = JSON.stringify([ev?.titre, ev?.type, debut, fin, ev?.description || ""]);
    const deja = groupes.get(cle);
    groupes.set(cle, deja ? { ...deja, niveau: [...new Set([deja.niveau, ev.niveau].flat())] } : ev);
  }
  return [...groupes.values()];
}

// Ceux que le bandeau montre ce jour-là, le plus proche d'abord.
export const evenementsDuBandeau = (evenements = [], jour = jourIso()) =>
  regrouperNiveaux(evenements
    .filter((ev) => {
      const periode = ev?.titre && periodeBandeau(ev);
      return periode && periode.du <= jour && jour <= periode.au;
    }))
    .sort((a, b) => periodeEvenement(a).debut.localeCompare(periodeEvenement(b).debut));

// Où en est l'événement : { cle, count? } → calendar.when.<cle>.
export function momentEvenement(ev, jour = jourIso()) {
  const { debut, fin } = periodeEvenement(ev);
  if (!debut || fin < jour) return { cle: "passe" };
  if (debut === fin && debut === jour) return { cle: "aujourdhui" };
  if (fin === jour) return { cle: "dernierJour" };
  if (debut <= jour) return { cle: "enCours" };
  const count = joursEntre(jour, debut);
  return count === 1 ? { cle: "demain" } : { cle: "dansJours", count };
}

// Erreur de saisie (clé calendar.errors.<clé>), ou "".
export function erreurEvenement(form = {}) {
  if (!String(form.titre || "").trim() || !dateIso(form.date)) return "requis";
  if (form.dateFin && dateIso(form.dateFin) < dateIso(form.date)) return "ordre";
  return "";
}

// Champs enregistrés : `niveau` garde le libellé français de la section, lu
// par les registres d'appel (joursDeConge) et par la base.
export const champsEvenement = (form = {}) => ({
  titre: String(form.titre || "").trim(),
  type: form.type || "evenement",
  niveau: form.niveau || "Tous", // i18n-ignore (donnée)
  date: dateIso(form.date),
  dateFin: dateIso(form.dateFin),
  description: String(form.description || "").trim(),
  destinataires: destinatairesDe(form),
  joursAvant: joursAvantDe(form),
});

// Vitesse de défilement lisible : la durée suit la longueur à parcourir.
const PIXELS_PAR_SECONDE = 75;
export const dureeDefilement = (largeur) => Math.max(10, Math.round((Number(largeur) || 0) / PIXELS_PAR_SECONDE));

// ── Dernière liste lue, gardée sur l'appareil ──────────────────────────────
// Sans réseau, le bandeau montre la dernière liste lue par ce compte. Oubliée
// à la déconnexion, comme les absences annoncées.
const PREFIXE_GARDES = "LC_calendrier_";
const stockageLocal = () => globalThis.localStorage;

export function garderEvenements(uid, evenements = [], { stockage = stockageLocal() } = {}) {
  if (!uid) return;
  try {
    stockage?.setItem(`${PREFIXE_GARDES}${uid}`, JSON.stringify(evenements));
  } catch {
    // Stockage plein ou refusé : pas de bandeau sans réseau, rien de plus.
  }
}

export function evenementsGardes(uid, { stockage = stockageLocal() } = {}) {
  if (!uid) return [];
  try {
    const gardes = JSON.parse(stockage?.getItem(`${PREFIXE_GARDES}${uid}`) || "[]");
    return Array.isArray(gardes) ? gardes : [];
  } catch {
    return [];
  }
}

export function oublierEvenementsGardes({ stockage = stockageLocal() } = {}) {
  try {
    const cles = [];
    for (let i = 0; i < (stockage?.length || 0); i += 1) {
      const k = stockage.key(i);
      if (k?.startsWith(PREFIXE_GARDES)) cles.push(k);
    }
    for (const k of cles) stockage.removeItem(k);
  } catch {
    // Rien à oublier.
  }
}
