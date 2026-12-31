import { jourIso, periodeEvenement, regrouperNiveaux } from "../../evenements-calendrier";

// Libellés : calendar.types.<id> (src/i18n).
export const TYPES_EV = [
  { id: "exam",      color: "#ef4444" },
  { id: "conge",     color: "#10b981" },
  { id: "reunion",   color: "#f59e0b" },
  { id: "evenement", color: "#8b5cf6" },
  { id: "autre",     color: "#6b7280" },
];
// Rentrée et fin des cours : saisies par le calendrier de l'année seulement.
const TYPES_BORNES = [
  { id: "rentree", color: "#2563eb" },
  { id: "fin",     color: "#2563eb" },
];

// Types proposés pour un événement : le sien d'abord, s'il vient du
// calendrier de l'année.
export const typesPour = (type) => [...TYPES_BORNES.filter((b) => b.id === type), ...TYPES_EV];

// Mois enregistrés en français ; affichés par libelleMois.
// i18n-ignore
export const MOIS_LABELS = ["Janvier","Février","Mars","Avril","Mai","Juin","Juillet","Août","Septembre","Octobre","Novembre","Décembre"];

// Type d'événement (avec repli « Autre »).
export function typeEv(id) {
  return [...TYPES_EV, ...TYPES_BORNES].find(t => t.id === id) || TYPES_EV[4];
}

const debutDe = (ev) => periodeEvenement(ev).debut;
const parDebut = (a, b) => debutDe(a).localeCompare(debutDe(b));

// Regroupe les événements par mois (mois sans événement exclus).
export function getEvParMois(evenements) {
  return MOIS_LABELS.map((m, i) => ({
    mois: m, num: i,
    evs: evenements.filter(e => Number(debutDe(e).slice(5, 7)) === i + 1).sort(parDebut),
  })).filter(m => m.evs.length > 0);
}

// Les 5 prochains événements, ceux en cours compris.
export function getProchains(evenements, jour = jourIso()) {
  return regrouperNiveaux(evenements.filter(e => debutDe(e) && periodeEvenement(e).fin >= jour)).sort(parDebut).slice(0, 5);
}
