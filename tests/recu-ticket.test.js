import assert from "node:assert/strict";
import test from "node:test";
import { getRecuTotals } from "../src/reports.js";
import { blocTicket, documentTicket, normaliserLargeur } from "../src/reports/recus/recu-ticket.js";

const eleve = {
  nom: "Diallo", prenom: "Aïssatou", matricule: "M-042", classe: "6e A", tuteur: "Mamadou Diallo",
  mens: { Octobre: "Payé", Novembre: "Payé", Décembre: "Impayé" },
  mensMontants: { Octobre: 150000 }, // encaissé à l'ancien tarif
  mensDates: { Octobre: "05/10/2026", Novembre: "03/11/2026" },
  inscriptionPayee: true,
  autrePayee: false,
};
const moisAnnee = ["Octobre", "Novembre", "Décembre"];
const fraisAnnexes = { inscription: 50000, autre: 15000 };

// `toLocaleString("fr-FR")` sépare les milliers par une espace fine insécable :
// on la normalise pour écrire les attentes en espaces ordinaires.
const lisible = (html) => html.replace(/\p{Zs}/gu, " ");

const contexte = (largeurMm = 58) => ({
  schoolInfo: { nom: "La Citadelle", telephone: "+224 620 00 00 00" },
  eleve, moisAnnee, mensDates: eleve.mensDates, montantUnit: 200000,
  ...getRecuTotals(eleve, 200000, moisAnnee, fraisAnnexes),
  qr: "<img src=\"data:image/png;base64,xxx\"/>", largeurMm,
});

test("le numéro du comptable s'imprime sous l'école, seulement s'il est renseigné", () => {
  const sans = lisible(blocTicket(contexte()));
  assert.ok(!sans.includes("Tél. du comptable"));
  const ctx = contexte();
  const avec = lisible(blocTicket({ ...ctx, schoolInfo: { ...ctx.schoolInfo, telephoneComptable: "622 12 34 56" } }));
  assert.ok(avec.includes("Tél. du comptable : <strong>622 12 34 56</strong>"));
  assert.ok(avec.indexOf("Tél. du comptable") < avec.indexOf("Reçu de paiement"));
});

test("le ticket met en avant le versement du jour", () => {
  const html = lisible(blocTicket({ ...contexte(), versement: {
    date: "15/12/2026", total: 200000, lignes: [{ libelle: "Novembre", montant: 200000 }],
  } }));
  assert.ok(html.includes("Versement du 15/12/2026"));
  assert.ok(html.includes("200 000 GNF"));
});

test("le ticket ne détaille que les mois réglés, au montant figé à l'encaissement", () => {
  const html = lisible(blocTicket(contexte()));

  assert.ok(html.includes("Octobre"));
  assert.ok(html.includes("150 000"));    // tarif figé d'octobre
  assert.ok(html.includes("200 000"));    // novembre au tarif courant
  assert.ok(!html.includes("Décembre"));  // impayé : pas de ligne sur le rouleau
  // Le solde restant tient en une ligne plutôt qu'en liste d'impayés.
  assert.ok(html.includes("Reste à régler : 1"));
});

test("le ticket totalise mensualités et frais réglés, et ignore les frais impayés", () => {
  const html = lisible(blocTicket(contexte()));

  assert.ok(html.includes("Inscription"));
  assert.ok(html.includes("50 000"));
  assert.ok(!html.includes("15 000"));   // « autre frais » non réglé
  assert.ok(html.includes("400 000"));   // total général : 150k + 200k + 50k
});

test("le document ticket fixe le format rouleau et retombe sur 58 mm si largeur inconnue", () => {
  const doc58 = documentTicket(contexte(58), "", "fr", "ltr");
  const doc80 = documentTicket(contexte(80), "", "fr", "ltr");

  assert.ok(doc58.includes("@page{size:58mm auto;margin:0}"));
  assert.ok(doc58.includes("width:58mm"));
  assert.ok(doc80.includes("@page{size:80mm auto;margin:0}"));

  assert.equal(normaliserLargeur(80), 80);
  assert.equal(normaliserLargeur(57), 58);
  assert.equal(normaliserLargeur(undefined), 58);
  assert.ok(documentTicket({ ...contexte(), largeurMm: 999 }, "", "fr", "ltr").includes("size:58mm auto"));
});

test("le ticket reste monochrome : aucun aplat de couleur pour la tête thermique", () => {
  const doc = documentTicket(contexte(), "", "fr", "ltr");
  const styles = doc.slice(doc.indexOf("<style>"), doc.indexOf("</style>"));

  // Les seules couleurs admises sont le noir du texte et le blanc du papier.
  const couleurs = styles.match(/#[0-9a-f]{3,6}/gi) || [];
  assert.deepEqual([...new Set(couleurs.map((c) => c.toLowerCase()))].sort(), ["#000", "#fff"]);
  assert.ok(!/background:\s*(?!#fff|none)/.test(blocTicket(contexte())));
});
