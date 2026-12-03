import assert from "node:assert/strict";
import test from "node:test";
import {
  auteursDe, categorieDe, compterParCategorie, detailDe, filtrerHistorique, grouperParJour, horodatage, jourLocal,
  lignesCochees, preparerHistorique, valeurLisible,
} from "../src/components/historique/historique-categories.js";

// Heures LOCALES : le test ne dépend pas du fuseau de la machine.
const le = (j, h = 10, min = 0) => new Date(2026, 11, j, h, min).getTime();

const JOURNAL = [
  { _id: "c1", action: "Connexion", details: "Comptable (Comptabilité)", auteur: "Comptable", date: le(1, 8) },
  { _id: "m1", action: "Mensualité encaissée", details: "Élève Exemple · Octobre · 150 000 GNF", auteur: "Comptable", date: le(1, 9) },
  { _id: "s1", action: "Suppression — Recette", details: "montant : 5000", auteur: "Direction", date: le(2, 11),
    suppression: { collection: "recettes", docId: "r9", donnees: { montant: 5000 } } },
  { _id: "r1", action: "Encaissement refusé par le serveur", details: "Élève Exemple · Octobre · 150 000 GNF — motif",
    auteur: "Comptable", date: le(2, 12), refus: { table: "paiements", operation: "PUT" } },
  { _id: "d1", action: "Dispense de paiement accordée", details: "Autre Élève · 50 %", auteur: "Direction", date: le(3, 9) },
  { _id: "x1", action: "EDT modifié", details: "", auteur: "", date: le(3, 15) },
];

test("chaque libellé du journal trouve sa catégorie", () => {
  const cas = {
    "Mensualité encaissée": "encaissements",
    "Frais annexe encaissé": "encaissements",
    "Versement encaissé": "encaissements",
    "Paiement en ligne imputé": "encaissements",
    "Paiement remboursé": "annulations",
    "Erreur de saisie corrigée": "annulations",
    "Frais annexe retiré": "annulations",
    "Dispense de paiement accordée": "dispenses",
    "Demande de dispense refusée": "dispenses",
    "Suppression — Élève (Collège)": "suppressions",
    "Élève retiré par l'enseignant": "suppressions",
    "Élèves inscrits": "eleves",
    "Élève inscrit": "eleves",
    "Réintégration d'un élève": "eleves",
    "Passage Primaire → Collège": "eleves",
    "Signalement de départ refusé par la comptabilité": "eleves",
    "Cloture de l'annee 2025-2026": "eleves",
    "Annulation de la clôture 2025-2026": "eleves",
    "Promotion de fin d'année 2025-2026": "eleves",
    "Doublon possible enregistré": "eleves",
    "Import depuis DGECS": "eleves",
    "Séance photo": "eleves",
    "Salaires auto-générés": "salaires",
    "5ème semaine appliquée": "salaires",
    "Enseignant créé (Compta)": "salaires",
    "Connexion": "connexions",
    "Compte enseignant créé": "comptes",
    "Eleve rattache compte parent": "comptes",
    "Mot de passe reinitialise": "comptes",
    "Espace enseignant relié": "comptes",
    "Inscription refusée par le serveur": "refus",
    "Modification refusée par le serveur": "refus",
    "Suppression refusée par le serveur": "refus",
    "Tranches de paiement modifiées": "autres",
    "": "autres",
  };
  for (const [action, attendu] of Object.entries(cas)) assert.equal(categorieDe({ action }), attendu, action);
});

test("une trace de suppression ou de refus se reconnaît à son contenu, quel que soit le libellé", () => {
  assert.equal(categorieDe({ action: "Ancien libellé", suppression: { collection: "bons" } }), "suppressions");
  assert.equal(categorieDe({ action: "Ancien libellé", refus: { table: "eleves" } }), "refus");
  // Notes et absences refusées, puis leur issue (a-renvoyer.js) : même catégorie.
  assert.equal(categorieDe({ action: "Note refusée par le serveur", refus: { table: "notes" } }), "refus");
  assert.equal(categorieDe({ action: "Note renvoyée et enregistrée", refus: { table: "notes", renvoi: "acceptee" } }), "refus");
  assert.equal(categorieDe({ action: "Suppression d'absence refusée, retirée de l'appareil", refus: { table: "absences", renvoi: "retiree" } }), "refus");
});

test("date de l'action : nombre, chaîne ou absente", () => {
  assert.equal(horodatage({ date: 1700000000000 }), 1700000000000);
  assert.equal(horodatage({ date: "1700000000000" }), 1700000000000);
  assert.equal(horodatage({ date: "2026-12-02T10:00:00Z" }), Date.parse("2026-12-02T10:00:00Z"));
  assert.equal(horodatage({ date: { seconds: 1700000000 } }), 1700000000000);
  assert.equal(horodatage({}), 0);
  assert.equal(jourLocal(le(2, 23, 59)), "2026-12-02");
  assert.equal(jourLocal(0), "");
});

test("les plus récentes d'abord, et TOUTES les lignes gardées", () => {
  const lignes = preparerHistorique(JOURNAL);
  assert.equal(lignes.length, JOURNAL.length);
  assert.deepEqual(lignes.map((l) => l.h._id), ["x1", "d1", "r1", "s1", "m1", "c1"]);
});

test("compte par catégorie", () => {
  const n = compterParCategorie(preparerHistorique(JOURNAL));
  assert.equal(n.tout, 6);
  assert.equal(n.encaissements, 1);
  assert.equal(n.suppressions, 1);
  assert.equal(n.refus, 1);
  assert.equal(n.dispenses, 1);
  assert.equal(n.connexions, 1);
  assert.equal(n.autres, 1);
  assert.equal(n.salaires, 0);
});

test("filtre par catégorie, personne, période et recherche", () => {
  const lignes = preparerHistorique(JOURNAL);
  const ids = (opts) => filtrerHistorique(lignes, opts).map((l) => l.h._id);
  assert.deepEqual(ids({ categorie: "encaissements" }), ["m1"]);
  assert.deepEqual(ids({ auteur: "Direction" }), ["d1", "s1"]);
  assert.deepEqual(ids({ du: "2026-12-02", au: "2026-12-02" }), ["r1", "s1"]);
  assert.deepEqual(ids({ du: "2026-12-03" }), ["x1", "d1"]);
  // Sans accents ni casse, et un montant avec ou sans espace.
  assert.deepEqual(ids({ recherche: "eleve exemple" }), ["r1", "m1"]);
  assert.deepEqual(ids({ recherche: "150000" }), ["r1", "m1"]);
  assert.deepEqual(ids({ categorie: "refus", recherche: "150 000" }), ["r1"]);
  assert.deepEqual(ids({}), ["x1", "d1", "r1", "s1", "m1", "c1"]);
});

test("une ligne sans date ne sort qu'en l'absence de période", () => {
  const lignes = preparerHistorique([{ _id: "z", action: "Connexion" }]);
  assert.equal(filtrerHistorique(lignes, {}).length, 1);
  assert.equal(filtrerHistorique(lignes, { du: "2026-01-01" }).length, 0);
});

test("personnes qui ont agi, les plus actives d'abord, sans les lignes anonymes", () => {
  assert.deepEqual(auteursDe(preparerHistorique(JOURNAL)), [
    { nom: "Comptable", total: 3 },
    { nom: "Direction", total: 2 },
  ]);
});

test("blocs par jour dans l'ordre des lignes", () => {
  const blocs = grouperParJour(preparerHistorique(JOURNAL));
  assert.deepEqual(blocs.map((b) => [b.jour, b.lignes.length]), [
    ["2026-12-03", 2], ["2026-12-02", 2], ["2026-12-01", 2],
  ]);
});

test("détail d'une ligne : document supprimé, donnée refusée, ou rien", () => {
  assert.deepEqual(detailDe(JOURNAL[2]), { genre: "suppression", collection: "recettes", id: "r9", donnees: { montant: 5000 } });
  assert.deepEqual(detailDe({ refus: { table: "notes", motif: "hors périmètre", donnees: { note: 12 } } }),
    { genre: "refus", table: "notes", motif: "hors périmètre", donnees: { note: 12 } });
  // Ligne de renvoi : un `refus` sans motif ni donnée, rien à déplier.
  assert.equal(detailDe({ refus: { table: "notes", renvoi: "acceptee" } }), null);
  assert.equal(detailDe(JOURNAL[0]), null);
});

test("valeur lisible d'un champ", () => {
  assert.equal(valeurLisible(""), "—");
  assert.equal(valeurLisible(null), "—");
  assert.equal(valeurLisible(0), "0");
  assert.equal(valeurLisible({ a: 1 }), "{\"a\":1}");
  assert.ok(valeurLisible({ x: "y".repeat(400) }).endsWith("…"));
});

test("lignes cochées : dans l'ordre du journal, quels que soient les filtres", () => {
  const lignes = preparerHistorique(JOURNAL);
  // Cochées depuis deux catégories différentes, dans le désordre.
  assert.deepEqual(lignesCochees(lignes, new Set(["c1", "s1", "inconnue"])).map((l) => l.h._id), ["s1", "c1"]);
  assert.deepEqual(lignesCochees(lignes, new Set()), []);
});
