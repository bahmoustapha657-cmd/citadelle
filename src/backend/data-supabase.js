// ── Lecture de collections via Supabase (Tranche 2) ─────────────────────────
// Reproduit le contrat de lecture de useFirestore : renvoie des items camelCase
// (avec `_id`) identiques à Firestore. La sécurité reste assurée par la RLS
// (filtrage par école + rôle) ; on filtre aussi explicitement par ecole_id.
//
// Mode hors ligne (PowerSync, vague 1) : pour les tables de TABLES_HORS_LIGNE,
// lecture/écriture passent par le miroir SQLite local (local-data.js) au lieu
// d'un appel réseau direct — mêmes signatures, mêmes formes de retour, donc
// aucun changement côté appelants (useFirestore.js, teacher-portal-supabase.js…).
import { getSupabase } from "../supabaseClient";
import { resolveCollection, transformRow, toRow, ecritureSupportee, SECTIONS_SCOLAIRES } from "./collection-map";
// `tables.js` est un module léger (aucune dépendance @powersync/web/wa-sqlite) :
// import statique sûr dans les deux builds (Firebase et Supabase). Le reste de
// powersync/ (client/connector/local-data, qui embarquent le SQLite WASM) n'est
// chargé qu'en `import()` dynamique, uniquement quand `horsLigne()` est vrai —
// zéro coût de bundle pour les utilisateurs Firebase (prod).
import { estCouvertHorsLigne, powerSyncConfigured } from "./powersync/tables";
// Tables filtrables par année / par période : listes PARTAGÉES avec la lecture
// hors ligne (local-data.js), pour que les deux chemins ne divergent plus.
import { ANNEE_TABLES, PERIODE_TABLES, TABLES_ANNEE_EN_COURS, trancheDansLeMiroir } from "./filtres-lecture";
import { exigerEffet } from "./ecritures-refusees";
import { fusionnerJsonb, operationsChamps } from "./fusion-jsonb";
import { secoursActif } from "../mode-secours";
import { SELECT_PAIEMENTS_ELEVE, elevePaiementsDepuisLigne } from "../ecartes-non-reinscrits.js";

let localDataPromise = null;
function localData() {
  if (!localDataPromise) localDataPromise = import("./powersync/local-data");
  return localDataPromise;
}

// schoolId applicatif = CODE de l'école ; les tables référencent l'uuid.
// Mis aussi en cache localStorage : nécessaire pour résoudre l'ecole_id hors
// ligne (premier chargement après un rechargement de page sans réseau).
//
// L'uuid gardé sur l'appareil est servi SANS attendre le réseau. Toute lecture
// passe par ici, miroir local compris : en demandant d'abord l'uuid au
// serveur, chaque ouverture de l'app attendait un aller-retour avant
// d'afficher des données pourtant déjà sur l'appareil — et, sans réseau avec
// un jeton expiré (plus d'une heure depuis la dernière ouverture), les ~25 s
// de tentatives de renouvellement de supabase-js. Le serveur n'est attendu
// que la toute première fois (uuid inconnu de l'appareil).
const ecoleIdCache = new Map();
const ecoleIdEnVol = new Map(); // code → requête serveur en cours (partagée)
const clefEcoleId = (code) => `LC_ecole_id_${code}`;
const lireEcoleIdLocal = (code) => {
  try { return localStorage.getItem(clefEcoleId(code)) || null; } catch { return null; }
};

// Une seule requête par code, même si dix écrans la demandent ensemble.
// Renvoie l'uuid du serveur, ou null (école inconnue, réseau absent).
function ecoleIdServeur(sb, code) {
  if (ecoleIdEnVol.has(code)) return ecoleIdEnVol.get(code);
  const requete = (async () => {
    try {
      const { data } = await sb.from("ecoles").select("id").eq("code", code).maybeSingle();
      const id = data?.id || null;
      if (id) {
        ecoleIdCache.set(code, id);
        try { localStorage.setItem(clefEcoleId(code), id); } catch { /* stockage indisponible */ }
      }
      return id;
    } catch {
      return null; // hors ligne
    } finally {
      ecoleIdEnVol.delete(code);
    }
  })();
  ecoleIdEnVol.set(code, requete);
  return requete;
}

async function ecoleIdFromCode(sb, code) {
  if (ecoleIdCache.has(code)) return ecoleIdCache.get(code);
  const idLocal = lireEcoleIdLocal(code);
  if (idLocal) {
    ecoleIdCache.set(code, idLocal);
    // Contrôle en arrière-plan, une fois par ouverture : le code d'une école
    // ne change pas d'uuid, sauf école supprimée puis recréée sous le même
    // code — l'appareil se corrige alors seul.
    ecoleIdServeur(sb, code);
    return idLocal;
  }
  return ecoleIdServeur(sb, code);
}

// Exposé pour le temps réel (realtime-supabase.js) : réutilise le MÊME cache et
// le même repli localStorage, donc s'abonner ne coûte pas un aller-retour de
// résolution d'école supplémentaire.
export function resoudreEcoleId(code) {
  return ecoleIdFromCode(getSupabase(), code);
}

// Utilise le miroir local uniquement si la table est couverte ET que
// l'instance PowerSync est configurée (sinon comportement en ligne inchangé).
const horsLigne = (table) => powerSyncConfigured && estCouvertHorsLigne(table);

// Notes : le miroir ne garde que celles de l'année scolaire en cours de
// l'école (filtres-lecture.js, TABLES_ANNEE_EN_COURS). Une tranche d'une
// autre année — archives, attestation (année précédente), rangement des
// périodes — se lit et s'écrit donc sur le SERVEUR : lue dans le miroir elle
// serait vide ; écrite dedans, la ligne en disparaîtrait à la synchro
// suivante (aucun flux ne la livre) et une modification n'y toucherait
// rien, sans erreur. Sans réseau, l'opération échoue franchement au lieu de
// faire croire qu'il n'y a rien.
async function anneesDansLeMiroir(table, ecoleId, annees) {
  if (!TABLES_ANNEE_EN_COURS.has(table)) return true;
  let anneeMiroir = null;
  try {
    const { lireAnneeDuMiroir } = await localData();
    anneeMiroir = await lireAnneeDuMiroir(ecoleId);
  } catch { /* miroir pas encore ouvert : comme avant, tout y est lu */ }
  return annees.every((annee) => trancheDansLeMiroir(table, annee, anneeMiroir));
}

// Écriture par id : la ligne doit être dans le miroir. Absente (note d'une
// année close, ou pas encore descendue d'un autre poste), elle s'écrit sur
// le serveur, qui seul l'a.
async function ligneDansLeMiroir(table, id) {
  if (!TABLES_ANNEE_EN_COURS.has(table)) return true;
  try {
    const { lireUneLocal } = await localData();
    return Boolean(await lireUneLocal(table, id));
  } catch {
    return true; // miroir pas encore ouvert : comme avant
  }
}

// Renvoie { items, unsupported?, erreur? }. `unsupported` = collection sans
// table Supabase ; `erreur` = lecture en échec (items vides) — la plupart des
// écrans s'en contentent, mais un outil qui conclut « rien à faire » sur une
// liste vide doit pouvoir distinguer l'échec du vide.
// `periode` / `saufPeriode` : chargement en deux temps (cf. useFirestore) — la
// période affichée d'abord, tout le reste en parallèle.
// `saufPeriodes` : exclut une LISTE de périodes (migration des périodes : seules
// les notes hors périodicité voyagent).
// Ces filtres, comme `annee`, s'appliquent en ligne ET hors ligne
// (filtres-lecture.js) : les deux temps du chargement doivent se compléter sans
// se recouvrir, sinon chaque ligne arrive en double.
// `reseau` : lire le SERVEUR même si la table a un miroir local — pour les
// lignes que la RLS accorde à un compte sans qu'aucun bucket PowerSync ne les
// lui livre (fiches de paie du portail enseignant) : son miroir est vide.
// Les notes d'une autre année que l'année en cours (ou de toutes les années)
// se lisent aussi sur le serveur (anneesDansLeMiroir).
export async function chargerCollection(schoolCode, nomCollection, { annee, periode, saufPeriode, saufPeriodes, reseau = false } = {}) {
  const map = resolveCollection(nomCollection);
  if (!map) return { items: [], unsupported: true };

  const sb = getSupabase();
  const ecoleId = await ecoleIdFromCode(sb, schoolCode);
  if (!ecoleId) return { items: [], erreur: "École introuvable." };

  if (!reseau && horsLigne(map.table) && await anneesDansLeMiroir(map.table, ecoleId, [annee])) {
    try {
      const { lireLocal } = await localData();
      const lire = () => lireLocal(map.table, { ecoleId, section: map.section, annee, periode, saufPeriode, saufPeriodes });
      let rows = await lire();
      // Service de synchro arrêté (mode-secours.js) : une liste vide peut
      // n'être que pas encore arrivée — la table est lue sur le serveur,
      // déposée dans le miroir, et relue. Sinon, elle s'y met à jour seule.
      if (!rows.length && secoursActif()) {
        const { lireMaintenant } = await import("./powersync/secours");
        if (await lireMaintenant(map.table)) rows = await lire();
      }
      return { items: rows.map((r) => transformRow(map.table, r)) };
    } catch (err) {
      console.warn(`[powersync] lecture locale ${nomCollection} (${map.table}):`, err?.message || err);
      return { items: [], erreur: err?.message || String(err) };
    }
  }

  // PostgREST plafonne chaque réponse à 1000 lignes : sans pagination, les
  // grosses collections (ex. 6 713 notes du primaire) étaient tronquées en
  // silence — l'app ne voyait que les 1 000 premières. On pagine par .range(),
  // trié par id pour que les pages ne se chevauchent pas.
  //
  // Les pages suivantes partent EN PARALLÈLE. Le coût dominant ici n'est pas le
  // débit mais la latence : depuis la Guinée, chaque aller-retour coûte 150 à
  // 600 ms quelle que soit la taille de la réponse. Les 7 pages de notes du
  // primaire enchaînées l'une après l'autre prenaient 3 290 ms ; lancées
  // ensemble, 969 ms (mesuré sur La Citadelle).
  //
  // Le nombre total vient de la PREMIÈRE requête (`count: "exact"` voyage dans
  // l'en-tête Content-Range de la même réponse) : pour une collection de moins
  // de 1 000 lignes — la grande majorité — cela reste UN seul aller-retour,
  // exactement comme avant.
  const PAGE = 1000;
  // Pages simultanées. 12 × 1 000 lignes couvre largement la plus grosse
  // collection d'un établissement (9 596 notes ici) : en pratique tout part en
  // une seule vague. Le plafond n'est là que pour le cas pathologique — au-delà
  // on dépasserait la limite de connexions simultanées du navigateur, qui
  // sérialiserait de toute façon. Mesuré sur les 7 pages de notes du primaire :
  // 3 124 ms en série, 1 291 ms par lots de 6, 1 027 ms en une vague.
  const LOT = 12;

  const requete = (de, avecTotal = false) => {
    let q = avecTotal
      ? sb.from(map.table).select("*", { count: "exact" })
      : sb.from(map.table).select("*");
    q = q.eq("ecole_id", ecoleId).order("id").range(de, de + PAGE - 1);
    if (map.section) q = q.eq("section", map.section);
    if (annee && ANNEE_TABLES.has(map.table)) q = q.eq("annee", annee);
    if (PERIODE_TABLES.has(map.table)) {
      if (periode) q = q.eq("periode", periode);
      else if (saufPeriode) q = q.neq("periode", saufPeriode);
      else if (saufPeriodes?.length) q = q.notIn("periode", saufPeriodes);
    }
    return q;
  };
  const echec = (error) => {
    console.warn(`[supabase] lecture ${nomCollection} (${map.table}):`, error.message);
    return { items: [], erreur: error.message };
  };

  const premiere = await requete(0, true);
  if (premiere.error) return echec(premiere.error);
  const rows = [...(premiere.data || [])];
  const total = premiere.count ?? rows.length;

  if (total > PAGE) {
    const departs = [];
    for (let de = PAGE; de < total; de += PAGE) departs.push(de);
    for (let i = 0; i < departs.length; i += LOT) {
      const reponses = await Promise.all(departs.slice(i, i + LOT).map((de) => requete(de)));
      for (const r of reponses) {
        if (r.error) return echec(r.error);
        rows.push(...(r.data || []));
      }
    }
  }
  return { items: rows.map((r) => transformRow(map.table, r)) };
}

// Dernières actions du journal, pour la cloche de l'en-tête : seules `n`
// lignes voyagent (la page Historique, elle, lit tout). Miroir local trié sur
// la date de saisie ; serveur trié sur created_at — une action saisie hors
// ligne n'y arrive qu'à l'envoi, l'appelant retrie donc sur `date`
// (preparerNotifs). La RLS du module historique décide : sans ce droit,
// 0 ligne, sans erreur.
export async function lireDernieresActions(schoolCode, n) {
  const sb = getSupabase();
  const ecoleId = await ecoleIdFromCode(sb, schoolCode);
  if (!ecoleId) return [];
  if (horsLigne("historique")) {
    const { lireDernieresActionsLocal } = await localData();
    const rows = await lireDernieresActionsLocal(ecoleId, n);
    return rows.map((r) => transformRow("historique", r));
  }
  const { data, error } = await sb.from("historique").select("*")
    .eq("ecole_id", ecoleId).order("created_at", { ascending: false }).limit(n);
  if (error) throw new Error(error.message);
  return (data || []).map((r) => transformRow("historique", r));
}

// Élèves ACTIFS de l'école, toutes sections, avec ce qui dit s'ils ont payé
// quelque chose dans l'année : le rappel des non réinscrits (cloche de
// l'en-tête). Miroir local quand la table est couverte hors ligne, sinon le
// serveur, par pages (plafond de 1 000 lignes) et sans le reste de `extra`
// (archives des années passées, trop lourdes pour un simple rappel).
// Lève en cas d'échec : ne rien savoir n'est pas « aucun non réinscrit ».
export async function lireElevesActifsPaiements(schoolCode) {
  const sb = getSupabase();
  const ecoleId = await ecoleIdFromCode(sb, schoolCode);
  // Erreur interne, jamais affichée : la cloche garde sa dernière valeur.
  if (!ecoleId) throw new Error("École introuvable."); // i18n-ignore
  if (horsLigne("eleves")) {
    const { lireElevesActifsLocal } = await localData();
    return (await lireElevesActifsLocal(ecoleId)).map((r) => transformRow("eleves", r));
  }
  const lus = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await sb.from("eleves").select(SELECT_PAIEMENTS_ELEVE)
      .eq("ecole_id", ecoleId).eq("statut", "Actif").order("id").range(de, de + 999);
    if (error) throw new Error(error.message);
    lus.push(...(data || []).map(elevePaiementsDepuisLigne));
    if ((data || []).length < 1000) return lus;
  }
}

// Élèves ACTIFS de l'école, toutes sections (préscolaire compris) : l'effectif
// que plafonne le plan (computePlanInfo). Un comptage, aucune ligne ne voyage :
// en ligne, `head: true` ne renvoie que le total (en-tête Content-Range, donc
// hors du plafond de 1 000 lignes de PostgREST) ; hors ligne, count(*) sur le
// miroir, que PowerSync tient complet pour tout le personnel. Lève en cas
// d'échec : ne rien savoir n'est pas « zéro élève ».
export async function compterElevesActifs(schoolCode) {
  const sb = getSupabase();
  const ecoleId = await ecoleIdFromCode(sb, schoolCode);
  if (!ecoleId) throw new Error("École introuvable.");

  if (horsLigne("eleves")) {
    const { compterLocal } = await localData();
    return compterLocal("eleves", { ecole_id: ecoleId, statut: "Actif" });
  }

  const { count, error } = await sb.from("eleves")
    .select("id", { count: "exact", head: true })
    .eq("ecole_id", ecoleId)
    .eq("statut", "Actif");
  if (error) throw new Error(error.message);
  return count ?? 0;
}

// Info école (branding + plan) → objet camelCase prêt pour mergeSchoolInfo.
function ecoleVersInfo(data) {
  const x = data.extra || {};
  return {
    ...x,
    // `code` (immuable) est exposé exprès : c'est le secret de chiffrement des
    // QR des documents imprimés (cf. src/reports/qr-crypto.js). Sans lui, le
    // secret retombait sur le NOM de l'école — un renommage rendait alors
    // illisibles tous les bulletins/reçus/fiches déjà imprimés.
    code: data.code,
    // Code court (un mot du nom), accepté à la saisie en plus de `code` ;
    // seulement affiché — tout le reste de l'app travaille avec `code`.
    codeCourt: data.code_court || "",
    nom: data.nom, logo: data.logo, couleur1: data.couleur1, couleur2: data.couleur2,
    // La colonne `devise` porte la MAXIME de l'école (héritage Firebase, cf.
    // migration) ; la monnaie vit dans extra.monnaie. L'ancien mapping
    // `monnaie: data.devise || …` affichait la maxime devant les montants.
    pays: data.pays, devise: data.devise, monnaie: x.monnaie || "GNF",
    plan: data.plan, planExpiry: data.plan_expiry, modeleBulletin: data.modele_bulletin,
    roleSettings: data.role_settings, legal: data.legal, verrous: x.verrous,
    // Après `...x` : la colonne (gardée par ecoles_guard) prime sur une clé
    // homonyme qu'`extra`, modifiable par l'école, pourrait porter.
    typeEspace: data.type_espace || "ecole",
  };
}

// `reseau` : relire le SERVEUR sans passer par le miroir local. Voulu après un
// événement temps réel : il prouve qu'on est en ligne ET que la ligne vient de
// changer, alors que le miroir PowerSync peut ne pas l'avoir encore reçue.
export async function chargerEcole(schoolCode, { reseau = false } = {}) {
  // Miroir local d'abord (frais : PowerSync streame en continu) ; repli
  // réseau si la première sync n'a pas encore livré la ligne.
  if (!reseau && horsLigne("ecoles")) {
    try {
      const { lireEcoleLocale } = await localData();
      const locale = await lireEcoleLocale(schoolCode);
      if (locale) return ecoleVersInfo(locale);
    } catch { /* miroir pas encore prêt → réseau */ }
  }
  const sb = getSupabase();
  const { data } = await sb.from("ecoles").select("*").eq("code", schoolCode).maybeSingle();
  if (!data) return null;
  return ecoleVersInfo(data);
}

// Refus de la RLS sur la fiche école : PostgREST ne renvoie pas d'erreur mais
// zéro ligne. D'où le `.select("id")` des mises à jour ci-dessous — sans ce
// contrôle, l'écran annoncerait un succès alors que rien n'est écrit.
const REFUS_ECOLE = "Enregistrement refusé : votre compte ne peut pas modifier les paramètres de l'école.";

// Sauvegarde des Paramètres de l'école côté Supabase : les champs qui ont une
// colonne réelle y vont, tout le reste est FUSIONNÉ dans extra (jsonb) — le
// miroir exact de chargerEcole ci-dessus (extra étalé + colonnes par-dessus).
// NB : la colonne `devise` porte la MAXIME de l'école (héritage Firebase) ;
// la monnaie va dans extra.monnaie.
// Réservée aux modules parametres / admin_panel (policy ecoles_update) : les
// réglages du comptable passent par majReglagesCompta.
export async function sauverParametresEcole(schoolCode, champs) {
  const sb = getSupabase();
  const COLONNES = { nom: "nom", logo: "logo", couleur1: "couleur1", couleur2: "couleur2", pays: "pays", devise: "devise", modeleBulletin: "modele_bulletin" };
  const patch = {};
  const extraPatch = {};
  for (const [cle, valeur] of Object.entries(champs)) {
    if (valeur === undefined) continue;
    if (COLONNES[cle]) patch[COLONNES[cle]] = valeur;
    else extraPatch[cle] = valeur;
  }
  if (Object.keys(patch).length) {
    const { data: majs, error } = await sb.from("ecoles").update(patch).eq("code", schoolCode).select("id");
    if (error) throw new Error(error.message);
    if (!majs?.length) throw new Error(REFUS_ECOLE);
  }
  if (Object.keys(extraPatch).length) await fusionnerExtraEcole(sb, schoolCode, extraPatch);
  return { ok: true };
}

// Fusion ATOMIQUE de clés dans ecoles.extra, en base (RPC, migration
// 20261008234227_fusion_extra_ecole). Ne plus jamais relire puis réécrire le
// jsonb entier depuis le navigateur : deux écritures proches s'écrasaient —
// une clôture d'année a ainsi perdu `anneeScolaire` et `clotures` sous les
// réécritures de la création des postes par défaut (tests e2e, 2026-10-08).
export async function fusionnerExtraEcole(sb, schoolCode, champs) {
  const { data, error } = await sb.rpc("fusionner_extra_ecole", { p_code: schoolCode, p_champs: champs });
  if (error) throw new Error(error.message);
  if (!data) throw new Error(REFUS_ECOLE);
  return data;
}

// Réglages ouverts à la COMPTABILITÉ : blocage du portail parents pour
// impayés, monnaie. La policy ecoles_update lui est fermée ; la RPC
// maj_reglages_compta (supabase/historique/reglages-compta.sql) n'accepte que ces clés,
// pour qui écrit la compta, sur sa propre école — et LÈVE une erreur en cas
// de refus. Renvoie les valeurs enregistrées (normalisées par le serveur).
export async function majReglagesCompta(champs) {
  const { data, error } = await getSupabase().rpc("maj_reglages_compta", { p_champs: champs });
  if (error) throw new Error(error.message);
  return data;
}

// Profil légal (Paramètres → Officiel : agrément, autorisation, codes
// statistiques…). Il vit dans la COLONNE `legal`, que chargerEcole expose
// telle quelle : sauverParametresEcole le rangerait dans extra, où personne
// ne le lit. Fusion au premier niveau, comme l'ancien setDoc({ merge }) de
// Firestore : une clé que le formulaire ignore n'est pas effacée.
// `.select()` : si la RLS refuse la mise à jour, PostgREST ne renvoie pas
// d'erreur mais zéro ligne — sans ce contrôle, l'écran annoncerait un succès.
export async function sauverProfilLegal(schoolCode, profil) {
  const sb = getSupabase();
  const { data, error } = await sb.from("ecoles").select("id, legal").eq("code", schoolCode).maybeSingle();
  if (error || !data) throw new Error(error?.message || "École introuvable.");
  const legal = { ...(data.legal || {}), ...profil, updatedAt: Date.now() };
  const { data: majs, error: e2 } = await sb.from("ecoles").update({ legal }).eq("id", data.id).select("id");
  if (e2) throw new Error(e2.message);
  if (!majs?.length) throw new Error(REFUS_ECOLE);
  return legal;
}

// Bascule d'un verrou de correction (AdminPanel, direction). Les verrous
// vivent dans ecoles.extra.verrous — lecture/fusion/écriture du jsonb.
export async function majVerrou(schoolCode, cle, valeur) {
  const sb = getSupabase();
  const { data, error } = await sb.from("ecoles").select("extra").eq("code", schoolCode).maybeSingle();
  if (error || !data) throw new Error(error?.message || "École introuvable.");
  // Seule la clé `verrous` est réécrite (fusion en base) : les autres clés de
  // extra ne peuvent plus être écrasées par une lecture périmée.
  await fusionnerExtraEcole(sb, schoolCode, { verrous: { ...((data.extra || {}).verrous || {}), [cle]: valeur } });
}

// ── Écritures (Tranche 3) ───────────────────────────────────────────────────
// Message d'erreur pour les collections sans table/écriture portée.
export const ERREUR_ECRITURE = "Mode Supabase : écriture non disponible pour cette section (non encore modélisée).";

// Résout map + ecole_id ou lève une erreur claire si la collection n'est pas portée.
async function contexteEcriture(schoolCode, nomCollection) {
  const map = resolveCollection(nomCollection);
  if (!map || !ecritureSupportee(map.table)) throw new Error(ERREUR_ECRITURE);
  const sb = getSupabase();
  const ecoleId = await ecoleIdFromCode(sb, schoolCode);
  if (!ecoleId) throw new Error("École introuvable.");
  return { sb, map, ecoleId };
}

// Versions À JOUR d'une ligne, juste avant une écriture qui en dépend (un
// encaissement) : celle du miroir local — qui porte nos propres écritures
// pas encore remontées — et celle du serveur, qui porte celles des AUTRES
// postes pas encore descendues dans le miroir. Le serveur est best-effort :
// hors ligne ou trop lent (`delaiReseau`), on s'en passe. Renvoie 0 à 2
// items camelCase.
export async function lireVersionsDoc(schoolCode, nomCollection, id, { delaiReseau = 4000 } = {}) {
  const map = resolveCollection(nomCollection);
  if (!map || !id) return [];
  const versions = [];
  if (horsLigne(map.table)) {
    try {
      const { lireUneLocal } = await localData();
      const row = await lireUneLocal(map.table, id);
      if (row) versions.push(transformRow(map.table, row));
    } catch (err) {
      console.warn(`[powersync] relecture ${nomCollection}:`, err?.message || err);
    }
  }
  if (typeof navigator === "undefined" || navigator.onLine !== false) {
    let minuterie;
    try {
      const requete = getSupabase().from(map.table).select("*").eq("id", id).maybeSingle();
      const delai = new Promise((resolve) => { minuterie = setTimeout(() => resolve({ data: null }), delaiReseau); });
      const { data } = await Promise.race([requete, delai]);
      if (data) versions.push(transformRow(map.table, data));
    } catch { /* hors ligne : le miroir suffit */ } finally {
      clearTimeout(minuterie);
    }
  }
  return versions;
}

// Journal de caisse : l'id et la date de création viennent de l'appelant
// quand il les fixe. Une ligne gardée sur l'appareil après un échec est
// renvoyée plus tard (journal-en-attente) : si la base l'avait en fait reçue,
// le renvoi retombe sur la même ligne au lieu d'en créer une seconde.
const ID_FIXE_PAR_APPELANT = new Set(["paiements"]);
const DEJA_PRESENTE = "23505"; // unique_violation (clé primaire)

// `reseau` : écrire sur le SERVEUR même si la table a un miroir local — pour
// une ligne qu'aucun flux PowerSync ne livrera à ce compte (signalement d'un
// chef de section au registre des présences, que seule la comptabilité a en
// miroir) : écrite dans son miroir, elle en disparaîtrait à la synchro.
export async function ajouterDoc(schoolCode, nomCollection, item, { reseau = false } = {}) {
  const { sb, map, ecoleId } = await contexteEcriture(schoolCode, nomCollection);
  const { row } = toRow(map.table, item);
  row.ecole_id = ecoleId;
  if (map.section) row.section = map.section;
  const idFixe = ID_FIXE_PAR_APPELANT.has(map.table) && item._id ? item._id : null;
  if (idFixe) {
    row.id = idFixe;
    if (item.createdAt) row.created_at = new Date(item.createdAt).toISOString();
  }

  if (!reseau && horsLigne(map.table) && await anneesDansLeMiroir(map.table, ecoleId, [row.annee])) {
    const { insererLocal, lireUneLocal } = await localData();
    const existante = idFixe ? await lireUneLocal(map.table, idFixe) : null;
    if (existante) return transformRow(map.table, existante);
    const cree = await insererLocal(map.table, row);
    return transformRow(map.table, cree);
  }

  // Journal : tout le personnel y insère, mais peu le lisent (postes.sql). Un
  // insert suivi d'un select (RETURNING) exige la lecture → refusé pour un
  // comptable. On insère sans relire, avec un id fixé ici.
  if (map.table === "historique") {
    const ligne = { ...row, id: row.id || crypto.randomUUID() };
    const { error } = await sb.from(map.table).insert(ligne);
    if (error) throw new Error(error.message);
    return transformRow(map.table, ligne);
  }

  const { data, error } = await sb.from(map.table).insert(row).select("*").single();
  if (idFixe && error?.code === DEJA_PRESENTE) return transformRow(map.table, row);
  if (error) throw new Error(error.message);
  return transformRow(map.table, data);
}

// Insert en LOT : une seule requête PostgREST pour N items (vs N ajouterDoc).
// Renvoie les items créés (avec _id) au format camelCase.
export async function ajouterDocs(schoolCode, nomCollection, items) {
  if (!items.length) return [];
  const { sb, map, ecoleId } = await contexteEcriture(schoolCode, nomCollection);
  const rows = items.map((item) => {
    const { row } = toRow(map.table, item);
    row.ecole_id = ecoleId;
    if (map.section) row.section = map.section;
    return row;
  });

  if (horsLigne(map.table) && await anneesDansLeMiroir(map.table, ecoleId, rows.map((r) => r.annee))) {
    const { insererLocal } = await localData();
    const crees = [];
    for (const row of rows) crees.push(await insererLocal(map.table, row));
    return crees.map((r) => transformRow(map.table, r));
  }

  const { data, error } = await sb.from(map.table).insert(rows).select("*");
  if (error) throw new Error(error.message);
  return (data || []).map((r) => transformRow(map.table, r));
}

// Upsert en LOT (items avec _id) : une seule requête pour N mises à jour.
// Chaque row doit porter toutes les colonnes not-null (l'ON CONFLICT réécrit la ligne).
export async function upsertDocs(schoolCode, nomCollection, items) {
  if (!items.length) return [];
  const { sb, map, ecoleId } = await contexteEcriture(schoolCode, nomCollection);
  const rows = items.map((item) => {
    const { row } = toRow(map.table, item);
    row.ecole_id = ecoleId;
    if (map.section) row.section = map.section;
    return { id: item._id, row };
  });

  if (horsLigne(map.table) && await anneesDansLeMiroir(map.table, ecoleId, rows.map(({ row }) => row.annee))) {
    const { upsertLocal } = await localData();
    const upserted = [];
    for (const { id, row } of rows) upserted.push(await upsertLocal(map.table, id, row));
    return upserted.map((r) => transformRow(map.table, r));
  }

  const { data, error } = await sb.from(map.table)
    .upsert(rows.map(({ id, row }) => ({ ...row, id })), { onConflict: "id" }).select("*");
  if (error) throw new Error(error.message);
  return (data || []).map((r) => transformRow(map.table, r));
}

export async function modifierDoc(schoolCode, nomCollection, item) {
  const { sb, map } = await contexteEcriture(schoolCode, nomCollection);
  const { row } = toRow(map.table, item);

  if (horsLigne(map.table) && await ligneDansLeMiroir(map.table, item._id)) {
    const { majLocal } = await localData();
    await majLocal(map.table, item._id, row);
    return;
  }

  // Nombre de lignes touchées : un refus RLS (ou une fiche supprimée
  // entre-temps) ne lève pas d'erreur, il touche 0 ligne (ecritures-refusees.js).
  exigerEffet(
    await sb.from(map.table).update(row, { count: "exact" }).eq("id", item._id),
    { table: map.table, operation: "modification", id: item._id },
  );
}

// Update partiel : ne touche que les champs fournis. Si certains partent dans le
// jsonb (extra/details), on fusionne avec l'existant (read-modify-write) pour ne
// pas écraser les autres clés. Fonctionne identiquement en local (hors ligne) :
// seule la source de la lecture préalable change.
// `reseau` : écrire sur le SERVEUR même si la table a un miroir local — pour
// les opérations de masse (fin d'année) qui ont lu le serveur : une fiche
// absente d'un miroir incomplet y serait modifiée… nulle part, en silence.
export async function modifierChampDoc(schoolCode, nomCollection, id, champs, { reseau = false } = {}) {
  const { sb, map } = await contexteEcriture(schoolCode, nomCollection);
  const { row, extraKeys, extraCol } = toRow(map.table, champs);

  if (!reseau && horsLigne(map.table) && await ligneDansLeMiroir(map.table, id)) {
    const { majLocal, majLocalFusionnee } = await localData();
    if (extraCol && extraKeys.length) await majLocalFusionnee(map.table, id, row, extraCol);
    else await majLocal(map.table, id, row);
    return;
  }

  // En ligne : les clés du jsonb sont fusionnées EN BASE (fusionner_jsonb),
  // en une instruction. L'ancien lire-puis-réécrire perdait ce qu'un autre
  // poste écrivait entre la lecture et l'écriture.
  const quoi = { table: map.table, operation: "modification", id };
  if (extraCol && extraKeys.length) {
    const { [extraCol]: jsonb, ...colonnes } = row;
    if (Object.keys(colonnes).length) {
      exigerEffet(await sb.from(map.table).update(colonnes, { count: "exact" }).eq("id", id), quoi);
    }
    const modifiee = await fusionnerJsonb(sb, map.table, id, extraCol, operationsChamps(jsonb));
    exigerEffet({ count: modifiee ? 1 : 0 }, quoi);
    return;
  }
  exigerEffet(await sb.from(map.table).update(row, { count: "exact" }).eq("id", id), quoi);
}

// Déplace une ligne vers une autre SECTION de sa table, en écrivant `champs`
// dans la même requête : jamais de fiche à moitié déplacée (nouvelle classe,
// ancienne section — précisément le défaut corrigé ici).
//
// Seule la promotion s'en sert : l'élève de Grande Section promu en 1ère Année
// quitte le préscolaire pour le primaire, l'admis au CEE le primaire pour le
// collège. toRow écarte `section` des champs d'un item (un écran ordinaire ne
// doit pas déplacer une fiche en passant) : le déplacement a donc son chemin
// explicite.
export async function changerSectionDoc(schoolCode, nomCollection, id, section, champs = {}, { reseau = false } = {}) {
  const { sb, map } = await contexteEcriture(schoolCode, nomCollection);
  if (!map.section || !SECTIONS_SCOLAIRES.includes(section)) {
    throw new Error(`Déplacement impossible : section « ${section} » invalide pour ${nomCollection}.`);
  }
  const { row, extraKeys, extraCol } = toRow(map.table, champs);
  row.section = section;

  if (!reseau && horsLigne(map.table) && await ligneDansLeMiroir(map.table, id)) {
    const { majLocal, majLocalFusionnee } = await localData();
    if (extraCol && extraKeys.length) await majLocalFusionnee(map.table, id, row, extraCol);
    else await majLocal(map.table, id, row);
    return;
  }

  if (extraCol && extraKeys.length) {
    const { data: actuel } = await sb.from(map.table).select(extraCol).eq("id", id).maybeSingle();
    row[extraCol] = { ...(actuel?.[extraCol] || {}), ...row[extraCol] };
  }
  // Relu : la RLS ignore sans erreur la ligne qu'elle refuse, et déplacer
  // exige le droit d'écriture sur la section de départ COMME sur celle
  // d'arrivée. Sans ce contrôle, un refus passerait pour un succès.
  const { data, error } = await sb.from(map.table).update(row).eq("id", id).select("id");
  if (error) throw new Error(error.message);
  if (!data?.length) throw new Error("Déplacement refusé : droits insuffisants sur l'une des deux sections.");
}

// `reseau` : supprimer sur le SERVEUR (cf. ajouterDoc) — une ligne absente du
// miroir n'y serait pas supprimée, sans erreur.
export async function supprimerDoc(schoolCode, nomCollection, id, { reseau = false } = {}) {
  const { sb, map } = await contexteEcriture(schoolCode, nomCollection);

  if (!reseau && horsLigne(map.table) && await ligneDansLeMiroir(map.table, id)) {
    const { supprimerLocal } = await localData();
    await supprimerLocal(map.table, id);
    return;
  }

  exigerEffet(
    await sb.from(map.table).delete({ count: "exact" }).eq("id", id),
    { table: map.table, operation: "suppression", id },
  );
}

// ── Écritures EN LOT par filtre ─────────────────────────────────────────────
// UNE requête pour toutes les lignes de la collection qui vérifient `filtre`
// (égalités sur des colonnes réelles, clés camelCase comme un item), au lieu
// d'une par ligne : la migration des périodes renomme ainsi des milliers de
// notes en quelques allers-retours.
//
// Renvoient le nombre de lignes RÉELLEMENT touchées : la RLS n'oppose aucune
// erreur aux lignes qu'elle refuse, elle les ignore. Ce compte est le seul
// moyen, pour l'appelant, de s'en apercevoir. Hors ligne, c'est le compte du
// miroir local : la RLS ne tranchera qu'à la remontée par PowerSync.

// item camelCase → colonnes, SANS perte. Une clé que toRow écarte (section,
// _id, champ du jsonb, faute de frappe) élargirait le filtre à des lignes non
// visées, ou écraserait en masse un jsonb qu'on ne sait fusionner que ligne à
// ligne (modifierChampDoc) : on refuse plutôt que d'approximer.
function colonnesExactes(table, champs, quoi) {
  const cles = Object.keys(champs || {});
  const { row, extraKeys } = toRow(table, champs || {});
  if (!cles.length || extraKeys.length || Object.keys(row).length !== cles.length
      || Object.values(row).includes(undefined)) {
    throw new Error(`Écriture en lot sur ${table} : ${quoi} invalide (${cles.join(", ") || "vide"}).`);
  }
  return row;
}

// Périmètre complet d'une écriture en lot : école + section de la collection
// (jamais surchargeables : toRow écarte la clé `section` des tables
// sectionnées, qui est donc refusée ci-dessus) + le filtre, dont chaque valeur
// doit être un scalaire — `null` n'égale rien en SQL.
function perimetreEnLot(map, ecoleId, filtre) {
  const ou = colonnesExactes(map.table, filtre, "filtre");
  if (Object.values(ou).some((v) => v == null || typeof v === "object")) {
    throw new Error(`Écriture en lot sur ${map.table} : filtre invalide (valeur non scalaire).`);
  }
  return { ecole_id: ecoleId, ...(map.section ? { section: map.section } : {}), ...ou };
}

export async function modifierDocsParFiltre(schoolCode, nomCollection, filtre, champs) {
  const { sb, map, ecoleId } = await contexteEcriture(schoolCode, nomCollection);
  const perimetre = perimetreEnLot(map, ecoleId, filtre);
  const row = colonnesExactes(map.table, champs, "champs");

  if (horsLigne(map.table) && await anneesDansLeMiroir(map.table, ecoleId, [perimetre.annee])) {
    const { majLocalParFiltre } = await localData();
    return majLocalParFiltre(map.table, perimetre, row);
  }

  let q = sb.from(map.table).update(row, { count: "exact" });
  for (const [col, val] of Object.entries(perimetre)) q = q.eq(col, val);
  const { count, error } = await q;
  if (error) throw new Error(error.message);
  return count ?? 0;
}

// Fusion de lignes : la ligne gardée `id` reçoit `champs` (qui portent déjà
// le contenu des autres), PUIS les lignes `supprimer` disparaissent. Jamais
// l'inverse, et jamais de suppression si la ligne gardée n'a pas été écrite :
// une panne ou un refus en route laisse au pire une ligne en trop, dont le
// contenu est déjà dans la ligne gardée — rien n'est perdu.
// Hors ligne, une seule transaction (fusionnerLocal). À n'utiliser que pour
// une table dont l'envoi s'arrête au premier refus, donc hors de
// TABLES_LIGNES_INDEPENDANTES (envoi-transaction.js).
export async function fusionnerDocs(schoolCode, nomCollection, { id, champs, supprimer = [] }) {
  const { sb, map } = await contexteEcriture(schoolCode, nomCollection);
  const row = colonnesExactes(map.table, champs, "champs");

  if (horsLigne(map.table) && await ligneDansLeMiroir(map.table, id)) {
    const { fusionnerLocal } = await localData();
    await fusionnerLocal(map.table, id, row, supprimer);
    return;
  }

  exigerEffet(
    await sb.from(map.table).update(row, { count: "exact" }).eq("id", id),
    { table: map.table, operation: "modification", id },
  );
  if (!supprimer.length) return;
  exigerEffet(
    await sb.from(map.table).delete({ count: "exact" }).in("id", supprimer),
    { table: map.table, operation: "suppression", id: supprimer[0] },
  );
}

export async function supprimerDocsParFiltre(schoolCode, nomCollection, filtre) {
  const { sb, map, ecoleId } = await contexteEcriture(schoolCode, nomCollection);
  const perimetre = perimetreEnLot(map, ecoleId, filtre);

  if (horsLigne(map.table) && await anneesDansLeMiroir(map.table, ecoleId, [perimetre.annee])) {
    const { supprimerLocalParFiltre } = await localData();
    return supprimerLocalParFiltre(map.table, perimetre);
  }

  let q = sb.from(map.table).delete({ count: "exact" });
  for (const [col, val] of Object.entries(perimetre)) q = q.eq(col, val);
  const { count, error } = await q;
  if (error) throw new Error(error.message);
  return count ?? 0;
}
