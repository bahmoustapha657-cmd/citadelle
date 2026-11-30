// GÉNÉRÉ par scripts/partager-edge.mjs depuis src/backend/perimetre-enseignant.js — ne pas modifier ici.
// ── Périmètre d'un enseignant : ses classes, en VRAIS libellés d'élèves ─────
// UNE seule règle pour les trois endroits qui en ont besoin :
//   • le portail enseignant (teacher-portal-supabase.js) : élèves et notes
//     affichés ;
//   • la base : table `enseignant_classes`, lue par la RLS des notes
//     (teacher_can_write_note) et des absences (my_teacher_eleve_ids), tenue
//     à jour côté serveur par l'Edge Function account-manage (action
//     « perimetre », à chaque ouverture du portail et à la création du
//     compte) ;
//   • les scripts (supabase/populate-teacher-classes.mjs).
//
// Incident (La Citadelle, novembre 2026) : la table n'était remplie que par
// le script, lancé à la main. Aucun compte enseignant créé depuis septembre
// n'y figurait : le portail leur montrait leurs élèves, la base refusait
// chaque note et chaque appel, et la saisie disparaissait de l'écran à la
// synchro suivante. Le portail et la base calculaient en plus le périmètre
// chacun à sa façon (le script ignorait la classe confiée sur la fiche de
// classe et les classes du rattachement).
//
// Copié tel quel vers les Edge Functions (npm run partager:edge) : ni
// navigateur, ni import de supabase-js (le client est passé en paramètre).
import { resolveCollection, transformRow } from "./collection-map.js";
import {
  teacherAliases, matchesTeacherAlias, normalizeText, normalizeSection, teacherCollectionSlug,
} from "./teacher-scope.js";

const liste = (valeur) => (Array.isArray(valeur) ? valeur : []);

// Profil applicatif d'une ligne `comptes` (champs utiles au périmètre) : le
// même que celui du navigateur, `extra` compris (classes titulaires, classes
// du rattachement).
export function profilCompte(compte = {}) {
  return {
    ...(compte.extra || {}),
    nom: compte.nom, enseignantNom: compte.enseignant_nom, enseignantId: compte.enseignant_id,
    section: compte.section, sections: compte.sections, matiere: compte.matiere,
  };
}

// Section du portail d'un profil (maternelle comprise ; inconnu = collège).
export const sectionDuProfil = (u = {}) => normalizeSection(u.section || u.sections?.[0] || "college");

// Classes de l'enseignant TELLES QUE SAISIES : emploi du temps, cahier de
// textes, fiche enseignant (classe titulaire), fiche de classe (enseignant
// désigné) et profil du compte (titulaire, rattachement).
export function classesBrutes(u = {}, { emplois = [], enseignements = [], roster = [], classes = [] } = {}) {
  const aliases = teacherAliases(u);
  const fiches = roster.filter((f) =>
    (u.enseignantId && f._id === u.enseignantId)
    || matchesTeacherAlias(`${f.nom || ""} ${f.prenom || ""}`, aliases)
    || matchesTeacherAlias(f.nom, aliases));
  return [...new Set([
    ...emplois.filter((i) => matchesTeacherAlias(i.enseignant, aliases)).map((e) => e.classe),
    ...enseignements.filter((i) => matchesTeacherAlias(i.enseignantNom, aliases)).map((e) => e.classe),
    ...fiches.flatMap((f) => [f.classeTitle, f.classeTitre, f.classe, f.grade]),
    ...classes.filter((c) => u.enseignantId && c.enseignantId === u.enseignantId).map((c) => c.nom),
    u.classeTitre, u.classe, ...liste(u.classesTitulaire), ...liste(u.classesRattachees),
  ].filter(Boolean))];
}

// Une classe est dans le périmètre si elle égale une classe saisie, OU la
// prolonge (titulaire « 4ème Année » → élèves « 4ème Année A/B »).
export function predicatClasse(brutes = []) {
  const normes = [...new Set(brutes.map(normalizeText).filter(Boolean))];
  return (classe) => {
    const c = normalizeText(classe);
    return !!c && normes.some((s) => c === s || c.startsWith(`${s} `));
  };
}

// Classes du périmètre, en libellés réels des élèves : ce que la RLS compare
// (eleves.classe = enseignant_classes.classe, à l'identique).
export function classesDuPerimetre(u = {}, sources = {}) {
  const dansPerimetre = predicatClasse(classesBrutes(u, sources));
  return [...new Set(liste(sources.eleves).map((e) => e.classe).filter(dansPerimetre))];
}

// ── Lecture et écriture (client supabase passé en paramètre) ────────────────

// PostgREST plafonne chaque réponse à 1000 lignes : sans pagination, une
// section de plus de 1000 élèves était tronquée EN SILENCE (classes absentes
// du périmètre). `construire` renvoie une requête neuve à chaque page.
export async function toutesLesLignes(construire) {
  const lignes = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await construire().order("id").range(de, de + 999);
    if (error) throw new Error(error.message);
    lignes.push(...data);
    if (data.length < 1000) break;
  }
  return lignes;
}

// Lecture admin (sans RLS) d'une collection de l'app pour une école.
export async function lireCollection(sb, ecoleId, nom) {
  const m = resolveCollection(nom);
  if (!m) throw new Error(`Collection sans table Supabase : ${nom}`);
  const lignes = await toutesLesLignes(() => {
    const q = sb.from(m.table).select("*").eq("ecole_id", ecoleId);
    return m.section ? q.eq("section", m.section) : q;
  });
  return lignes.map((r) => transformRow(m.table, r));
}

// Périmètre d'un compte, lu dans les collections de SA section. `cache`
// (une Map par école) évite de relire les mêmes collections pour chaque
// compte. Une lecture en échec LÈVE : on n'écrit jamais un périmètre calculé
// sur des données manquantes.
export async function perimetrePourCompte(sb, ecoleId, compte, cache = new Map()) {
  const u = profilCompte(compte);
  const section = sectionDuProfil(u);
  // Compte désactivé par la Direction (départ de l'enseignant) : aucune
  // classe, même si son nom traîne encore dans l'emploi du temps.
  if (compte?.statut && compte.statut !== "Actif") return { section, classes: [] };
  const C = teacherCollectionSlug(section);
  const lire = (nom) => {
    if (!cache.has(nom)) cache.set(nom, lireCollection(sb, ecoleId, nom));
    return cache.get(nom);
  };
  const [emplois, enseignements, roster, classes, eleves] = await Promise.all([
    lire(`classes${C}_emplois`), lire(`ens${C}_enseignements`), lire(`ens${C}`), lire(`classes${C}`), lire(`eleves${C}`),
  ]);
  return { section, classes: classesDuPerimetre(u, { emplois, enseignements, roster, classes, eleves }) };
}

// Met les lignes enseignant_classes d'un compte en accord avec son
// périmètre. Ajoute D'ABORD, retire ENSUITE : une note envoyée pendant la
// mise à jour n'est jamais refusée pour une classe qui reste au périmètre
// (l'ancienne version effaçait tout puis réécrivait). `user_id` y est
// dupliqué pour le flux PowerSync teacher_notes (powersync-scope.sql).
export async function ecrirePerimetre(sb, ecoleId, compte, { section, classes }) {
  const { data: actuelles, error: eLecture } = await sb.from("enseignant_classes")
    .select("section, classe, user_id").eq("compte_id", compte.id);
  if (eLecture) throw new Error(`enseignant_classes (lecture) : ${eLecture.message}`);
  const cle = (s, c) => `${s}|${c}`;
  const voulues = new Set(classes.map((c) => cle(section, c)));
  const aJour = new Set((actuelles || [])
    .filter((r) => r.user_id === compte.user_id).map((r) => cle(r.section, r.classe)));
  const ajouts = classes.filter((c) => !aJour.has(cle(section, c)));
  const retraits = (actuelles || []).filter((r) => !voulues.has(cle(r.section, r.classe)));

  if (ajouts.length) {
    const { error } = await sb.from("enseignant_classes").upsert(ajouts.map((classe) => ({
      compte_id: compte.id, ecole_id: ecoleId, section, classe, user_id: compte.user_id,
    })), { onConflict: "compte_id,section,classe" });
    // i18n-ignore — erreur interne (Edge Function, scripts), jamais affichée
    if (error) throw new Error(`enseignant_classes (écriture) : ${error.message}`);
  }
  for (const r of retraits) {
    const { error } = await sb.from("enseignant_classes").delete()
      .eq("compte_id", compte.id).eq("section", r.section).eq("classe", r.classe);
    if (error) throw new Error(`enseignant_classes (retrait) : ${error.message}`);
  }
  return { classes: classes.length, ajouts: ajouts.length, retraits: retraits.length };
}
