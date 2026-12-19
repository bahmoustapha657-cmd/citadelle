// Mode secours (src/mode-secours.js) : quand EduGest se met à lire le serveur
// à la place du service de synchro arrêté, et quand il s'arrête.
import test from "node:test";
import assert from "node:assert/strict";
import {
  DELAI_PREMIERE_FERMEE_MS, DELAI_PREMIERE_FIGEE_MS, DELAI_REPRISE_MS, MEMOIRE_PANNE_MS,
  avancerPremiere, changerSecours, cleCurseurs, declarerAffichees, doitSecourir, lirePanneRecente, lireSecours,
  memoriserPanne, noterSecours, oublierPanne, secoursActif, tablesAffichees,
} from "../src/mode-secours.js";
import { DELAI_PANNE_MS, SECOURS_VALIDE_MS, avancerSuivi, etatSynchro, memesEtats } from "../src/etat-synchro.js";

const T = Date.UTC(2026, 11, 20, 8);
const COUPE = { connected: false, hasSynced: true };
const base = { enLigne: true, ouverte: true, maintenant: T };

test("une coupure courte ne déclenche rien ; au-delà du délai de panne, le secours prend le relais", () => {
  assert.equal(doitSecourir({ ...base, statut: COUPE, coupeDepuis: T - DELAI_PANNE_MS + 1 }), false);
  assert.equal(doitSecourir({ ...base, statut: COUPE, coupeDepuis: T - DELAI_PANNE_MS }), true);
});

test("panne constatée dans les dernières 24 h : reprise rapide à la réouverture", () => {
  const p = { ...base, statut: COUPE, panneRecente: true };
  assert.equal(doitSecourir({ ...p, coupeDepuis: T - DELAI_REPRISE_MS + 1 }), false);
  assert.equal(doitSecourir({ ...p, coupeDepuis: T - DELAI_REPRISE_MS }), true);
});

test("en secours : une coupure de réseau le met en pause, seul le retour du flux l'arrête", () => {
  const p = { ...base, actif: true, statut: COUPE };
  assert.equal(doitSecourir({ ...p, enLigne: false }), true);
  assert.equal(doitSecourir({ ...p, coupeDepuis: null }), true);
  assert.equal(doitSecourir({ ...p, statut: { connected: true, hasSynced: true } }), false);
  // Flux rouvert mais première synchro toujours pas finie : on continue.
  assert.equal(doitSecourir({ ...p, statut: { connected: true, hasSynced: false } }), true);
});

test("jamais sans réseau au départ, ni sans synchro ouverte (parent, déconnecté)", () => {
  assert.equal(doitSecourir({ ...base, statut: COUPE, enLigne: false, coupeDepuis: 1 }), false);
  assert.equal(doitSecourir({ ...base, statut: COUPE, ouverte: false, coupeDepuis: 1 }), false);
  assert.equal(doitSecourir({ ...base, statut: COUPE, ouverte: false, actif: true }), false);
});

test("première synchro : seul un vrai progrès compte", () => {
  const avec = (fraction, maintenant) => ({
    statut: { hasSynced: false, downloadProgress: { downloadedFraction: fraction } }, enLigne: true, ouverte: true, maintenant,
  });
  let p = avancerPremiere(null, avec(0.2, T));
  assert.deepEqual(p, { fraction: 0.2, depuis: T });
  p = avancerPremiere(p, avec(0.99, T + 1000));
  // Le navigateur recommence du début, encore et encore : pas un progrès.
  p = avancerPremiere(p, avec(0.1, T + 2000));
  p = avancerPremiere(p, avec(0.99, T + 3000));
  assert.deepEqual(p, { fraction: 0.99, depuis: T + 1000 });
  assert.equal(avancerPremiere(p, { ...avec(1, T), statut: { hasSynced: true } }), null);
  assert.equal(avancerPremiere(p, { ...avec(1, T), enLigne: false }), null);
  // Base locale pas encore ouverte : on ne sait rien.
  assert.equal(avancerPremiere(null, { ...avec(0, T), statut: { hasSynced: undefined } }), null);
});

test("première synchro bloquée : 1 min flux fermé, 2 min flux ouvert mais figé (99 %)", () => {
  const p = { ...base, coupeDepuis: null };
  const ferme = { connected: false, hasSynced: false };
  const ouvert = { connected: true, hasSynced: false };
  const depuis = (ms) => ({ fraction: 0.99, depuis: T - ms });
  assert.equal(doitSecourir({ ...p, statut: ferme, premiere: depuis(DELAI_PREMIERE_FERMEE_MS - 1) }), false);
  assert.equal(doitSecourir({ ...p, statut: ferme, premiere: depuis(DELAI_PREMIERE_FERMEE_MS) }), true);
  assert.equal(doitSecourir({ ...p, statut: ouvert, premiere: depuis(DELAI_PREMIERE_FERMEE_MS) }), false);
  assert.equal(doitSecourir({ ...p, statut: ouvert, premiere: depuis(DELAI_PREMIERE_FIGEE_MS) }), true);
});

test("panne récente : gardée par compte, oubliée au retour de la synchro et après 24 h", () => {
  const m = new Map();
  const stockage = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) };
  memoriserPanne("u1", T, stockage);
  assert.equal(lirePanneRecente("u1", T + 1000, stockage), true);
  assert.equal(lirePanneRecente("u2", T + 1000, stockage), false);
  assert.equal(lirePanneRecente("u1", T + MEMOIRE_PANNE_MS, stockage), false);
  // PowerSync de retour : ses lignes peuvent être plus anciennes que la
  // dernière lecture du serveur, les curseurs ne valent plus rien.
  m.set(cleCurseurs("u1"), "{}");
  m.set(cleCurseurs("u2"), "{}");
  oublierPanne("u1", stockage);
  assert.equal(lirePanneRecente("u1", T, stockage), false);
  assert.deepEqual([...m.keys()], [cleCurseurs("u2")]);
  const refus = () => { throw new Error("refusé"); };
  const casse = { getItem: refus, setItem: refus, removeItem: refus };
  memoriserPanne("u1", T, casse);
  oublierPanne("u1", casse);
  assert.equal(lirePanneRecente("u1", T, casse), false);
});

test("état partagé : remis à zéro à chaque entrée et sortie, rien de noté hors secours", () => {
  noterSecours({ reussiA: T });
  assert.equal(lireSecours().reussiA, null);
  assert.equal(changerSecours(true), true);
  assert.equal(changerSecours(true), false);
  noterSecours({ reussiA: T, tourA: T });
  assert.deepEqual(lireSecours(), { actif: true, reussiA: T, tourA: T });
  assert.equal(changerSecours(false), true);
  assert.equal(secoursActif(), false);
  assert.deepEqual(lireSecours(), { actif: false, reussiA: null, tourA: null });
});

test("tables à l'écran : comptées par écran, retirées une seule fois", () => {
  const a = declarerAffichees(["notes", "eleves"]);
  const b = declarerAffichees(["notes"]);
  assert.deepEqual(tablesAffichees().sort(), ["eleves", "notes"]);
  a(); a();
  assert.deepEqual(tablesAffichees(), ["notes"]);
  b();
  assert.deepEqual(tablesAffichees(), []);
});

test("l'écran ne dit « secours » que si une lecture du serveur a réussi récemment", () => {
  const p = { suivi: { fraiche: T - 1, coupeDepuis: T - DELAI_PANNE_MS }, enLigne: true, ouverte: true, maintenant: T };
  assert.equal(etatSynchro({ ...p, secours: { actif: true, reussiA: null } }).type, "panne");
  assert.equal(etatSynchro({ ...p, secours: { actif: true, reussiA: T - SECOURS_VALIDE_MS } }).type, "panne");
  assert.deepEqual(etatSynchro({ ...p, secours: { actif: true, reussiA: T - 1000 } }), { type: "secours", fraiche: T - 1 });
  assert.equal(etatSynchro({ ...p, enLigne: false, secours: { actif: true, reussiA: T } }).type, "hors_ligne");
  assert.equal(memesEtats({ type: "secours", fraiche: 1 }, { type: "secours", fraiche: 1 }), true);
});

test("un passage complet du secours rend les données sûres jusque-là, hors ligne compris", () => {
  const suivi = avancerSuivi({ fraiche: T - 9e6 }, { statut: COUPE, enLigne: true, ouverte: true, tourA: T - 1000, maintenant: T });
  assert.equal(suivi.fraiche, T - 1000);
});
