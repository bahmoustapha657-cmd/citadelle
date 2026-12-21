// Accès aux données du rangement des notes et des appréciations — Supabase,
// via l'adaptateur. La logique (qu'est-ce qu'une orpheline, où elle va,
// quelles écritures) vit dans migration-periodes-utils.js ; ce fichier ne
// porte que lectures et écritures.
import {
  chargerCollection, fusionnerDocs, modifierDocsParFiltre,
} from "../../backend/data-supabase";
import {
  GROUPES_PERIODICITE, bilanMigration, cleLot, detecterPeriodesOrphelines, planifierAppreciations, planifierMigration,
  reunirOrphelines,
} from "./migration-periodes-utils";

// Lit les collections `cle` (collections / collectionsAppreciations) des
// groupes visés. Une lecture en échec n'est pas « rien à ranger » : l'annoncer
// ainsi ferait croire à la direction que tout est en ordre.
async function lireGroupes(schoolId, groupes, cle, options) {
  const cibles = GROUPES_PERIODICITE.filter((g) => groupes.includes(g.groupe));
  const lectures = await Promise.all(cibles.flatMap((g) => (
    g[cle].map((nom) => chargerCollection(schoolId, nom, options(g.groupe)))
  )));
  const echec = lectures.find((r) => r.erreur || r.unsupported);
  if (echec) throw new Error(echec.erreur || "Notes indisponibles.");
  return lectures.flatMap((r) => r.items);
}

// Notes et appréciations des `groupes` HORS des périodes valides
// (`saufPeriodes`, appliqué par PostgREST en ligne comme par le miroir
// PowerSync) : rien à ranger = lectures vides. L'année en cours seulement, ou
// toutes avec `toutesAnnees` (pour savoir quelles années passées figer à
// l'ancienne périodicité).
// Renvoie { orphelines (de `anneeCourante`), annees (toutes celles vues) }.
export async function analyserRangement(schoolId, { groupes, periodes, anneeCourante, toutesAnnees = false }) {
  const options = (groupe) => ({
    saufPeriodes: periodes[groupe],
    ...(toutesAnnees ? {} : { annee: anneeCourante }),
  });
  const [notes, appreciations] = await Promise.all([
    lireGroupes(schoolId, groupes, "collections", options),
    lireGroupes(schoolId, groupes, "collectionsAppreciations", options),
  ]);
  const ecrites = appreciations.filter((a) => String(a.texte || "").trim());
  const deLAnnee = (lignes) => lignes.filter((l) => l.annee === anneeCourante);
  return {
    orphelines: reunirOrphelines(
      detecterPeriodesOrphelines(deLAnnee(notes), periodes),
      detecterPeriodesOrphelines(deLAnnee(ecrites), periodes),
    ),
    annees: [...new Set([...notes, ...ecrites].map((l) => l.annee).filter(Boolean))],
  };
}

// Exécute `fn` sur `items` par lots de `taille` : des centaines de fusions
// d'appréciations (trois mois dans chaque trimestre) ne partent pas toutes
// d'un coup vers le serveur.
async function parLots(items, taille, fn) {
  const resultats = [];
  for (let i = 0; i < items.length; i += taille) {
    resultats.push(...await Promise.allSettled(items.slice(i, i + taille).map(fn)));
  }
  return resultats;
}

const motif = (e) => e?.message || String(e);

// Appréciations de `annee` : fusions d'abord, puis les déplacements en lot.
// Une fusion écrit le texte réuni AVANT de supprimer les autres lignes
// (fusionnerDocs) : une coupure en route laisse une ligne en trop, jamais un
// texte perdu, et le rangement repris la reconnaît (texteFusionne). Le lot
// d'une ancienne période dont une fusion a échoué n'est pas lancé : il y
// emmènerait l'appréciation non fusionnée, en doublon.
// Toutes les sections sont lues, même celles qu'on ne range pas : l'unicité en
// base (élève + période + année) ne connaît pas la section.
// Renvoie { faites, nonTraitees, erreurs }.
async function rangerAppreciations(schoolId, mapping, periodes, annee, formater) {
  const bilan = { faites: 0, nonTraitees: 0, erreurs: [] };
  let appreciations;
  try {
    const groupes = GROUPES_PERIODICITE.map((g) => g.groupe);
    appreciations = await lireGroupes(schoolId, groupes, "collectionsAppreciations", () => ({ annee }));
  } catch (e) {
    bilan.erreurs.push(motif(e));
    return bilan;
  }
  const { fusions, deplacements } = planifierAppreciations(appreciations, mapping, periodes, annee, formater);

  const echecs = new Set();
  const issuesFusions = await parLots(fusions, 10, (f) => (
    fusionnerDocs(schoolId, f.collection, { id: f.id, champs: { periode: f.cible, texte: f.texte }, supprimer: f.supprimer })
  ));
  issuesFusions.forEach((r, i) => {
    const f = fusions[i];
    if (r.status === "fulfilled") { bilan.faites += f.ecrites; return; }
    bilan.erreurs.push(`${f.collection} ${f.periode} → ${f.cible} : ${motif(r.reason)}`);
    // Tous les lots de l'élève : on ne sait pas quelle écriture a cédé.
    for (const lot of f.lots) echecs.add(lot);
  });

  const permis = deplacements.filter((d) => !echecs.has(cleLot(d)));
  const issues = await Promise.allSettled(permis.map((d) => (
    modifierDocsParFiltre(schoolId, d.collection, { periode: d.periode, annee: d.annee }, { periode: d.cible })
  )));
  issues.forEach((r, i) => {
    const d = permis[i];
    if (r.status === "fulfilled") {
      bilan.faites += Math.min(r.value, d.ecrites);
      bilan.nonTraitees += Math.max(0, d.attendu - r.value);
    } else {
      bilan.erreurs.push(`${d.collection} ${d.periode} → ${d.cible} : ${motif(r.reason)}`);
    }
  });
  return bilan;
}

// Applique les choix validés, pour `annee` seulement. Notes : UNE écriture par
// (collection, période) au lieu d'une par note — une requête PostgREST, ou une
// instruction SQL sur le miroir PowerSync, qui remonte ensuite les lignes à
// Supabase à son rythme. Les écritures partent ensemble : elles visent des
// lignes disjointes, une période orpheline n'étant jamais la destination
// d'une autre. Puis les appréciations, mêmes choix (cf. rangerAppreciations).
// `formater(periode, texte)` : libellé d'un texte dans une appréciation réunie.
// Renvoie le bilan réel { totalMaj, appreciationsMaj, nonTraitees, erreurs }.
export async function appliquerMapping(schoolId, orphelines, mapping, periodes, annee, formater) {
  const operations = planifierMigration(orphelines, mapping, periodes, annee);
  const issues = await Promise.all(operations.map((op) => Promise.allSettled(op.collections.map((nom) => (
    modifierDocsParFiltre(schoolId, nom, { periode: op.periode, annee: op.annee }, { periode: op.cible })
  )))));
  const notes = bilanMigration(operations, issues);
  const appreciations = operations.length
    ? await rangerAppreciations(schoolId, mapping, periodes, annee, formater)
    : { faites: 0, nonTraitees: 0, erreurs: [] };
  return {
    totalMaj: notes.totalMaj,
    appreciationsMaj: appreciations.faites,
    nonTraitees: notes.nonTraitees + appreciations.nonTraitees,
    erreurs: [...notes.erreurs, ...appreciations.erreurs],
  };
}
