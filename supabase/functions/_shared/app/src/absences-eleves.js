// GÉNÉRÉ par scripts/partager-edge.mjs depuis src/absences-eleves.js — ne pas modifier ici.
// ── Absences / événements de discipline ↔ fiches élèves ────────────────────
// La table Supabase `absences` ne porte que eleve_id (NOT NULL) : ni nom ni
// classe. Le nom et la classe affichés viennent de la fiche élève (jointure
// commune avec les notes : fiche-eleve.js). Les absences Firestore d'avant la
// migration portaient eleveNom/classe, parfois sans eleveId : ces champs
// restent un repli.
import { completerDepuisFiches, nomEleve } from "./fiche-eleve.js";

export { nomEleve };

// Complète nom et classe depuis la fiche, qui fait foi (nom corrigé,
// changement de classe). `eleves` doit inclure les élèves partis, pour que
// leurs absences passées gardent un nom et leur dernière classe.
export const enrichirAbsences = (absences = [], eleves = []) =>
  completerDepuisFiches(absences, eleves, ["eleveNom", "classe"]);

// Élèves ayant au moins `seuil` absences non justifiées, du plus au moins
// absent. Le compte se fait par identifiant (deux homonymes ne se confondent
// pas) ; au nom complet seulement pour une absence qui n'en porte pas.
// Un renvoi compte comme une absence non justifiée par jour de classe.
export function elevesEnAlerte(eleves = [], absences = [], seuil = 3) {
  const parId = new Map();
  const parNom = new Map();
  for (const a of absences) {
    const n = estRenvoi(a) ? joursDeClasseCouverts(a).length : (a.type === "Absence" && a.justifie === "Non" ? 1 : 0);
    if (!n) continue;
    if (a.eleveId) parId.set(a.eleveId, (parId.get(a.eleveId) || 0) + n);
    else if (a.eleveNom) parNom.set(a.eleveNom, (parNom.get(a.eleveNom) || 0) + n);
  }
  return eleves
    .map((e) => ({ ...e, nbAbs: (parId.get(e._id) || 0) + (parNom.get(nomEleve(e)) || 0) }))
    .filter((e) => e.nbAbs >= seuil)
    .sort((a, b) => b.nbAbs - a.nbAbs);
}

// Date d'absence → « AAAA-MM-JJ ». Le champ date et le portail enseignant
// écrivent ce format ; les absences Firestore d'avant la migration portaient
// parfois « JJ/MM/AAAA » (today()).
export const dateIso = (date) => {
  const brut = String(date || "").trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(brut)) return brut.slice(0, 10);
  const fr = brut.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  return fr ? `${fr[3]}-${fr[2].padStart(2, "0")}-${fr[1].padStart(2, "0")}` : "";
};

// ── Renvoi temporaire ──────────────────────────────────────────────────────
// Le professeur renvoie de SON cours (heure du cours) ; la Direction renvoie
// pour un ou plusieurs jours (`dateFin` : dernier jour, inclus). Un renvoi
// compte comme une absence non justifiée sur ce qu'il couvre.
// i18n-ignore
export const TYPE_RENVOI = "Renvoi temporaire";
export const estRenvoi = (inc) => inc?.type === TYPE_RENVOI;

// Dernier jour couvert : `dateFin` si elle suit la date, sinon la date.
export function dateFinIncident(inc) {
  const debut = dateIso(inc?.date);
  const fin = dateIso(inc?.dateFin);
  return fin && fin > debut ? fin : debut;
}

export function couvreDate(inc, jour) {
  const debut = dateIso(inc?.date);
  return Boolean(debut && jour) && debut <= jour && jour <= dateFinIncident(inc);
}

const JOURS_MAX = 62;
const lendemain = (jour) => {
  const d = new Date(`${jour}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
};
// Jours couverts (AAAA-MM-JJ) dans l'ordre, au plus 62 (garde contre une date
// de fin aberrante).
export function joursCouverts(inc) {
  const debut = dateIso(inc?.date);
  if (!debut) return [];
  const fin = dateFinIncident(inc);
  const jours = [];
  for (let j = debut; j <= fin && jours.length < JOURS_MAX; j = lendemain(j)) jours.push(j);
  return jours;
}
// Sans les dimanches : ce qu'un renvoi fait manquer.
export const joursDeClasseCouverts = (inc) =>
  joursCouverts(inc).filter((j) => new Date(`${j}T00:00:00Z`).getUTCDay() !== 0);

// Renvois qui couvrent `jour` ou commencent après : ceux que la Direction
// doit voir en tête de la Discipline, les plus proches d'abord.
export function renvoisEnCours(incidents = [], jour = "") {
  return incidents
    .filter((inc) => estRenvoi(inc) && dateFinIncident(inc) >= jour)
    .sort((a, b) => dateIso(a.date).localeCompare(dateIso(b.date))
      || String(a.heureDebut || "").localeCompare(String(b.heureDebut || "")));
}

// Assiduité d'un élève sur l'année scolaire « 2026-2027 » (du 1er août au 31
// juillet) : absences justifiées, non justifiées, retards. Le bulletin
// l'imprime en cumul depuis la rentrée : les périodes n'ont pas de dates.
export function assiduiteEleve(absences = [], eleveId, annee = "") {
  const [debut, fin] = String(annee).split("-").map(Number);
  const borne = Number.isFinite(debut) && Number.isFinite(fin) && fin === debut + 1
    ? [`${debut}-08-01`, `${fin}-07-31`] : null;
  const total = { absJ: 0, absNJ: 0, retards: 0 };
  for (const a of absences) {
    if (!eleveId || a.eleveId !== eleveId) continue;
    // Renvoi : une absence non justifiée par jour de classe couvert.
    if (estRenvoi(a)) {
      total.absNJ += joursDeClasseCouverts(a).filter((j) => !borne || (j >= borne[0] && j <= borne[1])).length;
      continue;
    }
    if (borne) {
      const jour = dateIso(a.date);
      if (!jour || jour < borne[0] || jour > borne[1]) continue;
    }
    if (a.type === "Retard") total.retards += 1;
    else if (a.type === "Absence") {
      if (a.justifie === "Oui") total.absJ += 1;
      else total.absNJ += 1;
    }
  }
  return total;
}

// Une absence sans élève est refusée par la base (eleve_id NOT NULL) : en
// ligne l'insertion échoue, et sous PowerSync le refus arrive à l'envoi, où
// le connecteur jette l'écriture — la ligne disparaît à la synchro suivante.
export const absencePrete = (form) => Boolean(form?.eleveId);

// Date de l'absence, AAAA-MM-JJ comme le champ date et le portail enseignant.
// Le défaut était today() (« 07/10/2026 ») : le rapport mensuel, qui passe la
// date à new Date(), la lisait à l'américaine et la rangeait en juillet.
export function dateAbsence(form, maintenant = new Date()) {
  if (form?.date) return form.date;
  const deux = (n) => String(n).padStart(2, "0");
  return `${maintenant.getFullYear()}-${deux(maintenant.getMonth() + 1)}-${deux(maintenant.getDate())}`;
}
