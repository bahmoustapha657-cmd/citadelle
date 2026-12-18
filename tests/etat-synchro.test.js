// Synchro visible (src/etat-synchro.js) : jusqu'à quand les données de
// l'appareil sont sûres, synchro coupée alors que le réseau est là, et
// navigateur trop ancien pour la bibliothèque de synchro.
import assert from "node:assert/strict";
import test from "node:test";
import {
  ANCIENNETE_SIGNALEE_MS, DELAI_PANNE_MS, INTERVALLE_MEMO_MS,
  avancerSuivi, estAJour, etatSynchro, horsLigneAncien, lireFraicheur, memesEtats,
  memoriserFraicheur, momentLisible, navigateurTropAncien,
} from "../src/etat-synchro.js";

const T0 = Date.parse("2026-12-18T10:00:00Z");
const aJour = { connected: true, hasSynced: true, dataFlowStatus: { downloading: false } };
const coupe = { connected: false, hasSynced: true, dataFlowStatus: {} };

test("flux ouvert et rien à rattraper : les données sont fraîches maintenant", () => {
  assert.equal(estAJour(aJour), true);
  const suivi = avancerSuivi({ fraiche: T0 - 5000, coupeDepuis: T0 - 9000 },
    { statut: aJour, enLigne: true, ouverte: true, maintenant: T0 });
  assert.deepEqual(suivi, { fraiche: T0, coupeDepuis: null });
});

test("rattrapage en cours après des jours hors ligne : ni fraîche, ni panne", () => {
  const statut = { ...aJour, dataFlowStatus: { downloading: true } };
  assert.equal(estAJour(statut), false);
  const suivi = avancerSuivi({ fraiche: T0 - 3 * 86_400_000, coupeDepuis: T0 - 600_000 },
    { statut, enLigne: true, ouverte: true, maintenant: T0 });
  assert.deepEqual(suivi, { fraiche: T0 - 3 * 86_400_000, coupeDepuis: null });
});

test("première synchro pas finie : le flux ouvert ne rend pas les données fraîches", () => {
  const statut = { connected: true, hasSynced: false, dataFlowStatus: {} };
  assert.equal(estAJour(statut), false);
  assert.equal(avancerSuivi({}, { statut, enLigne: true, ouverte: true, maintenant: T0 }).fraiche, null);
});

test("réseau présent, flux fermé : la coupure est datée de sa PREMIÈRE observation", () => {
  let suivi = avancerSuivi({ fraiche: T0 - 1000 }, { statut: coupe, enLigne: true, ouverte: true, maintenant: T0 });
  assert.equal(suivi.coupeDepuis, T0);
  suivi = avancerSuivi(suivi, { statut: coupe, enLigne: true, ouverte: true, maintenant: T0 + 60_000 });
  assert.equal(suivi.coupeDepuis, T0);
  assert.equal(suivi.fraiche, T0 - 1000);
});

test("sans réseau, ou sans synchro ouverte (parent, déconnecté) : jamais de panne", () => {
  const horsLigne = avancerSuivi({ coupeDepuis: T0 - 600_000 }, { statut: coupe, enLigne: false, ouverte: true, maintenant: T0 });
  assert.equal(horsLigne.coupeDepuis, null);
  const fermee = avancerSuivi({ coupeDepuis: T0 - 600_000 }, { statut: coupe, enLigne: true, ouverte: false, maintenant: T0 });
  assert.equal(fermee.coupeDepuis, null);
});

test("lastSyncedAt de PowerSync plus récent que le mémo : il fait foi", () => {
  const statut = { ...coupe, lastSyncedAt: new Date(T0 - 2000) };
  const suivi = avancerSuivi({ fraiche: T0 - 90_000 }, { statut, enLigne: false, ouverte: true, maintenant: T0 });
  assert.equal(suivi.fraiche, T0 - 2000);
  const plusVieux = avancerSuivi({ fraiche: T0 - 1000 }, { statut, enLigne: false, ouverte: true, maintenant: T0 });
  assert.equal(plusVieux.fraiche, T0 - 1000);
});

test("panne seulement après DELAI_PANNE_MS de coupure continue", () => {
  const suivi = { fraiche: T0 - 3_600_000, coupeDepuis: T0 };
  assert.equal(etatSynchro({ suivi, enLigne: true, ouverte: true, maintenant: T0 + DELAI_PANNE_MS - 1 }).type, "ok");
  const panne = etatSynchro({ suivi, enLigne: true, ouverte: true, maintenant: T0 + DELAI_PANNE_MS });
  assert.deepEqual(panne, { type: "panne", fraiche: T0 - 3_600_000, coupeDepuis: T0 });
});

test("hors ligne et synchro fermée : états dédiés, sans panne", () => {
  const suivi = { fraiche: T0 - 1000, coupeDepuis: T0 - DELAI_PANNE_MS * 2 };
  assert.deepEqual(etatSynchro({ suivi, enLigne: false, ouverte: true, maintenant: T0 }), { type: "hors_ligne", fraiche: T0 - 1000 });
  assert.equal(etatSynchro({ suivi, enLigne: true, ouverte: false, maintenant: T0 }).type, "inactive");
});

test("bandeau hors ligne seulement quand les données ont plus d'une heure", () => {
  const etat = { type: "hors_ligne", fraiche: T0 };
  assert.equal(horsLigneAncien(etat, T0 + ANCIENNETE_SIGNALEE_MS - 1), false);
  assert.equal(horsLigneAncien(etat, T0 + ANCIENNETE_SIGNALEE_MS), true);
  assert.equal(horsLigneAncien({ type: "hors_ligne", fraiche: null }, T0 + 9e9), false);
  assert.equal(horsLigneAncien({ type: "panne", fraiche: T0 }, T0 + 9e9), false);
});

test("memesEtats évite un rendu quand rien n'a changé", () => {
  assert.equal(memesEtats({ type: "ok", fraiche: 1 }, { type: "ok", fraiche: 1 }), true);
  assert.equal(memesEtats({ type: "ok", fraiche: 1 }, { type: "ok", fraiche: 2 }), false);
  assert.equal(memesEtats(null, { type: "ok" }), false);
});

function fauxStockage() {
  const donnees = new Map();
  let ecritures = 0;
  return {
    getItem: (k) => (donnees.has(k) ? donnees.get(k) : null),
    setItem: (k, v) => { ecritures += 1; donnees.set(k, String(v)); },
    get ecritures() { return ecritures; },
  };
}

test("fraîcheur mémorisée par compte, au plus une écriture par minute", () => {
  const stockage = fauxStockage();
  let ecrite = memoriserFraicheur("u1", T0, null, stockage);
  assert.equal(ecrite, T0);
  ecrite = memoriserFraicheur("u1", T0 + INTERVALLE_MEMO_MS - 1, ecrite, stockage);
  assert.equal(ecrite, T0);
  assert.equal(stockage.ecritures, 1);
  ecrite = memoriserFraicheur("u1", T0 + INTERVALLE_MEMO_MS, ecrite, stockage);
  assert.equal(stockage.ecritures, 2);
  assert.equal(lireFraicheur("u1", stockage), T0 + INTERVALLE_MEMO_MS);
  assert.equal(lireFraicheur("u2", stockage), null);
  assert.equal(lireFraicheur(null, stockage), null);
});

test("stockage illisible ou valeur abîmée : aucune erreur, aucune date inventée", () => {
  const casse = { getItem: () => { throw new Error("refusé"); }, setItem: () => { throw new Error("plein"); } };
  assert.equal(lireFraicheur("u1", casse), null);
  assert.equal(memoriserFraicheur("u1", T0, null, casse), null);
  assert.equal(lireFraicheur("u1", { getItem: () => "n'importe quoi" }), null);
});

const moderne = {
  AbortSignal: { timeout: () => ({}) },
  Array: { prototype: { toSorted() {} } },
};
const ua = (texte) => ({ navigator: { userAgent: texte } });

test("navigateur à jour : aucun conseil", () => {
  const nav = navigateurTropAncien({ ...moderne, ...ua("Mozilla/5.0 (Linux; Android 13) Chrome/143.0 Mobile Safari/537.36") });
  assert.equal(nav.ancien, false);
  assert.equal(nav.chrome, 143);
});

test("Chrome 101 (cas du 8 décembre) : trop ancien, version lue", () => {
  const env = { AbortSignal: {}, Array: { prototype: {} }, ...ua("Mozilla/5.0 (Linux; Android 10) AppleWebKit/537.36 Chrome/101.0.4951.61 Mobile Safari/537.36") };
  const nav = navigateurTropAncien(env);
  assert.equal(nav.ancien, true);
  assert.deepEqual(nav.manque, ["AbortSignal.timeout", "Array.prototype.toSorted"]);
  assert.equal(nav.chrome, 101);
  assert.equal(nav.ios, false);
});

test("une seule fonction manquante suffit (Chrome 105 : pas de toSorted)", () => {
  const env = { AbortSignal: { timeout() {} }, Array: { prototype: {} }, ...ua("Chrome/105.0") };
  assert.deepEqual(navigateurTropAncien(env).manque, ["Array.prototype.toSorted"]);
});

test("iPhone : c'est le système qu'il faut mettre à jour, même sous Chrome", () => {
  const env = { AbortSignal: {}, Array: { prototype: {} }, ...ua("Mozilla/5.0 (iPhone; CPU iPhone OS 15_7 like Mac OS X) CriOS/110.0 Mobile/15E148") };
  const nav = navigateurTropAncien(env);
  assert.equal(nav.ancien, true);
  assert.equal(nav.ios, true);
  assert.equal(nav.chrome, null);
});

test("Samsung Internet, Edge… : pas de conseil « mettez à jour Chrome »", () => {
  const env = { AbortSignal: {}, Array: { prototype: {} }, ...ua("Mozilla/5.0 (Linux; Android 11) SamsungBrowser/17.0 Chrome/96.0 Mobile Safari/537.36") };
  const nav = navigateurTropAncien(env);
  assert.equal(nav.ancien, true);
  assert.equal(nav.chrome, null);
});

test("moment lisible : l'heure le jour même, la date sinon", () => {
  const ts = new Date(2026, 11, 18, 14, 5).getTime();
  const memeJour = momentLisible(ts, new Date(2026, 11, 18, 20, 0).getTime(), "fr-FR");
  assert.equal(memeJour.jour, true);
  assert.equal(memeJour.court, new Date(ts).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }));
  const lendemain = momentLisible(ts, new Date(2026, 11, 19, 8, 0).getTime(), "fr-FR");
  assert.equal(lendemain.jour, false);
  assert.equal(lendemain.court, new Date(ts).toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit" }));
  assert.equal(momentLisible(null, T0), null);
  assert.equal(momentLisible("pas une date", T0), null);
});
