// ── Portail enseignant via Supabase ─────────────────────────────────────────
// Remplace l'API serveur /teacher-portal. Réutilise l'adaptateur de collections
// (chargerCollection / ajouter / modifier / supprimer) puis applique le même
// filtrage de PÉRIMÈTRE que le handler (classes du prof → élèves → notes).
//
// Sécurité : le périmètre fin est IMPOSÉ par la RLS (supabase/historique/teacher-security.sql) :
// un enseignant n'écrit notes/absences que pour les élèves de SES classes (table
// enseignant_classes, tenue à jour par l'Edge Function account-manage avec la
// règle de perimetre-enseignant.js) et, au secondaire, dans SA matière
// (teacher_can_write_note). Le filtrage ci-dessous ne sert donc qu'à
// l'AFFICHAGE ; une écriture hors périmètre est rejetée par Postgres.
import { chargerCollection, ajouterDoc, ajouterDocs, upsertDocs, modifierDoc, supprimerDoc } from "./data-supabase";
import {
  teacherAliases, teacherSalaryAliases, matchesTeacherAlias, noteBelongsToTeacherScope, normalizeText,
  normalizeSection, teacherCollectionSlug, isTitulaireSection,
} from "./teacher-scope";
import { classesBrutes, predicatClasse } from "./perimetre-enseignant";
import { rafraichirPerimetre } from "./perimetre-supabase";
import { matieresEvaluees, matieresNotablesPar, sansNumero } from "../matiere-nature";
import { enrichirAbsences } from "../absences-eleves";
import { classesAPreparer } from "../propositions-edt";

let ctx = null; // contexte enseignant courant (rempli au fetch, utilisé aux écritures)

// ── Fiches de paie : lues sur le SERVEUR ────────────────────────────────────
// Le miroir PowerSync d'un enseignant n'a pas de `salaires` (seul le bucket
// compta_data les livre) ; la RLS, elle, lui accorde SES fiches
// (supabase/historique/salaires-enseignant.sql). Gardées pour la session une fois lues :
// chargerPortail() se relance après chaque note enregistrée, et une fiche de
// paie ne change qu'une fois par mois. Un échec (hors ligne) n'est pas gardé :
// le chargement suivant retente. Attente bornée : sur un réseau qui ne répond
// plus, le portail — lu localement — ne reste pas suspendu aux salaires.
// Année : comme les notes, seules les fiches de l'année officielle de l'école
// (l'enseignant voyait encore toutes ses fiches de l'année close).
export const DELAI_SALAIRES_MS = 8000;
let salairesSession = null; // { cle, items }

async function lireSalaires(code, cle, annee = "") {
  if (salairesSession?.cle === cle) return salairesSession;
  const lecture = chargerCollection(code, "salaires", annee ? { reseau: true, annee } : { reseau: true })
    .catch((e) => ({ items: [], erreur: e?.message || String(e) }))
    .then((r) => {
      if (!r.erreur) salairesSession = { cle, items: r.items };
      return r;
    });
  let minuterie;
  const delai = new Promise((resoudre) => {
    minuterie = setTimeout(() => resoudre({ items: [], erreur: "Délai dépassé." }), DELAI_SALAIRES_MS);
  });
  try {
    return await Promise.race([lecture, delai]);
  } finally {
    clearTimeout(minuterie);
  }
}

// `annee` : année scolaire OFFICIELLE de l'école. Les notes se lisent dans
// cette année seulement, comme dans le module École : sans ce filtre, le
// portail montrait les notes de l'année close comme celles de l'année en
// cours, et la grille pré-remplie avec elles les aurait réécrites.
export async function fetchTeacherPortal(utilisateur, { annee = "" } = {}) {
  const code = utilisateur.schoolId;
  const section = normalizeSection(utilisateur.section || utilisateur.sections?.[0] || "college");
  const C = teacherCollectionSlug(section);
  const aliases = teacherAliases(utilisateur);
  ctx = {
    code, section, C, matiere: utilisateur.matiere || "",
    // Recalculées plus bas, mais gardées d'ici là : une saisie enregistrée
    // pendant une relecture (synchro) ne retombe pas sur la seule matière
    // du profil.
    matieresNotables: ctx?.code === code ? (ctx.matieresNotables || []) : [],
    // Auteur des notes (le handler serveur les posait ; indispensable pour
    // tracer qui a saisi quoi côté École).
    enseignantId: utilisateur.enseignantId || null,
    enseignantNom: utilisateur.enseignantNom || utilisateur.nom || "",
  };

  // Périmètre d'écriture côté serveur (enseignant_classes) remis d'accord
  // avec l'emploi du temps et les fiches du moment : sans attendre, et au
  // plus une fois par quart d'heure (perimetre-supabase.js). Hors ligne, le
  // connecteur le redemande avant d'abandonner une note refusée.
  rafraichirPerimetre().catch(() => {});

  // Lancée d'abord (réseau), attendue en dernier : les lectures locales
  // avancent pendant ce temps.
  const salairesLus = lireSalaires(code, `${code}|${utilisateur.uid || utilisateur.login || ""}|${annee}`, annee);
  const lire = async (nom) => (await chargerCollection(code, nom)).items;
  const [emploisAll, ensAll, classesAll, matieresAll, rosterAll] = await Promise.all([
    lire(`classes${C}_emplois`), lire(`ens${C}_enseignements`),
    lire(`classes${C}`), lire(`classes${C}_matieres`), lire(`ens${C}`),
  ]);

  const emplois = emploisAll.filter((i) => matchesTeacherAlias(i.enseignant, aliases));
  const enseignements = ensAll.filter((i) => matchesTeacherAlias(i.enseignantNom, aliases));

  // Classes du périmètre : emploi du temps, cahier de textes, fiche titulaire
  // (essentielle en maternelle et au primaire), fiche de classe, rattachement.
  // MÊME règle que celle qui écrit enseignant_classes côté serveur
  // (perimetre-enseignant.js) : le portail ne montre jamais un élève dont la
  // base refuserait la note. Un élève est dans le périmètre si sa classe égale
  // une classe saisie, OU la prolonge (« 4ème Année » → « 4ème Année A/B »).
  const classeDansPerimetre = predicatClasse(classesBrutes(utilisateur, {
    emplois: emploisAll, enseignements: ensAll, roster: rosterAll, classes: classesAll,
  }));

  const elevesAll = await lire(`eleves${C}`);
  const eleves = elevesAll.filter((e) => classeDansPerimetre(e.classe));
  const studentIds = new Set(eleves.map((e) => String(e._id)));
  const studentNames = new Set(eleves.map((e) => normalizeText(`${e.prenom || ""} ${e.nom || ""}`)));
  const teacherClasses = new Set(eleves.map((e) => String(e.classe || "").trim()).filter(Boolean));

  const matieresClasses = matieresAll.filter((m) =>
    !Array.isArray(m.classes) || m.classes.length === 0
      ? true
      : m.classes.some((c) => classeDansPerimetre(c)));
  // Matières que l'enseignant NOTE (jamais les rubriques « enseignées
  // seulement ») : en maternelle et au primaire, toutes celles de ses
  // classes ; au secondaire, SA matière et celles qui lui sont rattachées
  // (Français → Dictée et Questions, Rédaction) — mêmes règles que
  // teacher_can_write_note (supabase/historique/matieres-rattachement.sql).
  const matieres = isTitulaireSection(section)
    ? matieresEvaluees(matieresClasses)
    : matieresNotablesPar(matieresClasses, utilisateur.matiere);
  ctx.matieresNotables = matieres.map((m) => m.nom);

  const [notesAll, absAll] = await Promise.all([
    chargerCollection(code, `notes${C}`, annee ? { annee } : {}).then((r) => r.items),
    lire(`eleves${C}_absences`),
  ]);
  // Sa matière reste dans le périmètre même devenue rubrique : ses notes
  // déjà saisies restent visibles.
  const matieresPerimetre = [utilisateur.matiere || "", ...ctx.matieresNotables];
  const notes = notesAll.filter((n) =>
    noteBelongsToTeacherScope(n, studentIds, matieresPerimetre, studentNames, section, teacherClasses));
  // Nom et classe affichés lus sur la fiche : la table n'a que eleve_id.
  const incidents = enrichirAbsences(
    absAll.filter((i) => studentIds.has(String(i.eleveId || "").trim())), eleves);
  // La RLS ne renvoie déjà que les fiches de l'enseignant ; le filtre reste
  // pour ne jamais afficher celles d'un autre si le compte en lisait plus.
  const aliasesPaie = teacherSalaryAliases(utilisateur, rosterAll);
  const lecturePaie = await salairesLus;
  const salaires = lecturePaie.items.filter((s) => matchesTeacherAlias(s.nom, aliasesPaie));
  // Échec de lecture (hors ligne, délai) ≠ aucune fiche : l'onglet le dit.
  const salairesIndisponibles = Boolean(lecturePaie.erreur);

  // Maternelle et primaire : les classes dont il est titulaire, avec de quoi
  // préparer leur emploi du temps (heures des intervenants comprises).
  const edtClasses = classesAPreparer({
    compte: utilisateur, section, classes: classesAll, ens: rosterAll, emplois: emploisAll, matieres: matieresAll,
  });

  return { section, matieres, emplois, edtClasses, eleves, notes, enseignements, salaires, salairesIndisponibles, incidents };
}

// ── Écriture des notes (réutilise les écritures de l'adaptateur) ───────────
function notesColl() {
  if (!ctx) throw new Error("Contexte enseignant absent — rechargez le portail.");
  return `notes${ctx.C}`;
}
// Maternelle et primaire : matière saisie (titulaire multi-matières).
// Secondaire : la matière choisie si l'enseignant peut la noter (la sienne ou
// une matière rattachée), sinon celle de son profil — sous le nom de la
// VRAIE matière quand le profil est numéroté (« Mathématiques 1 » →
// « Mathématiques ») : une note rangée sous « Mathématiques 1 » n'apparaît
// sur aucun bulletin.
function matiereEffective(matiere) {
  if (isTitulaireSection(ctx?.section)) return matiere || "";
  const notables = ctx?.matieresNotables || [];
  if (matiere && notables.includes(matiere)) return matiere;
  return matiereDuProfil() || matiere || "";
}

// Matière du profil sous le nom de la VRAIE matière (« Français 1 » →
// « Français ») : ce que portent ses notes et ses signalements.
function matiereDuProfil() {
  const notables = ctx?.matieresNotables || [];
  const reelle = notables.find((nom) => normalizeText(nom) === normalizeText(sansNumero(ctx?.matiere)));
  return reelle || ctx?.matiere || "";
}

// Payload complet d'une note (auteur inclus, comme le handler serveur).
// `mois` absent (saisie mise en file hors ligne avant l'ajout des mois) : la
// colonne n'est pas écrite, une note existante garde le sien.
function noteItem({ eleveId, type, periode, mois, note, matiere, annee }) {
  return {
    eleveId, type, periode, note: Number(note),
    ...(mois === undefined ? {} : { mois: mois || null }),
    matiere: matiereEffective(matiere), annee: annee || "",
    enseignantId: ctx?.enseignantId || null,
    enseignantNom: ctx?.enseignantNom || "",
  };
}

export async function saveNote({ noteId, eleveId, type, periode, mois, note, matiere, annee }) {
  const item = noteItem({ eleveId, type, periode, mois, note, matiere, annee });
  if (noteId) await modifierDoc(ctx.code, notesColl(), { _id: noteId, ...item });
  else await ajouterDoc(ctx.code, notesColl(), item);
  return { ok: true, data: { ok: true } };
}

// Enregistrement par LOT (grille) : 2 requêtes max (insert groupé des
// créations + upsert groupé des mises à jour) au lieu de N écritures
// séquentielles. Renvoie { saved, failed, notes } comme le handler serveur,
// pour que le portail fusionne l'état local sans rechargement complet.
export async function saveNotes(notes) {
  const coll = notesColl();
  const creations = notes.filter((n) => !n.noteId).map(noteItem);
  const majs = notes.filter((n) => n.noteId).map((n) => ({ _id: n.noteId, ...noteItem(n) }));

  const savedNotes = [];
  let failed = 0;
  const erreurs = [];
  const tenter = async (fn, items) => {
    if (!items.length) return;
    try {
      savedNotes.push(...await fn(ctx.code, coll, items));
    } catch (e) {
      failed += items.length;
      erreurs.push(e.message);
    }
  };
  await Promise.all([tenter(ajouterDocs, creations), tenter(upsertDocs, majs)]);

  if (savedNotes.length === 0 && failed > 0) {
    // Échec réseau (aucune réponse serveur) → on RELÈVE pour que l'appelant
    // mette la saisie en file hors-ligne (voir enregistrerGrille). Un rejet
    // serveur (RLS, validation) renvoie ok:false, sans mise en file.
    const reseau = /failed to fetch|networkerror|network request failed|load failed|fetch failed/i;
    if (erreurs.every((m) => reseau.test(m || ""))) throw new Error(erreurs[0]);
    return { ok: false, data: { error: erreurs[0] || "Enregistrement impossible." } };
  }
  return { ok: true, data: { ok: true, saved: savedNotes.length, failed, notes: savedNotes } };
}

export async function deleteNote(noteId) {
  await supprimerDoc(ctx.code, notesColl(), noteId);
  return { ok: true, data: { ok: true } };
}

// ── Incidents / absences (table `absences`) ────────────────────────────────
function absencesColl() {
  if (!ctx) throw new Error("Contexte enseignant absent — rechargez le portail.");
  return `eleves${ctx.C}_absences`;
}

export async function saveIncident({ incidentId, eleveId, type, date, justifie, motif }) {
  const item = {
    eleveId, type, date, justifie: justifie || "Non", motif: motif || "",
    // Auteur du signalement (le handler serveur les posait) : trace côté École
    // et prérequis pour restreindre un jour update/delete aux SIENS.
    matiere: matiereDuProfil(),
    signaledByEnseignantId: ctx?.enseignantId || null,
    signaledByEnseignantNom: ctx?.enseignantNom || "",
  };
  if (incidentId) await modifierDoc(ctx.code, absencesColl(), { _id: incidentId, ...item });
  else await ajouterDoc(ctx.code, absencesColl(), item);
  return { ok: true };
}

// Appel d'une classe : toutes les écritures d'un coup (plan de appel-logic.js).
// Les créations partent en UNE requête ; un absent ↔ retard garde le motif et
// le justificatif déjà saisis.
// `seance` (secondaire) : le cours appelé — chaque absence créée porte son
// heure et sa matière ; sans séance, l'absence vaut pour la journée.
// `motif` : motif d'un renvoi (facultatif).
export async function saveAppel({ date, seance = null, creations = [], modifications = [], suppressions = [] }) {
  const coll = absencesColl();
  const cours = seance ? { heureDebut: seance.heureDebut, heureFin: seance.heureFin } : {};
  // « Autre heure » porte la matière du profil : sous son vrai nom.
  const matiereCours = seance?.matiere && seance.matiere !== ctx?.matiere ? seance.matiere : matiereDuProfil();
  const auteur = {
    matiere: matiereCours,
    signaledByEnseignantId: ctx?.enseignantId || null,
    signaledByEnseignantNom: ctx?.enseignantNom || "",
  };
  await ajouterDocs(ctx.code, coll, creations.map(({ eleveId, type, motif }) => ({
    eleveId, type, date, justifie: "Non", motif: motif || "", ...auteur, ...cours,
  })));
  for (const { incident, type, motif } of modifications) {
    await modifierDoc(ctx.code, coll, {
      _id: incident._id, eleveId: incident.eleveId, type, date: incident.date || date,
      justifie: incident.justifie || "Non", motif: motif || incident.motif || "", ...auteur,
    });
  }
  for (const id of suppressions) await supprimerDoc(ctx.code, coll, id);
  return { ok: true };
}

export async function deleteIncident(incidentId) {
  await supprimerDoc(ctx.code, absencesColl(), incidentId);
  return { ok: true };
}
