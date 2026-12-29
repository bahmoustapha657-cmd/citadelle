// ══════════════════════════════════════════════════════════════
//  Documents administratifs de la classe (portail enseignant)
// ══════════════════════════════════════════════════════════════
// Calculs des trois documents que l'enseignant tient pour sa classe : liste
// nominative, tableau des âges, service de balayage. Fonctions pures ; la mise
// en page est dans reports/documents-classe.js, l'écran dans
// components/portail-enseignant/DocumentsTab.jsx.

import { cleDate } from "./tri-eleves.js";

const sexeDe = (eleve = {}) => {
  const s = String(eleve.sexe || "").trim().toUpperCase();
  return s === "F" || s === "M" ? s : "";
};

// Garçons, filles et total. `total` compte aussi les fiches sans sexe
// (`sansSexe`) : l'effectif ne doit jamais dépendre d'une case oubliée.
export function compterSexes(eleves = []) {
  const bilan = { garcons: 0, filles: 0, sansSexe: 0, total: eleves.length };
  eleves.forEach((eleve) => {
    const s = sexeDe(eleve);
    if (s === "M") bilan.garcons += 1;
    else if (s === "F") bilan.filles += 1;
    else bilan.sansSexe += 1;
  });
  return bilan;
}

// ── Tableau des âges ──────────────────────────────────────────

// Année civile de la rentrée : « 2026-2027 » → 2026. Sans année réglée, celle
// de la rentrée la plus récente (l'année scolaire commence après juillet).
export function anneeDeRentree(annee = "", maintenant = new Date()) {
  const lue = String(annee || "").match(/\d{4}/);
  if (lue) return Number(lue[0]);
  return maintenant.getMonth() >= 7 ? maintenant.getFullYear() : maintenant.getFullYear() - 1;
}

// Année de naissance : date complète, ou année seule (« 2015 », « vers 2015 »),
// courante quand l'enfant n'a qu'un jugement supplétif. 0 si illisible.
export function anneeNaissance(dateNaissance) {
  const cle = cleDate(dateNaissance);
  if (cle) return Math.floor(cle / 10000);
  const seule = String(dateNaissance || "").match(/(?:^|\D)((?:19|20)\d{2})(?!\d)/);
  return seule ? Number(seule[1]) : 0;
}

// En dehors, c'est une faute de frappe (année en cours à la place de l'année
// de naissance…) : l'élève est signalé, pas compté à un âge impossible.
const AGE_MIN = 2;
const AGE_MAX = 40;

// Âge = année de la rentrée − année de naissance, c'est-à-dire l'âge atteint
// au 31 décembre de l'année de la rentrée. Une ligne par âge présent.
export function tableauAges(eleves = [], annee = "", maintenant = new Date()) {
  const rentree = anneeDeRentree(annee, maintenant);
  const parAge = new Map();
  const aVerifier = [];
  eleves.forEach((eleve) => {
    const naissance = anneeNaissance(eleve.dateNaissance);
    const age = rentree - naissance;
    if (!naissance || age < AGE_MIN || age > AGE_MAX) { aVerifier.push(eleve); return; }
    parAge.set(age, [...(parAge.get(age) || []), eleve]);
  });
  const lignes = [...parAge.entries()].sort(([a], [b]) => a - b)
    .map(([age, liste]) => ({ age, naissance: rentree - age, ...compterSexes(liste) }));
  const comptes = lignes.reduce((s, l) => s + l.total, 0);
  const moyenne = comptes
    ? Math.round((lignes.reduce((s, l) => s + l.age * l.total, 0) / comptes) * 10) / 10
    : null;
  return { rentree, lignes, aVerifier, sansAge: compterSexes(aVerifier), totaux: compterSexes(eleves), moyenne };
}

// ── Service de balayage ───────────────────────────────────────
// Une équipe par jour de classe. Une classe nombreuse peut tourner sur
// plusieurs semaines (`semaines`) : les équipes sont alors plus petites.
// `affectations` : { [_id de l'élève]: n° d'équipe, ou DISPENSE }. L'équipe n
// balaie le jour n % jours.length de la semaine floor(n / jours.length).

export const DISPENSE = "dispense";
export const SEMAINES_MAX = 4;

const estEquipe = (valeur, nbEquipes) => Number.isInteger(valeur) && valeur >= 0 && valeur < nbEquipes;

// Place chaque élève qui n'a pas encore d'équipe dans la moins nombreuse ; à
// égalité, dans celle qui a le moins d'élèves de son sexe. Les filles passent
// d'abord, puis les garçons : ils se répartissent ainsi sur toutes les
// équipes, qui ont la même taille à un élève près. Les élèves déjà placés ne
// bougent pas : un nouvel inscrit s'ajoute sans changer la feuille affichée.
export function repartirBalayage(eleves = [], nbEquipes = 0, affectations = {}) {
  const resultat = {};
  if (nbEquipes < 1) return resultat;
  const equipes = Array.from({ length: nbEquipes }, () => ({ total: 0, M: 0, F: 0, "": 0 }));
  const placer = (eleve, n) => {
    resultat[eleve._id] = n;
    equipes[n].total += 1;
    equipes[n][sexeDe(eleve)] += 1;
  };
  const aPlacer = [];
  eleves.forEach((eleve) => {
    const deja = affectations[eleve._id];
    if (deja === DISPENSE) resultat[eleve._id] = DISPENSE;
    else if (estEquipe(deja, nbEquipes)) placer(eleve, deja);
    else aPlacer.push(eleve);
  });
  ["F", "M", ""].forEach((sexe) => aPlacer.filter((e) => sexeDe(e) === sexe).forEach((eleve) => {
    let choix = 0;
    for (let n = 1; n < nbEquipes; n += 1) {
      const ecart = equipes[n].total - equipes[choix].total;
      if (ecart < 0 || (ecart === 0 && equipes[n][sexe] < equipes[choix][sexe])) choix = n;
    }
    placer(eleve, choix);
  }));
  return resultat;
}

// Nouveau tirage : équipes refaites au hasard, élèves dispensés gardés.
export function melangerBalayage(eleves = [], nbEquipes = 0, affectations = {}, hasard = Math.random) {
  const ordre = [...eleves];
  for (let i = ordre.length - 1; i > 0; i -= 1) {
    const j = Math.floor(hasard() * (i + 1));
    [ordre[i], ordre[j]] = [ordre[j], ordre[i]];
  }
  return repartirBalayage(ordre, nbEquipes, dispensesSeules(affectations));
}

const dispensesSeules = (affectations = {}) =>
  Object.fromEntries(Object.entries(affectations).filter(([, v]) => v === DISPENSE));

// Le service prêt à afficher : [{ semaine, jours: [{ jour, equipe, eleves }] }],
// et les dispensés. Les élèves gardent l'ordre de la liste reçue.
export function serviceBalayage({ eleves = [], jours = [], semaines = 1, affectations = {} }) {
  const nbEquipes = jours.length * semaines;
  const placement = repartirBalayage(eleves, nbEquipes, affectations);
  return {
    placement,
    semaines: Array.from({ length: jours.length ? semaines : 0 }, (_, s) => ({
      semaine: s + 1,
      jours: jours.map((jour, j) => {
        const equipe = s * jours.length + j;
        return { jour, equipe, eleves: eleves.filter((e) => placement[e._id] === equipe) };
      }),
    })),
    dispenses: eleves.filter((e) => placement[e._id] === DISPENSE),
  };
}

// ── Service gardé sur l'appareil ──────────────────────────────
// Par enseignant, année et classe. Seulement les identifiants des élèves,
// jamais leurs noms.

const cleService = ({ ownerId, annee, classe }) => `lc-balayage:${ownerId || "?"}|${annee || ""}|${classe || ""}`;

const stockageLocal = () => {
  try { return typeof window !== "undefined" ? window.localStorage : null; } catch { return null; }
};

// Service enregistré, ou celui par défaut. Des jours de classe ou un nombre de
// semaines différents = d'autres équipes : seules les dispenses sont reprises.
export function lireService(contexte, jours = [], stockage = stockageLocal()) {
  const vide = { semaines: 1, affectations: {} };
  try {
    const garde = JSON.parse(stockage?.getItem(cleService(contexte)) || "null");
    if (!garde || typeof garde.affectations !== "object" || !garde.affectations) return vide;
    const semaines = Number.isInteger(garde.semaines) && garde.semaines >= 1 && garde.semaines <= SEMAINES_MAX ? garde.semaines : 1;
    const memesJours = Array.isArray(garde.jours) && garde.jours.join("|") === jours.join("|");
    return { semaines, affectations: memesJours ? garde.affectations : dispensesSeules(garde.affectations) };
  } catch {
    return vide;
  }
}

// Autre nombre de semaines : équipes refaites, et toutes gardées, pour qu'un
// nouvel inscrit s'y ajoute ensuite sans déplacer personne.
export function changerSemaines(service, semaines, eleves = [], jours = []) {
  return { semaines, affectations: repartirBalayage(eleves, jours.length * semaines, dispensesSeules(service.affectations)) };
}

// Renvoie false si l'appareil refuse (stockage plein ou bloqué).
export function garderService(contexte, jours, { semaines, affectations }, stockage = stockageLocal()) {
  try {
    if (!stockage) return false;
    stockage.setItem(cleService(contexte), JSON.stringify({ jours, semaines, affectations }));
    return true;
  } catch {
    return false;
  }
}
