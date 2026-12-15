import assert from "node:assert/strict";
import test from "node:test";
import { getRecuTotals } from "../src/reports.js";
import { blocRecuFamille, blocTicketFamille, moisRegles, totauxFamille, versementFamille } from "../src/reports/recus/recu-famille.js";

const moisAnnee = ["Octobre", "Novembre", "Décembre"];
const aine = {
  nom: "Diallo", prenom: "Aïssatou", matricule: "M-042", classe: "8e A", tuteur: "Mamadou Diallo", contactTuteur: "620 00 00 01",
  mens: { Octobre: "Payé", Novembre: "Payé" }, mensDates: { Octobre: "05/10/2026", Novembre: "03/11/2026" },
  inscriptionPayee: true,
};
const cadet = {
  nom: "Diallo", prenom: "Ibrahima", matricule: "P-007", classe: "CP1", tuteur: "Mamadou Diallo",
  mens: { Octobre: "Payé" }, mensDates: { Octobre: "05/10/2026" },
  acomptes: { mois: { Novembre: 40000 } },
};
const enfants = [
  { eleve: aine, resteAPayer: 200000, totaux: getRecuTotals(aine, 200000, moisAnnee, { inscription: 50000 }) },
  { eleve: cadet, resteAPayer: 210000, totaux: getRecuTotals(cadet, 150000, moisAnnee, {}) },
];
const lisible = (html) => html.replace(/\p{Zs}/gu, " ");

test("les totaux du foyer additionnent ceux de chaque enfant", () => {
  const t = totauxFamille(enfants);
  assert.equal(t.totalMensualites, 400000 + enfants[1].totaux.totalMensualites);
  assert.equal(t.totalFrais, 50000);
  assert.equal(t.totalGeneral, enfants[0].totaux.totalGeneral + enfants[1].totaux.totalGeneral);
  assert.equal(t.resteAPayer, 410000);
});

test("les mois réglés s'abrègent, un mois entamé porte ◐", () => {
  assert.equal(moisRegles(enfants[0].totaux), "Oct, Nov");
  const cadetMois = moisRegles(enfants[1].totaux);
  assert.ok(cadetMois.startsWith("Oct"));
});

test("le reçu A4 liste chaque enfant, le tuteur et le total famille", () => {
  const html = lisible(blocRecuFamille("Exemplaire — Payant", {
    schoolInfo: { nom: "La Citadelle" }, lf: {}, enfants, moisAnnee, qr: "",
  }));
  for (const attendu of ["Aïssatou", "Ibrahima", "8e A", "CP1", "Mamadou Diallo", "620 00 00 01", "410 000"]) {
    assert.ok(html.includes(attendu), attendu);
  }
  assert.ok(html.includes(lisible(totauxFamille(enfants).totalGeneral.toLocaleString("fr-FR"))));
});

test("le ticket famille a un bloc par enfant puis les totaux", () => {
  const html = lisible(blocTicketFamille({ schoolInfo: { nom: "La Citadelle" }, enfants, moisAnnee, qr: "" }));
  assert.ok(html.indexOf("Aïssatou") < html.indexOf("Ibrahima"));
  assert.ok(html.includes("410 000"));
});

// Ce que chaque enfant a payé AUJOURD'HUI (journal, cf. versement-du-jour).
const versementAine = {
  date: "15/12/2026", total: 250000,
  lignes: [{ libelle: "Inscription", montant: 50000 }, { libelle: "Novembre", montant: 200000 }],
};
const avecJour = [{ ...enfants[0], versement: versementAine }, { ...enfants[1], versement: null }];

test("versement du foyer : date, total et détail des seuls enfants qui ont payé", () => {
  const v = versementFamille(avecJour);
  assert.equal(v.date, "15/12/2026");
  assert.equal(v.total, 250000);
  assert.deepEqual(v.parEnfant.map((x) => [x.nom, lisible(x.detail), x.total]),
    [["Diallo Aïssatou", "Inscription 50 000 · Novembre 200 000", 250000]]);
  assert.equal(versementFamille(enfants), null);
  assert.equal(totauxFamille(avecJour).payeCeJour, 250000);
});

test("le reçu A4 famille dit ce qui a été payé ce jour, par enfant et au total", () => {
  const html = lisible(blocRecuFamille("Exemplaire — Payant", {
    schoolInfo: { nom: "La Citadelle" }, lf: {}, enfants: avecJour, moisAnnee, qr: "",
  }));
  assert.ok(html.includes("Payé ce jour"));
  assert.ok(html.includes("Versement du 15/12/2026"));
  assert.ok(html.includes("Inscription 50 000 · Novembre 200 000"));
  assert.ok(html.includes("250 000"));
  // Personne n'a payé aujourd'hui : ni colonne ni bandeau.
  const sans = lisible(blocRecuFamille("Exemplaire — Payant", { schoolInfo: {}, lf: {}, enfants, moisAnnee, qr: "" }));
  assert.ok(!sans.includes("Payé ce jour"));
  assert.ok(!sans.includes("Versement du"));
});

test("le ticket famille dit ce que chaque enfant a payé ce jour, puis le total du jour", () => {
  const html = lisible(blocTicketFamille({ schoolInfo: { nom: "La Citadelle" }, enfants: avecJour, moisAnnee, qr: "" }));
  assert.ok(html.includes("Payé ce jour"));
  assert.ok(html.includes("Inscription, Novembre"));
  assert.ok(html.indexOf("Versement du 15/12/2026") > html.indexOf("Ibrahima"));
});

test("le numéro du comptable s'imprime sur le reçu famille, A4 et ticket — échappé", () => {
  const schoolInfo = { nom: "La Citadelle", telephoneComptable: "622 12 34 56" };
  const a4 = lisible(blocRecuFamille("Exemplaire — Payant", { schoolInfo, lf: {}, enfants, moisAnnee, qr: "" }));
  const ticket = lisible(blocTicketFamille({ schoolInfo, enfants, moisAnnee, qr: "" }));
  for (const html of [a4, ticket]) assert.ok(html.includes("Tél. du comptable : <strong>622 12 34 56</strong>"));
  const sans = lisible(blocRecuFamille("Exemplaire — Payant", { schoolInfo: { nom: "X" }, lf: {}, enfants, moisAnnee, qr: "" }));
  assert.ok(!sans.includes("Tél. du comptable"));
  const piege = blocTicketFamille({ schoolInfo: { telephoneComptable: "<b>1</b>" }, enfants, moisAnnee, qr: "" });
  assert.ok(piege.includes("&lt;b&gt;1&lt;/b&gt;"));
});
