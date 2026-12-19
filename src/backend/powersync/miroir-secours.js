// ── Dépôt dans le miroir de lignes lues sur Supabase (mode secours) ─────────
// Quand le service PowerSync ne livre plus rien (cf. src/mode-secours.js), les
// lignes lues sur le serveur sont déposées directement dans les tables de
// données du miroir (`ps_data__<table>`, celles que remplit PowerSync), PAS
// par les vues : une écriture par une vue est une SAISIE, elle repartirait
// dans la file d'envoi.
//
// Chaque ligne déposée est inscrite dans `ps_updated_rows`, la liste des
// lignes que PowerSync recontrôle à son prochain point de synchro complet —
// exactement ce qu'il fait des saisies locales. À son retour, il remet donc
// chaque ligne dans l'état qu'il connaît, et retire celles qu'il ne livre pas :
// rien ne reste du secours.
//
// Les saisies de l'appareil passent toujours avant :
//   • une ligne encore en file d'envoi (ps_crud) n'est jamais touchée ;
//   • une saisie faite PENDANT la lecture du serveur annule le dépôt : la
//     lecture peut dater d'avant elle (même garde que PowerSync, par la
//     séquence de ps_crud).
//
// Base locale et client Supabase sont passés en paramètres : testé sous Node
// sur un vrai SQLite (tests/miroir-secours.test.js).
import { AppSchema } from "./schema";
import { ANNEE_TABLES, clauseLectureLocale } from "../filtres-lecture";

// Tables sans colonne `updated_at` : relues en entier (elles sont petites).
export const SANS_DATE = new Set(["enseignements", "salaires", "tarifs"]);

// ── Ce que chaque compte reçoit ──────────────────────────────────────────────
// LE MÊME périmètre que les règles de synchro (powersync-sync-rules.yaml), et
// surtout pas tout ce que la RLS laisserait lire : elle ouvre par exemple le
// journal des paiements à tout le personnel, alors qu'il n'a rien à faire sur
// le téléphone d'un enseignant. tests/miroir-secours.test.js vérifie que les
// deux listes ne divergent pas.
export const TABLES_ECOLE = [
  "ecoles", "classes", "eleves", "enseignants", "matieres", "emplois",
  "enseignements", "postes", "annonces", "appreciations",
];
export const TABLES_PAR_DROIT = {
  perm_compta: [
    "tarifs", "paiements", "recettes", "depenses", "versements", "bons",
    "personnel", "salaires", "presences", "paie_enseignants",
  ],
  perm_calendrier: ["evenements"],
  perm_examens: ["examens", "livrets", "honneurs"],
  perm_messages: ["messages"],
  perm_fondation: ["membres", "documents"],
  perm_historique: ["historique"],
  perm_admin_panel: ["comptes"],
};
// Sections enseignées seulement pour un enseignant, toute l'école sinon.
export const TABLES_NOTES = ["absences", "notes"];

// Tranches à tenir à jour pour `compte` (sa ligne de `comptes`), les plus
// utiles d'abord. `annee` : année en cours de l'école — la seule dont le
// miroir garde les notes ; null = toutes (école sans année enregistrée).
export function perimetreDuCompte(compte, { sections = [], annee = null } = {}) {
  if (!compte?.ecole_id || compte.role === "parent") return [];
  const ecoleId = compte.ecole_id;
  const tranche = (table) => ({ table, ecoleId });
  const notes = (table) => ({
    table, ecoleId,
    ...(compte.role === "enseignant" ? { sections } : {}),
    ...(table === "notes" && annee ? { annee } : {}),
  });
  const { perm_compta: compta, ...autres } = TABLES_PAR_DROIT;
  return [
    ...TABLES_ECOLE.map(tranche),
    ...(compte.perm_compta ? compta.map(tranche) : []),
    ...(compte.role === "enseignant" && !sections.length ? [] : TABLES_NOTES.map(notes)),
    ...Object.entries(autres).filter(([droit]) => compte[droit]).flatMap(([, tables]) => tables.map(tranche)),
  ];
}

export const cleTranche = (t) => [t.table, t.ecoleId, t.annee || "", (t.sections || []).join("+")].join("|");

// ── Lignes : forme du serveur → forme du miroir ──────────────────────────────
const colonnes = new Map();
function colonnesDe(table) {
  if (!colonnes.size) {
    for (const t of AppSchema.toJSON().tables) colonnes.set(t.name, t.columns);
  }
  return colonnes.get(table) || [];
}

// Horodatages : PowerSync livre « 2026-12-19 10:50:27.12Z », PostgREST
// « 2026-12-19T10:50:27.12+00:00 ».
const enHorodatage = (v) => String(v).replace("T", " ").replace(/\+00(:00)?$/, "Z");

function valeurMiroir(colonne, v) {
  if (v === undefined || v === null) return null;
  if (typeof v === "boolean") return v ? 1 : 0;
  if (typeof v === "object") return JSON.stringify(v);
  if (colonne.name.endsWith("_at")) return enHorodatage(v);
  return v;
}

export function ligneMiroir(table, ligne) {
  const donnees = {};
  for (const c of colonnesDe(table)) {
    const v = valeurMiroir(c, ligne[c.name]);
    if (v !== null) donnees[c.name] = v;
  }
  return donnees;
}

// Deux écritures d'un même jsonb diffèrent par les espaces et l'ordre des clés.
const canonique = (v) => {
  if (Array.isArray(v)) return v.map(canonique);
  if (v && typeof v === "object") {
    return Object.fromEntries(Object.keys(v).sort().map((k) => [k, canonique(v[k])]));
  }
  return v;
};
function comparable(colonne, v) {
  if (v === undefined || v === null) return null;
  if (/^(real|integer)$/i.test(colonne.type || "")) return Number(v);
  const texte = String(v);
  if (colonne.name.endsWith("_at")) return enHorodatage(texte);
  if (/^[[{]/.test(texte)) {
    try { return JSON.stringify(canonique(JSON.parse(texte))); } catch { /* texte ordinaire */ }
  }
  return texte;
}

// `locale` : ligne lue par la vue du miroir. Même contenu → rien à écrire,
// donc aucun écran relu pour rien.
export const memeLigne = (table, locale, donnees) => colonnesDe(table)
  .every((c) => comparable(c, locale[c.name]) === comparable(c, donnees[c.name]));

// ── Lecture du serveur ───────────────────────────────────────────────────────
const PAGE = 1000;
const PAGES_ENSEMBLE = 4;
const DELAI_REQUETE_MS = 30_000;
const colonneEcole = (table) => (table === "ecoles" ? "id" : "ecole_id");

// Requête bornée dans le temps : sur un réseau qui ne répond plus, elle ne doit
// pas bloquer le secours. (AbortSignal.timeout manque aux vieux navigateurs.)
async function executer(requete) {
  const arret = new AbortController();
  const minuterie = setTimeout(() => arret.abort(), DELAI_REQUETE_MS);
  try {
    const reponse = await requete.abortSignal(arret.signal);
    if (reponse.error) {
      throw Object.assign(new Error(reponse.error.message), { code: reponse.error.code, status: reponse.status });
    }
    return reponse;
  } finally {
    clearTimeout(minuterie);
  }
}

function filtrer(requete, t) {
  let q = requete.eq(colonneEcole(t.table), t.ecoleId);
  if (t.sections) q = q.in("section", t.sections);
  if (t.annee && ANNEE_TABLES.has(t.table)) q = q.eq("annee", t.annee);
  return q;
}

// Lignes de la tranche, ou seulement celles modifiées depuis `depuis` (ISO).
async function lireServeur(sb, t, depuis = null) {
  const page = (de, options) => {
    let q = filtrer(sb.from(t.table).select("*", options), t);
    if (depuis) q = q.gt("updated_at", depuis);
    return executer(q.order("id").range(de, de + PAGE - 1));
  };
  const premiere = await page(0, { count: "exact" });
  const lignes = [...(premiere.data || [])];
  const total = premiere.count ?? lignes.length;
  const departs = [];
  for (let de = PAGE; de < total; de += PAGE) departs.push(de);
  for (let i = 0; i < departs.length; i += PAGES_ENSEMBLE) {
    const reponses = await Promise.all(departs.slice(i, i + PAGES_ENSEMBLE).map((de) => page(de)));
    for (const r of reponses) lignes.push(...(r.data || []));
  }
  return lignes;
}

const compterServeur = async (sb, t) =>
  (await executer(filtrer(sb.from(t.table).select("id", { count: "exact", head: true }), t))).count ?? null;

// Ce que le compte connecté doit recevoir (cf. perimetreDuCompte).
export async function lirePerimetre(sb, uid) {
  const droits = ["ecole_id", "role", ...Object.keys(TABLES_PAR_DROIT)].join(", ");
  const { data: compte } = await executer(sb.from("comptes").select(droits).eq("user_id", uid).maybeSingle());
  if (!compte?.ecole_id || compte.role === "parent") return [];
  let sections = [];
  if (compte.role === "enseignant") {
    const { data } = await executer(sb.from("enseignant_classes").select("section")
      .eq("user_id", uid).eq("ecole_id", compte.ecole_id));
    sections = [...new Set((data || []).map((l) => l.section))].sort();
  }
  const { data: ecole } = await executer(sb.from("ecoles").select("annee:extra->>anneeScolaire")
    .eq("id", compte.ecole_id).maybeSingle());
  return perimetreDuCompte(compte, { sections, annee: ecole?.annee || null });
}

// ── Miroir local ─────────────────────────────────────────────────────────────
function clauseTranche(t) {
  if (t.table === "ecoles") return { where: "id = ?", params: [t.ecoleId] };
  const { where, params } = clauseLectureLocale(t.table, { ecoleId: t.ecoleId, annee: t.annee });
  if (!t.sections) return { where, params };
  return { where: `${where} AND section IN (SELECT value FROM json_each(?))`, params: [...params, JSON.stringify(t.sections)] };
}

// Instantané de ce qui, sur l'appareil, rendrait la lecture du serveur périmée :
// saisies (séquence de la file) et points de synchro PowerSync.
async function repere(base) {
  const seq = await base.getOptional("SELECT seq FROM sqlite_sequence WHERE name = 'ps_crud'");
  const synchro = await base.getOptional("SELECT max(last_synced_at) AS point FROM ps_sync_state");
  return `${seq?.seq ?? 0}|${synchro?.point ?? ""}`;
}

const lignesEnFile = async (base, table) => new Set((await base.getAll(
  "SELECT DISTINCT json_extract(data, '$.id') AS id FROM ps_crud WHERE json_extract(data, '$.type') = ?", [table],
)).map((l) => l.id));

const LOT = 500;
const parLots = (liste) => {
  const lots = [];
  for (let i = 0; i < liste.length; i += LOT) lots.push(liste.slice(i, i + LOT));
  return lots;
};

// Lignes que le serveur n'a plus : retirées du miroir, sauf si elles sont trop
// nombreuses. Une grande partie de la table d'un coup, c'est presque toujours
// que la RLS en montre moins que les règles de synchro (notes d'un enseignant),
// pas que l'école a tout supprimé.
const TOUJOURS_PERMIS = 20;
const PART_MAX = 0.1;
const tropDeRetraits = (n, total) => n > Math.max(TOUJOURS_PERMIS, total * PART_MAX);

// Dépose `lignes` dans le miroir. `complet` : ce sont TOUTES les lignes de la
// tranche, celles du miroir qui n'y sont pas ont été supprimées.
// Renvoie { perime } si une saisie ou une synchro est passée entre-temps (rien
// n'est écrit), sinon { ecrites, retirees, etroit }.
export async function deposer(base, t, lignes, { complet, avant, enFile }) {
  const changees = [];
  for (const lot of parLots(lignes)) {
    const ids = lot.map((l) => l.id);
    const locales = new Map((await base.getAll(
      `SELECT * FROM ${t.table} WHERE id IN (SELECT value FROM json_each(?))`, [JSON.stringify(ids)],
    )).map((l) => [l.id, l]));
    for (const ligne of lot) {
      if (enFile.has(ligne.id)) continue;
      const donnees = ligneMiroir(t.table, ligne);
      const locale = locales.get(ligne.id);
      if (!locale || !memeLigne(t.table, locale, donnees)) changees.push([ligne.id, JSON.stringify(donnees)]);
    }
  }

  let retirees = [];
  let etroit = false;
  if (complet) {
    const { where, params } = clauseTranche(t);
    const locales = (await base.getAll(`SELECT id FROM ${t.table} WHERE ${where}`, params)).map((l) => l.id);
    const serveur = new Set(lignes.map((l) => l.id));
    retirees = locales.filter((id) => !serveur.has(id) && !enFile.has(id));
    if (tropDeRetraits(retirees.length, locales.length)) { etroit = true; retirees = []; }
  }

  // Contrôlé même quand il n'y a rien à écrire : l'appelant en déduit que la
  // tranche est à jour.
  return base.writeTransaction(async (tx) => {
    if (await repere(tx) !== avant) return { perime: true };
    const recontroler = (ids) => tx.execute(
      `INSERT OR IGNORE INTO ps_updated_rows (row_type, row_id)
         SELECT ?, value FROM json_each(?)`, [t.table, JSON.stringify(ids)],
    );
    for (const lot of parLots(changees)) {
      await tx.execute(
        `INSERT INTO ps_data__${t.table} (id, data)
           SELECT json_extract(value, '$[0]'), json_extract(value, '$[1]') FROM json_each(?) WHERE true
           ON CONFLICT (id) DO UPDATE SET data = excluded.data`, [JSON.stringify(lot)],
      );
      await recontroler(lot.map(([id]) => id));
    }
    for (const lot of parLots(retirees)) {
      await tx.execute(`DELETE FROM ps_data__${t.table} WHERE id IN (SELECT value FROM json_each(?))`, [JSON.stringify(lot)]);
      await recontroler(lot);
    }
    return { ecrites: changees.length, retirees: retirees.length, etroit };
  });
}

// ── Mise à jour d'une tranche ────────────────────────────────────────────────
// La première fois, toute la tranche ; ensuite seulement ce qui a changé depuis
// le `curseur` (dernier `updated_at` reçu, à l'heure du SERVEUR). Les
// suppressions ne se voient pas ainsi : de temps en temps, on compare les
// nombres de lignes, et un écart fait tout relire.
//
// `memoire` : { curseur, curseurA, sur, compteA, etroit } de la tranche, tenu
// par l'appelant.
// Marge : une transaction longue valide après coup des lignes datées d'avant le
// curseur ; on relit donc 2 minutes en arrière. UNE fois seulement après ce
// délai (`sur`) : après une correction de masse, toute la table porte la date
// du curseur, et la marge la ferait relire en entier à chaque passage.
export const MARGE_MS = 2 * 60_000;
export const INTERVALLE_COMPTE_MS = 5 * 60_000;
const ESSAIS = 3;

const plusRecent = (lignes, curseur) => lignes
  .reduce((max, l) => (l.updated_at && (!max || l.updated_at > max) ? l.updated_at : max), curseur || null);

// Session du compte `uid`, et d'aucun autre : sans session, supabase-js
// interrogerait la base en anonyme (zéro ligne, sans erreur — à ne surtout pas
// prendre pour des suppressions) ; avec celle d'un autre compte (changement en
// cours), ses lignes iraient dans le miroir de celui-ci.
export async function exigerSessionDe(sb, uid) {
  const { data, error } = await sb.auth.getSession();
  const session = data?.session;
  if (error || !session?.access_token || session.user?.id !== uid) {
    // i18n-ignore — erreur interne, jamais affichée
    throw Object.assign(new Error("Session du compte absente : lecture du serveur remise."), { status: 401 });
  }
}

export async function rafraichirTranche({ base, sb, uid, tranche: t, memoire = {}, maintenant = Date.now() }) {
  await exigerSessionDe(sb, uid);
  const suite = { ...memoire };
  const depuis = SANS_DATE.has(t.table) || !memoire.curseur ? null
    : memoire.sur ? memoire.curseur : new Date(Date.parse(memoire.curseur) - MARGE_MS).toISOString();
  let complet = !depuis;
  let ecrites = 0;
  let retirees = 0;

  for (let essai = 0; essai < ESSAIS; essai += 1) {
    const avant = await repere(base);
    const enFile = await lignesEnFile(base, t.table);
    const lignes = await lireServeur(sb, t, complet ? null : depuis);
    const depot = await deposer(base, t, lignes, { complet, avant, enFile });
    if (depot.perime) continue;
    ecrites += depot.ecrites;
    retirees += depot.retirees;
    const curseur = plusRecent(lignes, suite.curseur);
    if (curseur !== suite.curseur) Object.assign(suite, { curseur, curseurA: maintenant, sur: false });
    else if (maintenant - (suite.curseurA || 0) >= MARGE_MS) suite.sur = true;
    if (complet) {
      suite.compteA = maintenant;
      suite.etroit = depot.etroit;
      return { ok: true, ecrites, retirees, memoire: suite };
    }
    const aCompter = !suite.etroit && !enFile.size
      && !(suite.compteA && maintenant - suite.compteA < INTERVALLE_COMPTE_MS);
    if (!aCompter) return { ok: true, ecrites, retirees, memoire: suite };
    const { where, params } = clauseTranche(t);
    const { n } = await base.get(`SELECT count(*) AS n FROM ${t.table} WHERE ${where}`, params);
    if (await compterServeur(sb, t) === n) {
      suite.compteA = maintenant;
      return { ok: true, ecrites, retirees, memoire: suite };
    }
    complet = true;
  }
  // Saisie en cours sans arrêt (grille de notes) : on reprendra au prochain tour.
  return { ok: false, ecrites, retirees, memoire: suite };
}
