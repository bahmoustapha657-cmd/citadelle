// ── Absences annoncées par les parents (logique pure) ──────────────────────
// Le parent signale depuis son portail que son enfant est malade ou sera
// absent (du … au …, motif). La Direction ou le chef de section accepte ou
// refuse (table absences_annoncees, migration 20261206173734) : acceptée,
// les absences de ces jours deviennent justifiées. Les professeurs de
// l'élève la voient à l'appel.

// Codes enregistrés en base ; libellés traduits : vieScolaire.motifs.<code>.
export const MOTIFS_ANNONCE = ["maladie", "rdv", "famille", "voyage", "autre"];
export const STATUTS_ANNONCE = ["en_attente", "acceptee", "refusee", "annulee"];

// Mêmes bornes que la fonction absence_annoncer.
export const JOURS_MAX_ANNONCE = 31;
export const JOURS_PASSES_MAX = 15;
export const JOURS_FUTURS_MAX = 60;

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const enJours = (jour) => Date.parse(`${jour}T00:00:00Z`) / 86400000;

// Ligne de la table → objet de l'application.
export const annonceDeLigne = (r = {}) => ({
  _id: r.id, eleveId: r.eleve_id, section: r.section,
  du: r.du || "", au: r.au || r.du || "",
  motif: r.motif || "autre", precision: r.precision || "",
  statut: r.statut || "en_attente",
  parentNom: r.parent_nom || "", traitePar: r.traite_par || "", traiteLe: r.traite_le || "",
  reponse: r.reponse || "", creeLe: r.created_at || "",
});

// Erreur de saisie (clé de traduction vieScolaire.erreurs.<clé>), ou "".
export function erreurAnnonce({ du = "", au = "", motif = "" } = {}, aujourdhui = "") {
  if (!DATE.test(du) || !DATE.test(au || du)) return "dates";
  const fin = au || du;
  if (fin < du) return "ordre";
  if (enJours(fin) - enJours(du) + 1 > JOURS_MAX_ANNONCE) return "tropLong";
  if (aujourdhui && (enJours(aujourdhui) - enJours(du) > JOURS_PASSES_MAX
    || enJours(fin) - enJours(aujourdhui) > JOURS_FUTURS_MAX)) return "tropLoin";
  if (!MOTIFS_ANNONCE.includes(motif)) return "motif";
  return "";
}

export const annonceCouvre = (annonce, jour) =>
  Boolean(jour) && annonce.du <= jour && jour <= (annonce.au || annonce.du);

// Annonces valables `jour` (ni refusées ni annulées) : Map eleveId → annonce,
// l'acceptée avant celle en attente.
export function annoncesDuJour(annonces = [], jour = "") {
  const parEleve = new Map();
  const rang = { acceptee: 2, en_attente: 1 };
  for (const a of annonces) {
    if (!rang[a.statut] || !annonceCouvre(a, jour)) continue;
    const deja = parEleve.get(a.eleveId);
    if (!deja || rang[a.statut] > rang[deja.statut]) parEleve.set(a.eleveId, a);
  }
  return parEleve;
}

// Pour la Direction : en attente d'abord (les plus proches en tête), puis les
// autres, les plus récentes en tête.
export function trierAnnonces(annonces = []) {
  const attente = annonces.filter((a) => a.statut === "en_attente")
    .sort((a, b) => a.du.localeCompare(b.du) || a.creeLe.localeCompare(b.creeLe));
  const autres = annonces.filter((a) => a.statut !== "en_attente")
    .sort((a, b) => b.du.localeCompare(a.du) || b.creeLe.localeCompare(a.creeLe));
  return [...attente, ...autres];
}

// « le 07/12 » ou « du 07/12 au 09/12 » : clés vieScolaire.periodeJour /
// periodeDuAu, avec les dates au format JJ/MM.
export const jourCourt = (jour = "") => (DATE.test(jour) ? `${jour.slice(8, 10)}/${jour.slice(5, 7)}` : jour);
export function periodeAnnonce(t, { du = "", au = "" } = {}) {
  return au && au > du
    ? t("vieScolaire.periodeDuAu", { du: jourCourt(du), au: jourCourt(au) })
    : t("vieScolaire.periodeJour", { jour: jourCourt(du) });
}
