// Appareils restés à l'écart de la synchro (src/synchro-appareils.js) : quand
// un appareil se signale, ce qu'il envoie (des durées, pas des heures), et ce
// que la Direction doit vérifier. Cohérence avec la migration
// 20261218181622_synchro_appareils.sql.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  ATTENTE_APRES_ECHEC_MS, DELAI_SAISIES_MS, INTERVALLE_SIGNAL_MS,
  classerAppareils, doitSignaler, idAppareil, libelleAppareil, nombreAVerifier,
  parametresSignal, problemesAppareil, versAppareil,
} from "../src/synchro-appareils.js";

const migration = readFileSync(new URL("../supabase/migrations/20261218181622_synchro_appareils.sql", import.meta.url), "utf8");
const MIN = 60_000;
const T0 = Date.UTC(2026, 11, 18, 10, 0, 0);

const stockageMemoire = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), m };
};

test("identifiant d'appareil : tiré une fois, gardé, accepté par la base", () => {
  const s = stockageMemoire();
  const id = idAppareil(s);
  assert.match(id, /^[A-Za-z0-9-]{8,64}$/);
  assert.equal(idAppareil(s), id);
  // Valeur abîmée : remplacée.
  s.setItem("LC_appareil_id", "x");
  assert.notEqual(idAppareil(s), "x");
  // Stockage hors service : un identifiant stable pour la session.
  const casse = { getItem: () => { throw new Error("bloqué"); }, setItem: () => { throw new Error("bloqué"); } };
  assert.equal(idAppareil(casse), idAppareil(casse));
  // Sans crypto.randomUUID (vieux navigateur) : repli.
  assert.match(idAppareil(stockageMemoire(), {}), /^[0-9a-f]{32}$/);
});

test("libellé de l'appareil : navigateur, version et système", () => {
  assert.equal(libelleAppareil("Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/101.0.4951.61 Mobile Safari/537.36"), "Chrome 101 · Android");
  assert.equal(libelleAppareil("Mozilla/5.0 (iPhone; CPU iPhone OS 15_8 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/15.6 Mobile/15E148 Safari/604.1"), "Safari 15 · iPhone");
  assert.equal(libelleAppareil("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/120.0.6099.119 Mobile/15E148 Safari/604.1"), "Chrome 120 · iPhone");
  assert.equal(libelleAppareil("Mozilla/5.0 (Linux; Android 11; SM-A125F) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/23.0 Chrome/115.0.0.0 Mobile Safari/537.36"), "Samsung Internet 23 · Android");
  assert.equal(libelleAppareil("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 Edg/120.0.0.0"), "Edge 120 · Windows");
  assert.equal(libelleAppareil("Mozilla/5.0 (X11; Linux x86_64; rv:121.0) Gecko/20100101 Firefox/121.0"), "Firefox 121 · Linux");
  assert.equal(libelleAppareil(""), "");
  assert.ok(libelleAppareil("x".repeat(500) + " Chrome/1").length <= 80);
});

test("quand signaler : jamais hors ligne, d'abord quand c'est prêt, puis au plus toutes les 15 min", () => {
  const ok = { etat: "ok", enAttente: 0, ancien: false, enLigne: true, pret: true };
  assert.equal(doitSignaler({}, { ...ok, enLigne: false }, T0), false);
  assert.equal(doitSignaler({}, { ...ok, etat: "hors_ligne" }, T0), false);
  assert.equal(doitSignaler({}, { ...ok, etat: "inactive" }, T0), false);
  // Premier signal de l'ouverture : seulement une fois l'état connu.
  assert.equal(doitSignaler({}, { ...ok, pret: false }, T0), false);
  assert.equal(doitSignaler({}, ok, T0), true);
  // Rien de changé : 15 minutes d'écart.
  const dernier = { a: T0, signal: ok };
  assert.equal(doitSignaler(dernier, ok, T0 + INTERVALLE_SIGNAL_MS - 1), false);
  assert.equal(doitSignaler(dernier, ok, T0 + INTERVALLE_SIGNAL_MS), true);
  // Changement d'état : tout de suite.
  assert.equal(doitSignaler(dernier, { ...ok, etat: "panne" }, T0 + MIN), true);
  assert.equal(doitSignaler(dernier, { ...ok, enAttente: 3 }, T0 + MIN), true);
  assert.equal(doitSignaler({ a: T0, signal: { ...ok, enAttente: 3 } }, { ...ok, enAttente: 5 }, T0 + MIN), false);
  assert.equal(doitSignaler({ a: T0, signal: { ...ok, enAttente: 3 } }, ok, T0 + MIN), true);
  assert.equal(doitSignaler(dernier, { ...ok, ancien: true }, T0 + MIN), true);
  // Après un échec : on attend avant de retenter, même si l'état change.
  const echec = { a: T0, signal: ok, echecA: T0 + MIN };
  assert.equal(doitSignaler(echec, { ...ok, etat: "panne" }, T0 + MIN + ATTENTE_APRES_ECHEC_MS - 1), false);
  assert.equal(doitSignaler(echec, { ...ok, etat: "panne" }, T0 + MIN + ATTENTE_APRES_ECHEC_MS), true);
});

test("ce qui part : des durées en secondes, l'horloge de l'appareil n'y entre pas", () => {
  const p = parametresSignal({
    appareil: "abcdef12", navigateur: "Chrome 101 · Android", ancien: true, version: "7567bf3", etat: "panne",
    fraiche: T0 - 2 * 86400_000, coupeDepuis: T0 - 10 * MIN, attenteDepuis: T0 - 90 * MIN, enAttente: 4, maintenant: T0,
  });
  assert.deepEqual(p, {
    p_appareil: "abcdef12", p_navigateur: "Chrome 101 · Android", p_ancien: true, p_version: "7567bf3",
    p_age_s: 2 * 86400, p_panne_s: 600, p_attente_s: 5400, p_en_attente: 4, p_etat: "panne",
  });
  // Même appareil avec une horloge fausse de 3 jours : mêmes durées.
  const decale = 3 * 86400_000;
  const p2 = parametresSignal({
    appareil: "abcdef12", etat: "panne", fraiche: T0 - 2 * 86400_000 + decale, coupeDepuis: T0 - 10 * MIN + decale,
    attenteDepuis: T0 - 90 * MIN + decale, enAttente: 4, maintenant: T0 + decale,
  });
  assert.equal(p2.p_age_s, p.p_age_s);
  assert.equal(p2.p_panne_s, p.p_panne_s);
  // Pas de panne : pas de durée de panne ; rien en attente : pas de durée d'attente.
  const p3 = parametresSignal({ appareil: "abcdef12", etat: "ok", coupeDepuis: T0 - MIN, attenteDepuis: T0 - MIN, enAttente: 0, maintenant: T0 });
  assert.equal(p3.p_panne_s, null);
  assert.equal(p3.p_attente_s, null);
  assert.equal(p3.p_age_s, null); // jamais synchronisé
  assert.equal(p3.p_etat, "ok");
  // Instant dans le futur (horloge reculée entre-temps) : zéro, jamais négatif.
  assert.equal(parametresSignal({ appareil: "abcdef12", fraiche: T0 + MIN, maintenant: T0 }).p_age_s, 0);
});

const ligne = (extra = {}) => versAppareil({
  id: "l1", compte_id: "c1", appareil: "abcdef12", navigateur: "Chrome 120 · Android", navigateur_ancien: false,
  version: "7567bf3", derniere_synchro: new Date(T0 - 5 * MIN).toISOString(), panne_depuis: null,
  attente_depuis: null, en_attente: 0, etat: "ok", vu_le: new Date(T0 - 5 * MIN).toISOString(), ...extra,
});

test("ligne de la base → appareil", () => {
  const a = ligne();
  assert.equal(a._id, "l1");
  assert.equal(a.compteId, "c1");
  assert.equal(a.derniereSynchro, T0 - 5 * MIN);
  assert.equal(a.panneDepuis, null);
  assert.equal(a.enAttente, 0);
  assert.equal(a.ancien, false);
  assert.equal(a.nom, "");
  // Lecture d'un chef de section : nom et libellé du compte donnés par la base.
  const b = ligne({ nom: "Prof Exemple", libelle: "Enseignant" });
  assert.equal(b.nom, "Prof Exemple");
  assert.equal(b.libelle, "Enseignant");
});

test("à vérifier : saisies qui attendent depuis plus d'une heure, panne, navigateur trop ancien", () => {
  // Saisies en cours d'envoi, appareil vu il y a 5 min : normal.
  assert.deepEqual(problemesAppareil(ligne({ en_attente: 3, attente_depuis: new Date(T0 - 5 * MIN).toISOString() }), T0), []);
  // Appareil silencieux depuis plus d'une heure avec des saisies : elles ne sont PAS au serveur.
  const silencieux = ligne({ en_attente: 3, vu_le: new Date(T0 - DELAI_SAISIES_MS).toISOString() });
  assert.deepEqual(problemesAppareil(silencieux, T0), [{ type: "saisies", n: 3, depuis: T0 - DELAI_SAISIES_MS }]);
  // En ligne, mais l'envoi bloque depuis plus d'une heure.
  const bloque = ligne({ en_attente: 2, attente_depuis: new Date(T0 - 2 * DELAI_SAISIES_MS).toISOString() });
  assert.deepEqual(problemesAppareil(bloque, T0).map((p) => p.type), ["saisies"]);
  // Panne : la panne, et les saisies tout de suite.
  const panne = ligne({ etat: "panne", panne_depuis: new Date(T0 - 20 * MIN).toISOString(), en_attente: 1 });
  assert.deepEqual(problemesAppareil(panne, T0), [
    { type: "saisies", n: 1, depuis: T0 - 5 * MIN },
    { type: "panne", depuis: T0 - 20 * MIN },
  ]);
  assert.deepEqual(problemesAppareil(ligne({ navigateur_ancien: true }), T0), [{ type: "ancien" }]);
});

test("classement : à vérifier d'abord (du plus grave), puis les données les plus anciennes", () => {
  const appareils = [
    ligne({ id: "a-jour" }),
    ligne({ id: "vieux", derniere_synchro: new Date(T0 - 5 * 86400_000).toISOString() }),
    ligne({ id: "ancien", navigateur_ancien: true }),
    ligne({ id: "saisies", en_attente: 4, vu_le: new Date(T0 - 3 * DELAI_SAISIES_MS).toISOString() }),
    ligne({ id: "panne", etat: "panne" }),
    ligne({ id: "jamais", derniere_synchro: null }),
  ];
  assert.deepEqual(classerAppareils(appareils, T0).map((a) => a._id), ["saisies", "panne", "ancien", "jamais", "vieux", "a-jour"]);
  assert.equal(nombreAVerifier(appareils, T0), 3);
  assert.deepEqual(classerAppareils([], T0), []);
});

test("migration : la base accepte exactement ce que l'appareil envoie", () => {
  const signature = /create or replace function public\.synchro_signaler\(([^)]*)\)/.exec(migration);
  assert.ok(signature, "synchro_signaler introuvable");
  const noms = [...signature[1].matchAll(/(p_[a-z_]+)\s/g)].map((m) => m[1]).sort();
  assert.deepEqual(noms, Object.keys(parametresSignal({ appareil: "abcdef12" })).sort());
  // États acceptés par la table.
  assert.match(migration, /etat in \('ok', 'panne', 'hors_ligne'\)/);
  // Identifiant : même motif des deux côtés.
  assert.ok(migration.includes("'^[A-Za-z0-9-]{8,64}$'"));
});

test("migration : écriture par la fonction seule, hors du forfait PowerSync", () => {
  assert.match(migration, /security definer\s+set search_path to 'public'/);
  assert.match(migration, /revoke all on function public\.synchro_signaler\([^)]*\) from public, anon;/);
  assert.match(migration, /revoke insert, update, delete, truncate on table public\.synchro_appareils from authenticated;/);
  assert.doesNotMatch(migration, /create policy[^;]*for (insert|update|delete|all)/i);
  // Jamais dans la publication powersync : rien sur le quota de synchro.
  assert.doesNotMatch(migration, /alter publication/i);
  // Les parents ne signalent rien.
  assert.match(migration, /c\.role = 'parent'/);
});

test("migration : un chef de section ne lit que les enseignants de SA section", () => {
  const corps = /create or replace function public\.synchro_appareils_enseignants\(p_section public\.section_scolaire\)([\s\S]*?)\$\$;/.exec(migration);
  assert.ok(corps, "synchro_appareils_enseignants introuvable");
  // Même droit que l'onglet École qui l'affiche : écrire la section.
  assert.match(corps[1], /has_module_write\(section_module\(p_section\)\)/);
  // Enseignants rattachés à CETTE section par leurs classes, dans son école.
  assert.match(corps[1], /from enseignant_classes ec\s+where ec\.compte_id = s\.compte_id and ec\.ecole_id = s\.ecole_id and ec\.section = p_section/);
  assert.match(corps[1], /s\.ecole_id = \(select auth_ecole_id\(\)\)/);
  // Colonnes rendues = celles que lit versAppareil.
  const colonnes = /returns table \(([^)]*)\)/.exec(corps[1])[1].split(",").map((c) => c.trim().split(/\s+/)[0]);
  const lu = versAppareil(Object.fromEntries(colonnes.map((c) => [c, "x"])));
  assert.ok(lu._id && lu.compteId && lu.nom && lu.libelle && lu.appareil && lu.navigateur && lu.etat);
  assert.match(migration, /revoke all on function public\.synchro_appareils_enseignants\(public\.section_scolaire\) from public, anon;/);
});
