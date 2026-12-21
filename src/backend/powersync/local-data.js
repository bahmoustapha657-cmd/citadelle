// ── Accès générique au miroir local (lecture/écriture) ──────────────────────
// Contrepartie hors ligne des appels supabase-js de data-supabase.js : mêmes
// filtres (ecole_id/section/annee/periode, cf. filtres-lecture.js), mêmes
// formes de ligne (toRow/transformRow de collection-map.js restent la seule
// source de vérité pour le mapping camelCase ↔ snake_case). Les écritures ici
// passent par `db.execute`, que PowerSync met automatiquement en file pour
// upload (voir connector.js).
import { getPowerSync } from "./client";
import { parseJsonCols, stringifyJsonCols } from "./tables";
import { clauseLectureLocale } from "../filtres-lecture";
import { EcritureSansEffet } from "../ecritures-refusees";

export async function lireLocal(table, filtres) {
  const ps = getPowerSync();
  const { where, params } = clauseLectureLocale(table, filtres);
  const rows = await ps.getAll(`SELECT * FROM ${table} WHERE ${where}`, params);
  return rows.map((r) => parseJsonCols(table, r));
}

// Tables dont l'ordre des lignes compte (journal des encaissements) : la date
// de création est celle de la saisie, pas celle de l'envoi au serveur — un
// encaissement fait hors ligne remonte parfois le lendemain.
const HORODATEES = new Set(["paiements"]);

// `row.id` : id fixé par l'appelant (journal de caisse, cf. ajouterDoc).
export async function insererLocal(table, row) {
  const ps = getPowerSync();
  const id = row.id || crypto.randomUUID();
  const horodatage = HORODATEES.has(table) && !row.created_at ? { created_at: new Date().toISOString() } : {};
  const complet = stringifyJsonCols(table, { ...row, ...horodatage, id });
  const cols = Object.keys(complet);
  const sql = `INSERT INTO ${table} (${cols.join(", ")}) VALUES (${cols.map(() => "?").join(", ")})`;
  await ps.execute(sql, cols.map((c) => complet[c]));
  return { ...complet, extra: row.extra }; // renvoie la forme non stringifiée à l'appelant
}

export async function majLocal(table, id, row) {
  const ps = getPowerSync();
  const complet = stringifyJsonCols(table, row);
  const cols = Object.keys(complet);
  if (!cols.length) return;
  const sql = `UPDATE ${table} SET ${cols.map((c) => `${c} = ?`).join(", ")} WHERE id = ?`;
  await ps.execute(sql, [...cols.map((c) => complet[c]), id]);
}

// Modification dont une partie va dans le jsonb `col` : lecture et écriture
// dans la MÊME transaction, pour qu'une synchro descendante (un autre poste)
// ne s'intercale pas entre les deux — sa donnée serait effacée par la
// réécriture. Les clés de `row[col]` remplacent celles du miroir ; la file
// d'envoi ne remontera que la différence (envoi-operation.js).
export async function majLocalFusionnee(table, id, row, col) {
  return getPowerSync().writeTransaction(async (tx) => {
    const actuel = await tx.getOptional(`SELECT ${col} FROM ${table} WHERE id = ?`, [id]);
    const existant = actuel ? parseJsonCols(table, actuel)[col] : null;
    const complet = stringifyJsonCols(table, { ...row, [col]: { ...(existant || {}), ...row[col] } });
    const cols = Object.keys(complet);
    await tx.execute(
      `UPDATE ${table} SET ${cols.map((c) => `${c} = ?`).join(", ")} WHERE id = ?`,
      [...cols.map((c) => complet[c]), id],
    );
  });
}

// Upsert avec id connu à l'avance (ex. saveNotes : items déjà pourvus de _id).
// Remplace la ligne entière si elle existe déjà — même sémantique que
// `.upsert()` côté supabase-js (colonnes non fournies → NULL).
export async function upsertLocal(table, id, row) {
  const ps = getPowerSync();
  const complet = stringifyJsonCols(table, { ...row, id });
  const cols = Object.keys(complet);
  const sql = `INSERT OR REPLACE INTO ${table} (${cols.join(", ")}) VALUES (${cols.map(() => "?").join(", ")})`;
  await ps.execute(sql, cols.map((c) => complet[c]));
  return { ...complet, extra: row.extra };
}

export async function supprimerLocal(table, id) {
  const ps = getPowerSync();
  await ps.execute(`DELETE FROM ${table} WHERE id = ?`, [id]);
}

// Fusion (cf. fusionnerDocs) : la ligne gardée d'abord, les suppressions
// ensuite, dans UNE transaction — donc une seule transaction de la file
// d'envoi, que envoi-transaction.js abandonne à son premier refus : si le
// serveur refuse la ligne fusionnée, les suppressions ne partent pas, et les
// lignes d'origine reviennent à la synchro. En écritures séparées, elles
// seraient parties quand même, et le contenu absorbé aurait été perdu.
// Ligne gardée absente du miroir (supprimée ailleurs) : rien n'est supprimé.
export async function fusionnerLocal(table, id, row, supprimer) {
  const complet = stringifyJsonCols(table, row);
  const cols = Object.keys(complet);
  return getPowerSync().writeTransaction(async (tx) => {
    const gardee = await tx.getOptional(`SELECT id FROM ${table} WHERE id = ?`, [id]);
    if (!gardee) throw new EcritureSansEffet(table, "modification");
    await tx.execute(
      `UPDATE ${table} SET ${cols.map((c) => `${c} = ?`).join(", ")} WHERE id = ?`,
      [...cols.map((c) => complet[c]), id],
    );
    for (const autre of supprimer) await tx.execute(`DELETE FROM ${table} WHERE id = ?`, [autre]);
  });
}

// ── Écritures EN LOT par filtre d'égalités (cf. modifierDocsParFiltre) ──────
// UNE instruction SQL ; PowerSync consigne tout de même une opération PAR
// LIGNE dans sa file d'upload (triggers de ses vues), que connector.js rejoue.
// Le nombre de lignes est compté AVANT l'écriture, dans la même transaction :
// les tables PowerSync sont des vues à triggers INSTEAD OF, dont SQLite ne
// compte pas les changements (`rowsAffected` vaudrait toujours 0).
function clauseEgalites(filtre) {
  const cols = Object.keys(filtre);
  return { where: cols.map((c) => `${c} = ?`).join(" AND "), params: cols.map((c) => filtre[c]) };
}

export async function majLocalParFiltre(table, filtre, row) {
  const complet = stringifyJsonCols(table, row);
  const cols = Object.keys(complet);
  const { where, params } = clauseEgalites(filtre);
  return getPowerSync().writeTransaction(async (tx) => {
    const { n } = await tx.get(`SELECT count(*) AS n FROM ${table} WHERE ${where}`, params);
    if (n && cols.length) {
      await tx.execute(
        `UPDATE ${table} SET ${cols.map((c) => `${c} = ?`).join(", ")} WHERE ${where}`,
        [...cols.map((c) => complet[c]), ...params],
      );
    }
    return n;
  });
}

export async function supprimerLocalParFiltre(table, filtre) {
  const { where, params } = clauseEgalites(filtre);
  return getPowerSync().writeTransaction(async (tx) => {
    const { n } = await tx.get(`SELECT count(*) AS n FROM ${table} WHERE ${where}`, params);
    if (n) await tx.execute(`DELETE FROM ${table} WHERE ${where}`, params);
    return n;
  });
}

// Nombre de lignes vérifiant des égalités (cf. compterElevesActifs) : seul le
// total traverse le worker SQLite, jamais les lignes.
export async function compterLocal(table, filtre) {
  const { where, params } = clauseEgalites(filtre);
  const { n } = await getPowerSync().get(`SELECT count(*) AS n FROM ${table} WHERE ${where}`, params);
  return n;
}

// Lecture d'une seule ligne — utilisée pour le read-modify-write des colonnes
// jsonb (modifierChampDoc), identique en ligne/hors ligne.
export async function lireUneLocal(table, id) {
  const ps = getPowerSync();
  const row = await ps.getOptional(`SELECT * FROM ${table} WHERE id = ?`, [id]);
  return row ? parseJsonCols(table, row) : null;
}

// Année scolaire en cours de l'école, telle que le miroir la porte : celle
// dont les règles de synchro livrent les notes (filtres-lecture.js,
// TABLES_ANNEE_EN_COURS). null : école sans année enregistrée (toutes ses
// notes sont livrées), ou fiche école pas encore reçue (aucune note non plus).
export async function lireAnneeDuMiroir(ecoleId) {
  const row = await getPowerSync().getOptional(
    "SELECT json_extract(extra, '$.anneeScolaire') AS annee FROM ecoles WHERE id = ?", [ecoleId],
  );
  return row?.annee ?? null;
}

// ── Lecteurs dédiés (tables sans colonne ecole_id ou à forme spéciale) ──────

// Fiche école par code (branding/plan/verrous) — miroir de chargerEcole.
export async function lireEcoleLocale(code) {
  const ps = getPowerSync();
  const row = await ps.getOptional("SELECT * FROM ecoles WHERE code = ?", [code]);
  return row ? parseJsonCols("ecoles", row) : null;
}

// Dernières actions du journal (cloche de l'en-tête) — miroir de
// lireDernieresActions. La date de saisie vit dans extra (Date.now()).
export async function lireDernieresActionsLocal(ecoleId, n) {
  const ps = getPowerSync();
  const rows = await ps.getAll(
    `SELECT * FROM historique WHERE ecole_id = ?
       ORDER BY CAST(json_extract(extra, '$.date') AS REAL) DESC LIMIT ?`,
    [ecoleId, n],
  );
  return rows.map((r) => parseJsonCols("historique", r));
}

// Élèves actifs de l'école, toutes sections — miroir de
// lireElevesActifsPaiements (rappel des non réinscrits).
export async function lireElevesActifsLocal(ecoleId) {
  const rows = await getPowerSync().getAll(
    "SELECT * FROM eleves WHERE ecole_id = ? AND statut = 'Actif'", [ecoleId],
  );
  return rows.map((r) => parseJsonCols("eleves", r));
}

// Postes de l'école + nb de comptes rattachés — miroir de chargerPostes.
// (comptes n'est synchronisé que pour les porteurs d'admin_panel — les seuls
// à ouvrir ce panneau ; pour les autres le count vaut 0 sans conséquence.)
export async function lirePostesLocal(ecoleId) {
  const ps = getPowerSync();
  const rows = await ps.getAll(
    `SELECT p.*, (SELECT count(*) FROM comptes c WHERE c.poste_id = p.id) AS nb_comptes
       FROM postes p WHERE p.ecole_id = ?
       ORDER BY p.systeme DESC, p.label`,
    [ecoleId],
  );
  return rows.map((r) => parseJsonCols("postes", r));
}
