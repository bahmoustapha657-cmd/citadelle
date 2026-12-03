import assert from "node:assert/strict";
import test from "node:test";
import { preparerHistorique } from "../src/components/historique/historique-categories.js";
import { historiqueHTML, perimetreHistorique } from "../src/reports/historique-actions.js";

// Heures LOCALES : le test ne dépend pas du fuseau de la machine.
const le = (j, h = 10, min = 0) => new Date(2026, 11, j, h, min).getTime();

const JOURNAL = [
  { _id: "m1", action: "Mensualité encaissée", details: "Élève <Exemple> · Octobre · 150 000 GNF", auteur: "Comptable", date: le(1, 9, 5) },
  { _id: "s1", action: "Suppression — Recette", details: "montant : 5000", auteur: "Direction", date: le(2, 11),
    suppression: { collection: "recettes", docId: "r9", donnees: { libelle: "Vente & tenues", montant: 5000 } } },
  { _id: "r1", action: "Encaissement refusé par le serveur", details: "Élève Exemple", auteur: "Comptable", date: le(2, 12),
    refus: { table: "paiements", motif: "fiche absente", donnees: { montant: 150000 } } },
];
const ECOLE = { nom: "École Exemple", couleur1: "#0A1628" };

test("périmètre imprimé : catégorie, personne, période, recherche — ou sélection", () => {
  assert.equal(perimetreHistorique({}), "Catégorie : Tout");
  assert.equal(
    perimetreHistorique({ categorie: "encaissements", auteur: "Comptable", du: "2026-12-01", au: "2026-12-03", recherche: " 150000 " }),
    "Catégorie : Encaissements · Personne : Comptable · Du 01/12/2026 au 03/12/2026 · Recherche : « 150000 »",
  );
  assert.equal(perimetreHistorique({ du: "2026-12-01" }), "Catégorie : Tout · Depuis le 01/12/2026");
  assert.equal(perimetreHistorique({ au: "2026-12-03" }), "Catégorie : Tout · Jusqu'au 03/12/2026");
  assert.equal(perimetreHistorique({ categorie: "suppressions", selection: true }), "Actions choisies une à une");
});

test("feuille : en-tête, jours, lignes numérotées, détail joint", () => {
  const html = historiqueHTML(preparerHistorique(JOURNAL), { schoolInfo: ECOLE, perimetre: "Catégorie : Tout" });
  assert.match(html, /HISTORIQUE DES ACTIONS/);
  assert.match(html, /École Exemple/);
  assert.match(html, /Catégorie : Tout/);
  assert.match(html, /3 action\(s\), des plus récentes aux plus anciennes\./);
  // Deux jours, du plus récent au plus ancien.
  assert.ok(html.indexOf("2 décembre 2026") < html.indexOf("1 décembre 2026"));
  assert.match(html, /<td class="c">3<\/td>\s*<td class="c">09:05<\/td>/);
  // Détail de la suppression et du refus, sous leur ligne.
  assert.match(html, /Document supprimé — recettes · id r9/);
  assert.match(html, /Motif : fiche absente/);
  assert.match(html, /Visa de la Direction/);
});

test("feuille : saisies échappées, détail retiré sur demande, sélection annoncée", () => {
  const lignes = preparerHistorique(JOURNAL);
  const html = historiqueHTML(lignes, { schoolInfo: ECOLE });
  assert.match(html, /Élève &lt;Exemple&gt;/);
  assert.match(html, /Vente &amp; tenues/);
  assert.doesNotMatch(html, /<Exemple>/);

  const sansDetail = historiqueHTML(lignes, { schoolInfo: ECOLE, avecDetails: false });
  assert.doesNotMatch(sansDetail, /Document supprimé/);
  assert.doesNotMatch(sansDetail, /Motif : fiche absente/);
  assert.match(sansDetail, /Suppression — Recette/);

  const selection = historiqueHTML(lignes.slice(0, 1), { schoolInfo: ECOLE, selection: true });
  assert.match(selection, /Sélection de 1 action\(s\)/);
});
