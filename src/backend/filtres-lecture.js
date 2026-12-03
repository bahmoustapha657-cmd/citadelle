// ── Filtres de tranche d'une lecture de collection ──────────────────────────
// chargerCollection ne lit qu'une TRANCHE d'une table : une école, parfois une
// section, une année, une période. Ce module fixe ces règles pour les DEUX
// chemins de lecture de data-supabase.js :
//   • en ligne   : requête PostgREST ;
//   • hors ligne : SELECT sur le miroir SQLite de PowerSync (local-data.js).
// PowerSync est actif en production : c'est le chemin hors ligne qui sert
// TOUTES les tables couvertes. Tenues à la main de chaque côté, les deux
// versions avaient divergé — période ignorée hors ligne (le chargement des
// notes en deux temps ramenait chaque note deux fois), appréciations et
// salaires jamais filtrés par année.
//
// Pur (aucun import) : testable sous Node.

// Tables filtrables par année (colonne `annee`).
export const ANNEE_TABLES = new Set([
  "notes", "recettes", "depenses", "versements", "bons", "paiements", "salaires", "appreciations", "presences",
]);

// Tables portant une colonne `periode` (T1/S1/M1…), filtrable au chargement.
export const PERIODE_TABLES = new Set(["notes", "appreciations"]);

// Tables dont le miroir ne garde que l'année scolaire EN COURS de l'école
// (ecoles.extra.anneeScolaire ; flux staff_notes et teacher_notes de
// supabase/powersync-sync-rules.yaml). Les notes des années closes
// pesaient près de 4 Mo sur les 7,7 Mo du téléchargement complet d'un
// appareil de direction (mesure du 2026-12-03), envoyés à chaque nouvel
// appareil, nouveau compte, redéploiement des règles — et décomptés du
// forfait PowerSync. Elles se lisent désormais sur le serveur.
export const TABLES_ANNEE_EN_COURS = new Set(["notes"]);

// La tranche `annee` de `table` est-elle dans le miroir ? `anneeMiroir` :
// année scolaire en cours de l'école dans le miroir, null quand l'école n'en
// a pas d'enregistrée — ses lignes de toutes les années y sont alors, comme
// avant. Une lecture sans année (toutes les années) n'y est pas.
export function trancheDansLeMiroir(table, annee, anneeMiroir) {
  if (!TABLES_ANNEE_EN_COURS.has(table) || anneeMiroir == null) return true;
  return annee === anneeMiroir;
}

// Clause WHERE de la lecture locale, même sémantique que la requête en ligne :
//   annee        → annee = ?              (.eq,    tables d'ANNEE_TABLES)
//   periode      → periode = ?            (.eq,    tables de PERIODE_TABLES)
//   saufPeriode  → periode <> ?           (.neq,   ignoré si `periode` est fourni)
//   saufPeriodes → periode NOT IN (?, …)  (.notIn, ignoré si `periode` ou
//                  `saufPeriode` est fourni — migration des périodes : seules
//                  les notes hors périodicité remontent)
// Écrite en SQL plutôt qu'en filtre JS : la comparaison se fait comme côté
// serveur, l'index local (ecole_id, section, annee, periode) des notes sert,
// et seule la tranche utile traverse le worker SQLite.
export function clauseLectureLocale(table, { ecoleId, section, annee, periode, saufPeriode, saufPeriodes } = {}) {
  const conditions = ["ecole_id = ?"];
  const params = [ecoleId];
  if (section) { conditions.push("section = ?"); params.push(section); }
  if (annee && ANNEE_TABLES.has(table)) { conditions.push("annee = ?"); params.push(annee); }
  if (PERIODE_TABLES.has(table)) {
    if (periode) { conditions.push("periode = ?"); params.push(periode); }
    else if (saufPeriode) { conditions.push("periode <> ?"); params.push(saufPeriode); }
    else if (saufPeriodes?.length) {
      conditions.push(`periode NOT IN (${saufPeriodes.map(() => "?").join(", ")})`);
      params.push(...saufPeriodes);
    }
  }
  return { where: conditions.join(" AND "), params };
}
