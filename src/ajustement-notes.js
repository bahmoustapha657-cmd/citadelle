// ── Ajuster la classe, repêcher : calcul pur, sans réseau ──────────────────
// Après la saisie des enseignants, le chef de section revoit les notes d'une
// classe d'un seul coup (demande du 2026-12-29) :
//   • ajuster la classe : +1 ou −1 à chaque note, une matière ou toutes ;
//   • repêcher : monter à la moyenne visée les seuls élèves qu'il choisit.
//
// L'écart se compte toujours depuis la note de l'ENSEIGNANT (noteOrigine
// quand la note est déjà ajustée) et ne dépasse jamais le plafond de la
// Direction, même en ajustant plusieurs fois. La base revérifie tout
// (ajuster_notes, migration 20261229183709) : ce module sert l'aperçu.
import { getGeneralAverage } from "./note-utils.js";
import { indexerNotesParEleve, notesDeLEleve } from "./note-index.js";
import { estSorti } from "./constants.js";
import { creerMatieresComptees } from "./reports/bulletins/bulletin-helpers.js";

export const baremeSection = (section = "") => (section === "primaire" || section === "prescolaire" ? 10 : 20);
const groupe = (section) => (baremeSection(section) === 10 ? "primaire" : "secondaire");

// Réglage de la Direction (Paramètres → Évaluations, extra.ajustementNotes).
// Même lecture que ajustement_notes_plafond en base. 0 = outil fermé.
export const PLAFONDS_DEFAUT = { secondaire: 2, primaire: 1 };
export const PLAFONDS_MAX = { secondaire: 10, primaire: 5 };
export function lirePlafonds(schoolInfo = {}) {
  const regle = schoolInfo?.ajustementNotes || {};
  const lire = (cle) => {
    const v = regle[cle];
    return /^\d{1,2}(\.\d{1,2})?$/.test(String(v ?? "")) ? Math.min(Number(v), PLAFONDS_MAX[cle]) : PLAFONDS_DEFAUT[cle];
  };
  return { secondaire: lire("secondaire"), primaire: lire("primaire") };
}
export const plafondAjustement = (schoolInfo, section) => lirePlafonds(schoolInfo)[groupe(section)];

// Au centième. L'epsilon rattrape 1.005 → 1.00499… des nombres flottants.
export const arrondi = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

// Saisie d'un nombre : « 0,5 » comme « 0.5 » ; vide ou illisible → null.
export function lireNombre(saisie) {
  const s = String(saisie ?? "").trim().replace(",", ".");
  return /^-?\d+(\.\d+)?$/.test(s) ? Number(s) : null;
}

export const estAjustee = (note) => note?.noteOrigine !== null && note?.noteOrigine !== undefined;
const origine = (note) => (estAjustee(note) ? Number(note.noteOrigine) : Number(note.note));

// Note après ajout de `points` : dans le barème et sous le plafond. Si la
// Direction a baissé le plafond depuis un premier ajustement, la note peut
// déjà le dépasser : ajouter des points ne la fait jamais descendre, en
// retirer ne la fait jamais monter.
export function noteAjustee(note, points, { bareme, plafond }) {
  const base = origine(note);
  const avant = Number(note.note);
  const apres = arrondi(Math.min(bareme, base + plafond, Math.max(0, base - plafond, avant + points)));
  return (points >= 0 && apres < avant) || (points <= 0 && apres > avant) ? avant : apres;
}

// Moyennes d'une classe sur une période, comme au bulletin : seules les
// matières notées dans la classe comptent. Un élève sans aucune note n'est pas
// évalué. `eleves` : ceux de la classe ; `notes` : celles de la période.
function moyennes({ eleves, matieresComptees, classe, section }, notesParEleve) {
  const parEleve = new Map();
  for (const e of eleves) {
    const notesE = notesDeLEleve(notesParEleve, e._id);
    parEleve.set(e._id, notesE.length ? getGeneralAverage(notesE, matieresComptees, classe, section) : null);
  }
  return parEleve;
}

// Contexte partagé par les deux outils. `eleves` : toute la classe, partis
// compris — leurs notes disent aussi quelles matières ont été évaluées, comme
// au bulletin —, mais seuls les présents sont ajustés. `notes` : lues sur le
// serveur, pour la classe et la période ; celles d'une matière qui ne compte
// pas au bulletin (supprimée, enseignée seulement) sont laissées.
export function preparerClasse({ eleves: tous = [], notes = [], matieresForClasse, classe, section }) {
  const matieresComptees = creerMatieresComptees({ eleves: tous, notes, matieresForClasse })(classe);
  const noms = new Set(matieresComptees.map((m) => m.nom));
  const eleves = tous.filter((e) => !estSorti(e));
  const ids = new Set(eleves.map((e) => e._id));
  const utiles = notes.filter((n) => ids.has(n.eleveId) && noms.has(n.matiere) && Number.isFinite(Number(n.note)));
  const contexte = { eleves, matieresComptees, classe, section, bareme: baremeSection(section), notes: utiles };
  return { ...contexte, moyennes: moyennes(contexte, indexerNotesParEleve(utiles)) };
}

const EPS = 1e-9;
const moyenneDe = (valeurs) => (valeurs.length ? valeurs.reduce((s, v) => s + v, 0) / valeurs.length : null);

// Avant / après d'une liste de lignes { id, avant, apres }. `seuil` : la
// moyenne (10 sur 20, 5 sur 10).
export function bilanAjustement(contexte, lignes) {
  const apresDe = new Map(lignes.map((l) => [l.id, l.apres]));
  const notes = contexte.notes.map((n) => (apresDe.has(n._id) ? { ...n, note: apresDe.get(n._id) } : n));
  const apres = moyennes(contexte, indexerNotesParEleve(notes));
  const seuil = contexte.bareme / 2;
  const eleves = contexte.eleves
    .filter((e) => contexte.moyennes.get(e._id) != null)
    .map((e) => {
      const avant = contexte.moyennes.get(e._id);
      const ensuite = apres.get(e._id);
      return {
        eleve: e, avant, apres: ensuite,
        passe: avant + EPS < seuil && ensuite + EPS >= seuil,
        descend: avant + EPS >= seuil && ensuite + EPS < seuil,
      };
    });
  const admis = (cle) => eleves.filter((x) => x[cle] + EPS >= seuil).length;
  return {
    seuil, eleves, evalues: eleves.length,
    classeAvant: moyenneDe(eleves.map((x) => x.avant)), classeApres: moyenneDe(eleves.map((x) => x.apres)),
    admisAvant: admis("avant"), admisApres: admis("apres"),
    passent: eleves.filter((x) => x.passe).length, descendent: eleves.filter((x) => x.descend).length,
  };
}

// ── Ajuster toute la classe ────────────────────────────────────────────────
// `matiere` et `type` vides = tout. `deja` : reprendre aussi les notes déjà
// ajustées ; sinon elles sont laissées, pour qu'un second passage (notes
// arrivées en retard) ne donne pas deux fois le point.
export function ajusterClasse(contexte, { points, plafond, matiere = "", type = "", deja = false, memeType = (a, b) => a === b }) {
  const visees = contexte.notes.filter((n) => (!matiere || n.matiere === matiere) && (!type || memeType(n.type, type)));
  const dejaAjustees = visees.filter(estAjustee).length;
  const lignes = [];
  let bloquees = 0;
  let limitees = 0;
  for (const n of visees) {
    if (!deja && estAjustee(n)) continue;
    const avant = Number(n.note);
    const apres = noteAjustee(n, points, { bareme: contexte.bareme, plafond });
    if (apres === avant) { bloquees += 1; continue; }
    if (Math.abs(apres - arrondi(avant + points)) > EPS) limitees += 1;
    lignes.push({ id: n._id, eleveId: n.eleveId, avant, apres });
  }
  return { lignes, dejaAjustees, bloquees, limitees, bilan: bilanAjustement(contexte, lignes) };
}

// ── Repêcher ───────────────────────────────────────────────────────────────
// Le plus petit nombre de points, le même sur chaque note de l'élève, qui le
// porte à la moyenne visée — au centième, pour qu'il s'arrête à 10,00 et ne
// passe pas devant un camarade qui a 10,10 sans aide. Null si le plafond ou le
// barème ne le permettent pas (`atteignable` dit jusqu'où il monterait).
export function pointsPourAtteindre(contexte, eleve, { cible, plafond }) {
  const notesE = contexte.notes.filter((n) => n.eleveId === eleve._id);
  const avec = (centiemes) => notesE.map((n) => ({
    ...n, note: noteAjustee(n, centiemes / 100, { bareme: contexte.bareme, plafond }),
  }));
  const moyenne = (centiemes) => getGeneralAverage(avec(centiemes), contexte.matieresComptees, contexte.classe, contexte.section);
  // Une note déjà baissée peut remonter de deux fois le plafond.
  let haut = Math.round(plafond * 200);
  const maximum = notesE.length ? moyenne(haut) : null;
  if (maximum == null || maximum + EPS < cible) return { points: null, atteignable: maximum, lignes: [] };
  let bas = 0;
  while (haut - bas > 1) {
    const milieu = Math.floor((bas + haut) / 2);
    if (moyenne(milieu) + EPS >= cible) haut = milieu; else bas = milieu;
  }
  const lignes = avec(haut)
    .map((n, i) => ({ id: n._id, eleveId: eleve._id, avant: Number(notesE[i].note), apres: n.note }))
    .filter((l) => l.apres !== l.avant);
  return { points: haut / 100, apres: moyenne(haut), atteignable: maximum, lignes };
}

// Élèves dont la moyenne est dans la zone [bas, cible[, les plus proches de la
// cible d'abord, avec ce qu'il faut pour les y porter.
export function candidatsRepechage(contexte, { bas, cible, plafond }) {
  return contexte.eleves
    .map((eleve) => ({ eleve, moyenne: contexte.moyennes.get(eleve._id) }))
    .filter(({ moyenne }) => moyenne != null && moyenne + EPS >= bas && moyenne + EPS < cible)
    .sort((a, b) => b.moyenne - a.moyenne)
    .map((c) => ({ ...c, ...pointsPourAtteindre(contexte, c.eleve, { cible, plafond }) }));
}

// Zone proposée à l'ouverture : un point sous la moyenne sur 20 (9 à 10), un
// demi-point sur 10 (4,5 à 5).
export const zoneParDefaut = (section) => {
  const cible = baremeSection(section) / 2;
  return { bas: cible - cible / 10, cible };
};

// Ce que la base garde avec l'ajustement : moyennes de la classe, et des seuls
// élèves dont les notes changent.
export function resumeAjustement(bilan, lignes) {
  const touches = new Set(lignes.map((l) => l.eleveId));
  const deux = (v) => (v == null ? null : arrondi(v));
  return {
    evalues: bilan.evalues, classeAvant: deux(bilan.classeAvant), classeApres: deux(bilan.classeApres),
    admisAvant: bilan.admisAvant, admisApres: bilan.admisApres,
    eleves: bilan.eleves.filter((x) => touches.has(x.eleve._id))
      .map((x) => ({ id: x.eleve._id, avant: deux(x.avant), apres: deux(x.apres) })),
  };
}

// Ligne de ajustements_notes → objet de l'écran.
export const ajustementDeLigne = (r) => ({
  _id: r.id, section: r.section, classe: r.classe, annee: r.annee, periode: r.periode, genre: r.genre,
  points: r.points == null ? null : Number(r.points), cible: r.cible == null ? null : Number(r.cible),
  matiere: r.matiere || "", type: r.type_note || "", motif: r.motif, auteur: r.auteur_nom || "",
  nbNotes: r.nb_notes || 0, nbEleves: r.nb_eleves || 0, resume: r.resume || {},
  annuleLe: r.annule_le || null, annulePar: r.annule_par || "", createdAt: r.created_at,
});
