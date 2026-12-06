// ════════════════════════════════════════════════════════════════════════
//  Signaler un enseignant — le chef de section signale, la Direction ou la
//  comptabilité décide
// ════════════════════════════════════════════════════════════════════════
// Le chef de section voit qu'un enseignant de sa section est absent, en
// retard, n'a pas assuré son cours, ou veut faire remonter autre chose
// (comportement, tenue, incident). Il le signale depuis son module (onglet
// « 🙋 Signaler un prof ») : la ligne entre au registre des présences du
// personnel (table `presences`, Comptabilité → 🕘 Présences), où la
// Direction ou la comptabilité tranche :
//  - absence, retard, cours non assuré : « en attente » ; justifié = payé,
//    injustifié = retenue (règles de presences-utils.js ; un cours non
//    assuré injustifié vaut une demi-journée) ;
//  - autre : « pour information », jamais retenu.
//
// La base garantit le reste (migration 20261206180740) : un signalement sans
// décision, pour un enseignant de SA section, à son nom ; il relit ceux de
// sa section et retire le sien tant que personne n'a tranché.
//
// Module pur (testable sous Node).
import { buildTeacherFullName, normalizeSalaryName } from "./salary-utils";

export const ORIGINE_CHEF_SECTION = "chef_section";
export const TYPES_SIGNALABLES = ["absence", "retard", "cours_non_assure", "autre"];
export const STATUT_INFORMATION = "information";

const texte = (v) => String(v ?? "").trim();
const DATE_ISO = /^\d{4}-\d{2}-\d{2}$/;

// Statut d'un signalement à sa création : « autre » ne se juge pas.
export const statutInitial = (type) => (type === "autre" ? STATUT_INFORMATION : "en_attente");

// Section de paie d'une section scolaire, comme la base (section_paie) : la
// maternelle est payée avec le primaire, le lycée avec le collège.
export function sectionPaieDe(section) {
  if (section === "prescolaire" || section === "primaire") return "Primaire";
  if (section === "college" || section === "lycee") return "Secondaire";
  return "";
}

// Signalement venu d'un chef de section (et pas saisi par la comptabilité).
export const estSignalement = (p) => p?.origine === ORIGINE_CHEF_SECTION;

// Signalements d'une section de paie, du plus récent au plus ancien.
export function signalementsDeLaSection(presences = [], sectionPaie = "") {
  return presences
    .filter((p) => estSignalement(p) && p.section === sectionPaie)
    .sort((a, b) => String(b.date).localeCompare(String(a.date))
      || String(b.signaleLe || "").localeCompare(String(a.signaleLe || "")));
}

// Signalements qui attendent la décision de la Direction ou de la comptabilité.
export const signalementsEnAttente = (presences = []) =>
  presences.filter((p) => estSignalement(p) && (p.statut || "en_attente") === "en_attente");

// L'auteur peut retirer son signalement tant que personne n'a tranché.
export const estRetirable = (p, compteId) => Boolean(compteId) && estSignalement(p)
  && p.signaleParCompte === compteId && ["en_attente", STATUT_INFORMATION].includes(p.statut);

// Enseignants proposés : un par nom de paie (un même enseignant peut avoir une
// fiche au collège et une au lycée), triés.
export function enseignantsProposes(enseignants = []) {
  const parNom = new Map();
  for (const ens of enseignants) {
    const nom = buildTeacherFullName(ens);
    const cle = normalizeSalaryName(nom);
    if (cle && ens?._id && !parNom.has(cle)) parNom.set(cle, { id: ens._id, nom });
  }
  return [...parNom.values()].sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
}

const memeFait = (p, fait) => p.date === fait.date && p.type === fait.type && p.section === fait.section
  && normalizeSalaryName(p.agentNom || "") === normalizeSalaryName(fait.agentNom || "");

// Ligne du registre à ajouter, à partir de ce que le chef de section a saisi.
// { fait } ou { erreur } : "enseignant", "type", "date", "dateFuture",
// "motif" (« autre » sans précision), "doublon" (même enseignant, même jour,
// même type déjà signalé).
// `ctx` : { enseignants (fiches de la section), section (section scolaire),
// annee, auteur, role, compteId, aujourdhui (AAAA-MM-JJ), maintenant (ISO),
// existants (signalements déjà lus) }.
export function nouveauSignalement(saisie = {}, ctx = {}) {
  const {
    enseignants = [], section = "", annee = "", auteur = "", role = "", compteId = "",
    aujourdhui = "", maintenant = "", existants = [],
  } = ctx;
  const ens = enseignants.find((e) => e?._id && e._id === saisie.enseignantId);
  const sectionPaie = sectionPaieDe(section);
  if (!ens || !sectionPaie) return { erreur: "enseignant" };
  const type = texte(saisie.type);
  if (!TYPES_SIGNALABLES.includes(type)) return { erreur: "type" };
  const date = texte(saisie.date);
  if (!DATE_ISO.test(date) || Number.isNaN(Date.parse(`${date}T12:00:00`))) return { erreur: "date" };
  if (aujourdhui && date > aujourdhui) return { erreur: "dateFuture" };
  const motif = texte(saisie.motif);
  if (type === "autre" && !motif) return { erreur: "motif" };

  const fait = {
    date,
    annee,
    section: sectionPaie,
    agentNom: buildTeacherFullName(ens),
    enseignantId: ens._id,
    type,
    ...(type === "absence" ? { duree: saisie.duree === "demi" ? "demi" : "journee" } : {}),
    statut: statutInitial(type),
    motif,
    origine: ORIGINE_CHEF_SECTION,
    sectionScolaire: section,
    signalePar: auteur,
    signaleParRole: role,
    signaleParCompte: compteId || "",
    signaleLe: maintenant,
    saisiPar: auteur,
  };
  if (existants.some((p) => memeFait(p, fait))) return { erreur: "doublon" };
  return { fait };
}
