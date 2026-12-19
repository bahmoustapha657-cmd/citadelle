// ── Absences annoncées par les parents (logique pure) ──────────────────────
// Le parent signale depuis son portail que son enfant est malade ou sera
// absent (du … au …, motif). La Direction ou le chef de section accepte ou
// refuse (table absences_annoncees, migration 20261206192308) : acceptée,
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

// ── Dernière liste lue, gardée sur l'appareil ──────────────────────────────
// Sans réseau, l'appel et la carte de la Direction montrent la dernière liste
// lue par ce compte (avec l'heure de lecture) au lieu de rien : une absence
// annoncée la veille reste visible à l'appel du matin. Oubliée à la
// déconnexion : elle contient ce que les parents ont écrit.
const PREFIXE_GARDEES = "LC_annonces_";
const stockageLocal = () => globalThis.localStorage;

export function garderAnnonces(uid, annonces = [], { stockage = stockageLocal(), maintenant = Date.now() } = {}) {
  if (!uid) return;
  try {
    stockage?.setItem(`${PREFIXE_GARDEES}${uid}`, JSON.stringify({ lu: new Date(maintenant).toISOString(), annonces }));
  } catch {
    // Stockage plein ou refusé : sans réseau, la liste sera vide, comme avant.
  }
}

// { annonces, lu } : celles qui finissent à partir de `depuis`, et l'heure
// de la lecture (ISO). null si rien n'a été gardé pour ce compte.
export function annoncesGardees(uid, { depuis = "", stockage = stockageLocal() } = {}) {
  if (!uid) return null;
  try {
    const garde = JSON.parse(stockage?.getItem(`${PREFIXE_GARDEES}${uid}`) || "null");
    if (!garde || !Array.isArray(garde.annonces) || typeof garde.lu !== "string") return null;
    return { annonces: garde.annonces.filter((a) => !depuis || (a.au || a.du || "") >= depuis), lu: garde.lu };
  } catch {
    return null;
  }
}

// « 18/12 07:42 » : heure d'une lecture gardée (ISO).
export function quandLu(lu = "", locale = undefined) {
  const d = new Date(lu);
  if (!lu || Number.isNaN(d.getTime())) return "";
  return d.toLocaleString(locale, { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
}

// Tous les comptes de l'appareil : appelée à la déconnexion.
export function oublierAnnoncesGardees({ stockage = stockageLocal() } = {}) {
  try {
    const cles = [];
    for (let i = 0; i < (stockage?.length || 0); i += 1) {
      const k = stockage.key(i);
      if (k?.startsWith(PREFIXE_GARDEES)) cles.push(k);
    }
    for (const k of cles) stockage.removeItem(k);
  } catch {
    // Rien à oublier.
  }
}
